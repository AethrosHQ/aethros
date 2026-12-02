import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ARBSYS_ADDRESS, arbSysAbi, poolAbi, urnAbi } from "./abi";
import { halveChunk, isQuietHarvestError, isRangeLimitError, shouldHarvest, shouldPoke, shouldReveal } from "./logic";

const POLL_MS = 3_000;
const DEFAULT_LOG_CHUNK = 5_000n;
const DEFAULT_LOOKBACK = 100_000n;

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);
const errMsg = (e: unknown) => (e instanceof Error ? e.message.split("\n")[0] : String(e));
/** Full text of an error and its causes, for matching revert names. */
function errText(e: unknown): string {
  const parts: string[] = [];
  for (let cur: any = e, i = 0; cur && i < 6; cur = cur.cause, i++) {
    parts.push(String(cur.name ?? ""), String(cur.shortMessage ?? ""), String(cur.message ?? ""), String(cur.data?.errorName ?? ""));
  }
  return parts.join(" ");
}

async function main() {
  const rpcUrl = need("RPC_URL");
  const network = need("NETWORK");
  const pk = need("KEEPER_PK") as Hex;

  const depPath = fileURLToPath(new URL(`../../deployments/${network}.json`, import.meta.url));
  const dep = JSON.parse(readFileSync(depPath, "utf8")) as {
    urn: Address;
    pool: Address;
    chainId: number;
  };

  const transport = http(rpcUrl);
  const rpcChainId = await createPublicClient({ transport }).getChainId();
  if (rpcChainId !== dep.chainId) {
    throw new Error(`chain id mismatch: RPC ${rpcChainId} vs deployments/${network}.json ${dep.chainId}`);
  }

  const chain = defineChain({
    id: dep.chainId,
    name: network,
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
  const account = privateKeyToAccount(pk);
  const pub = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ account, chain, transport });

  const arbBlock = () =>
    pub.readContract({ address: ARBSYS_ADDRESS, abi: arbSysAbi, functionName: "arbBlockNumber" });

  log(`keeper ${account.address} network=${network} chain=${dep.chainId} urn=${dep.urn} pool=${dep.pool}`);

  // Pending commits: id -> target.
  const pending = new Map<bigint, bigint>();
  const head = await pub.getBlockNumber();
  const startFrom = process.env.START_BLOCK
    ? BigInt(process.env.START_BLOCK)
    : head > DEFAULT_LOOKBACK
      ? head - DEFAULT_LOOKBACK
      : 0n;
  let scanned = startFrom - 1n;

  let chunk = process.env.LOG_CHUNK ? BigInt(process.env.LOG_CHUNK) : DEFAULT_LOG_CHUNK;

  async function scan() {
    const latest = await pub.getBlockNumber();
    while (scanned < latest) {
      const from = scanned + 1n;
      const to = from + chunk - 1n < latest ? from + chunk - 1n : latest;
      try {
        const [committed, revealed] = await Promise.all([
          pub.getContractEvents({ address: dep.urn, abi: urnAbi, eventName: "Committed", fromBlock: from, toBlock: to }),
          pub.getContractEvents({ address: dep.urn, abi: urnAbi, eventName: "Revealed", fromBlock: from, toBlock: to }),
        ]);
        for (const l of committed) pending.set(l.args.id!, l.args.target!);
        for (const l of revealed) pending.delete(l.args.id!);
        scanned = to;
      } catch (e) {
        const next = halveChunk(chunk);
        if (next < chunk && isRangeLimitError(errText(e))) {
          log(`getLogs range rejected, chunk ${chunk} -> ${next}`);
          chunk = next;
          continue;
        }
        throw e;
      }
    }
  }

  async function reveal(id: bigint, kind: string, blk: bigint) {
    try {
      const hash = await wallet.writeContract({ address: dep.urn, abi: urnAbi, functionName: "reveal", args: [id] });
      const rc = await pub.waitForTransactionReceipt({ hash });
      if (rc.status === "success") {
        pending.delete(id);
        log(`${kind} id=${id} arbBlock=${blk} tx=${hash}`);
      } else {
        log(`reveal id=${id} reverted tx=${hash}`);
      }
    } catch (e) {
      // Maybe someone else revealed it first.
      const c = await pub
        .readContract({ address: dep.urn, abi: urnAbi, functionName: "commits", args: [id] })
        .catch(() => null);
      if (c && c[5]) {
        pending.delete(id);
        log(`id=${id} already revealed`);
      } else {
        log(`reveal id=${id} failed: ${errMsg(e)}`);
      }
    }
  }

  let lastBlock = -1n;
  let lastBlockAt = Date.now();

  async function tick() {
    try {
      await scan();
    } catch (e) {
      log(`log scan failed (continuing with ${pending.size} known pending): ${errMsg(e)}`);
    }
    const blk = await arbBlock();
    if (blk !== lastBlock) {
      lastBlock = blk;
      lastBlockAt = Date.now();
    }

    for (const [id, target] of [...pending]) {
      const decision = shouldReveal(target, blk);
      if (decision === "wait") continue;
      const c = await pub.readContract({ address: dep.urn, abi: urnAbi, functionName: "commits", args: [id] });
      if (c[5]) {
        pending.delete(id);
        continue;
      }
      await reveal(id, decision, blk);
    }

    const waiting = [...pending.values()].filter((t) => shouldReveal(t, blk) === "wait").length;
    if (shouldPoke(waiting, Date.now() - lastBlockAt)) {
      try {
        const hash = await wallet.sendTransaction({ to: account.address, value: 0n });
        await pub.waitForTransactionReceipt({ hash });
        log(`poke arbBlock=${blk} stalled=${Math.round((Date.now() - lastBlockAt) / 1000)}s tx=${hash}`);
      } catch (e) {
        log(`poke failed: ${errMsg(e)}`);
      }
      lastBlockAt = Date.now();
    }

    const last = await pub.readContract({ address: dep.pool, abi: poolAbi, functionName: "lastHarvest" });
    const block = await pub.getBlock();
    if (shouldHarvest(last, block.timestamp)) {
      // With no weight harvest() is a no-op that never sets lastHarvest; don't burn gas on it.
      const weight = await pub.readContract({ address: dep.pool, abi: poolAbi, functionName: "totalWeight" });
      if (weight === 0n) return;
      let request;
      try {
        ({ request } = await pub.simulateContract({
          account,
          address: dep.pool,
          abi: poolAbi,
          functionName: "harvest",
        }));
      } catch (e) {
        if (!isQuietHarvestError(errText(e))) log(`harvest simulation failed: ${errMsg(e)}`);
        return;
      }
      try {
        const hash = await wallet.writeContract(request);
        await pub.waitForTransactionReceipt({ hash });
        log(`harvest tx=${hash}`);
      } catch (e) {
        log(`harvest failed: ${errMsg(e)}`);
      }
    }
  }

  log(`scanning from block ${startFrom}`);
  for (;;) {
    try {
      await tick();
    } catch (e) {
      log(`tick error: ${errMsg(e)}`);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

main().catch((e) => {
  console.error(`fatal: ${errMsg(e)}`);
  process.exit(1);
});
