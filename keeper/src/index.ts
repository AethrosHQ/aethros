import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  formatEther,
  http,
  type Address,
  type Hash,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ARBSYS_ADDRESS, arbSysAbi, launchHookAbi, montraTokenAbi, poolAbi, urnAbi } from "./abi";
import {
  computeFeeSplit,
  feeSplitDue,
  halveChunk,
  MAX_SCAN_CHUNKS_PER_TICK,
  nextScanRange,
  isLowBalance,
  isNotRecipientError,
  isQuietHarvestError,
  isRangeLimitError,
  orderReveals,
  parseClaimConfig,
  parseFeeConfig,
  parseLogChunk,
  resolveStartBlock,
  revealDeadline,
  shouldClaim,
  shouldHarvest,
  shouldPoke,
  shouldReveal,
  withGasBuffer,
} from "./logic";

/** Pause between ticks. Each tick discovers commits, reveals everything due, then maybe pokes or harvests. */
const POLL_MS = 1_000;
/** viem block / receipt polling. */
const POLLING_INTERVAL_MS = 500;
/** Commits read per multicall while walking ids. */
const WALK_BATCH = 200;
/** Gas estimates run in parallel, at most this many at once (public RPCs rate-limit bursts). */
const ESTIMATE_CONCURRENCY = 8;
/** Most reveals sent in one tick; the rest follow on the next tick. */
const MAX_REVEALS_PER_TICK = 100;
const RECEIPT_TIMEOUT_MS = 60_000;
const HARVEST_CHECK_MS = 30_000;
const BALANCE_CHECK_MS = 5 * 60_000;
const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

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

/** Runs `fn` over `items` with at most `limit` calls in flight; results keep input order. */
async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (x: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) {
      try {
        out[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        out[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

async function main() {
  const rpcUrl = need("RPC_URL");
  const network = need("NETWORK");
  const pk = need("KEEPER_PK") as Hex;
  let chunk = parseLogChunk(process.env.LOG_CHUNK);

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
    // Deployed on Elysium; a local fork inherits it.
    contracts: { multicall3: { address: MULTICALL3 } },
  });
  const account = privateKeyToAccount(pk);
  const pub = createPublicClient({ chain, transport, pollingInterval: POLLING_INTERVAL_MS });
  const wallet = createWalletClient({ account, chain, transport, pollingInterval: POLLING_INTERVAL_MS });

  // Optional fee share: a dedicated fee wallet whose HYPE is split between the pool and the owner.
  const feePk = process.env.FEE_WALLET_PK?.trim();
  const feeAccount = feePk ? privateKeyToAccount(feePk as Hex) : null;
  const feeCfg = parseFeeConfig(process.env, {
    feeWalletAddress: feeAccount?.address ?? null,
    keeperAddress: account.address,
    poolAddress: dep.pool,
  });
  const feeWallet = feeAccount ? createWalletClient({ account: feeAccount, chain, transport, pollingInterval: POLLING_INTERVAL_MS }) : null;

  let claimCfg = parseClaimConfig(process.env, feeCfg !== null);
  if (process.env.MONTRA_TOKEN?.trim() && !feeCfg) log("MONTRA_TOKEN ignored: FEE_WALLET_PK is not set");
  let montra: { hook: Address; poolId: Hex } | null = null;

  const arbBlock = () =>
    pub.readContract({ address: ARBSYS_ADDRESS, abi: arbSysAbi, functionName: "arbBlockNumber" });

  log(`keeper ${account.address} network=${network} chain=${dep.chainId} urn=${dep.urn} pool=${dep.pool}`);

  // Unrevealed commits: id -> target.
  const pending = new Map<bigint, bigint>();

  // ---------------------------------------------------------------- discovery

  // Authoritative: walk commit ids 1..commitCount once each. A revealed commit never becomes
  // unrevealed, so ids below the cursor only need re-checking while they are pending.
  let walked = 0n;
  async function walkCommits() {
    const count = await pub.readContract({ address: dep.urn, abi: urnAbi, functionName: "commitCount" });
    while (walked < count) {
      const from = walked + 1n;
      const to = from + BigInt(WALK_BATCH) - 1n < count ? from + BigInt(WALK_BATCH) - 1n : count;
      const ids: bigint[] = [];
      for (let i = from; i <= to; i++) ids.push(i);
      const rows = await pub.multicall({
        allowFailure: false,
        contracts: ids.map((id) => ({ address: dep.urn, abi: urnAbi, functionName: "commits", args: [id] }) as const),
      });
      rows.forEach((c, i) => {
        if (!c[5]) pending.set(ids[i], c[3]);
      });
      walked = to;
    }
  }

  // Fast path only: Committed / Revealed logs. Failures never block the walk above.
  const head = await pub.getBlockNumber();
  const startFrom = resolveStartBlock(process.env.START_BLOCK, head);
  let scanned = startFrom - 1n;
  async function scanLogs() {
    const latest = await pub.getBlockNumber();
    // At most MAX_SCAN_CHUNKS_PER_TICK successful chunks per tick; the rest follows next tick.
    for (let done = 0; ; ) {
      const range = nextScanRange(scanned, latest, chunk, done);
      if (!range) return;
      try {
        const [committed, revealed] = await Promise.all([
          pub.getContractEvents({ address: dep.urn, abi: urnAbi, eventName: "Committed", fromBlock: range.from, toBlock: range.to }),
          pub.getContractEvents({ address: dep.urn, abi: urnAbi, eventName: "Revealed", fromBlock: range.from, toBlock: range.to }),
        ]);
        for (const l of committed) pending.set(l.args.id!, l.args.target!);
        for (const l of revealed) pending.delete(l.args.id!);
        scanned = range.to;
        done++;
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

  // ------------------------------------------------------------------ reveals

  /**
   * Reveals every due commit in one go: gas is estimated for all of them (which also weeds out
   * commits someone else already revealed), then the transactions are sent back to back with
   * locally assigned sequential nonces, and only then are the receipts awaited together.
   */
  async function revealDue(blk: bigint) {
    const due = orderReveals(
      [...pending].map(([id, target]) => ({ id, target })),
      blk,
    ).slice(0, MAX_REVEALS_PER_TICK);
    if (due.length === 0) return;

    const estStart = Date.now();
    const estimates = await mapLimit(due, ESTIMATE_CONCURRENCY, (c) =>
      pub.estimateContractGas({ account, address: dep.urn, abi: urnAbi, functionName: "reveal", args: [c.id] }),
    );
    const ready: Array<{ id: bigint; target: bigint; gas: bigint }> = [];
    estimates.forEach((r, i) => {
      const c = due[i];
      if (r.status === "fulfilled") {
        ready.push({ ...c, gas: withGasBuffer(r.value) });
        return;
      }
      const text = errText(r.reason);
      if (/\bAlreadyRevealed\b/.test(text)) {
        pending.delete(c.id);
        log(`id=${c.id} already revealed`);
      } else if (!/\bTooEarly\b/.test(text)) {
        log(`reveal id=${c.id} estimate failed: ${errMsg(r.reason)}`);
      }
    });
    if (ready.length === 0) return;

    const estMs = Date.now() - estStart;
    const fees = await pub.estimateFeesPerGas();
    let nonce = await pub.getTransactionCount({ address: account.address, blockTag: "pending" });
    const sent: Array<{ id: bigint; target: bigint; hash: Hash; at: number }> = [];
    const sendStart = Date.now();
    for (const c of ready) {
      try {
        const hash = await wallet.writeContract({
          address: dep.urn,
          abi: urnAbi,
          functionName: "reveal",
          args: [c.id],
          nonce,
          gas: c.gas,
          maxFeePerGas: fees.maxFeePerGas,
          maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
        });
        sent.push({ id: c.id, target: c.target, hash, at: Date.now() });
        nonce++;
      } catch (e) {
        // The nonce may not have been used; stop here so later nonces cannot leave a gap.
        // Next tick re-reads the pending nonce and retries what is left.
        log(`reveal id=${c.id} send failed, retrying next tick: ${errMsg(e)}`);
        break;
      }
    }
    if (sent.length === 0) return;
    const sendMs = Date.now() - sendStart;

    const rcStart = Date.now();
    const receipts = await Promise.allSettled(
      sent.map((s) => pub.waitForTransactionReceipt({ hash: s.hash, timeout: RECEIPT_TIMEOUT_MS })),
    );
    let ok = 0;
    receipts.forEach((r, i) => {
      const s = sent[i];
      if (r.status === "fulfilled" && r.value.status === "success") {
        ok++;
        pending.delete(s.id);
        const kind = shouldReveal(s.target, blk);
        const left = revealDeadline(s.target) - r.value.blockNumber;
        log(`${kind} id=${s.id} target=${s.target} block=${r.value.blockNumber} blocksLeft=${left} ms=${Date.now() - s.at} tx=${s.hash}`);
      } else if (r.status === "fulfilled") {
        log(`reveal id=${s.id} reverted tx=${s.hash}`);
      } else {
        log(`reveal id=${s.id} receipt not seen yet tx=${s.hash}: ${errMsg(r.reason)}`);
      }
    });
    log(`reveal batch: ${ok}/${sent.length} confirmed (estimate ${estMs}ms, send ${sendMs}ms, receipts ${Date.now() - rcStart}ms), ${pending.size} still pending`);
  }

  // -------------------------------------------------------------- poke, harvest

  let lastBlock = -1n;
  let lastBlockAt = Date.now();
  let lastHarvestCheck = 0;
  let lastBalanceCheck = 0;

  async function maybeHarvest() {
    if (Date.now() - lastHarvestCheck < HARVEST_CHECK_MS) return;
    lastHarvestCheck = Date.now();
    const last = await pub.readContract({ address: dep.pool, abi: poolAbi, functionName: "lastHarvest" });
    const block = await pub.getBlock();
    if (!shouldHarvest(last, block.timestamp)) return;
    // With no weight harvest() is a no-op that never sets lastHarvest; don't burn gas on it.
    const weight = await pub.readContract({ address: dep.pool, abi: poolAbi, functionName: "totalWeight" });
    if (weight === 0n) return;
    let request;
    try {
      ({ request } = await pub.simulateContract({ account, address: dep.pool, abi: poolAbi, functionName: "harvest" }));
    } catch (e) {
      if (!isQuietHarvestError(errText(e))) log(`harvest simulation failed: ${errMsg(e)}`);
      return;
    }
    try {
      const hash = await wallet.writeContract(request);
      const rc = await pub.waitForTransactionReceipt({ hash, timeout: RECEIPT_TIMEOUT_MS });
      if (rc.status === "success") log(`harvest tx=${hash}`);
      else log(`harvest reverted tx=${hash}`);
    } catch (e) {
      log(`harvest failed: ${errMsg(e)}`);
    }
  }

  async function checkBalance() {
    if (Date.now() - lastBalanceCheck < BALANCE_CHECK_MS) return;
    lastBalanceCheck = Date.now();
    const bal = await pub.getBalance({ address: account.address });
    if (isLowBalance(bal)) log(`WARNING keeper balance low: ${formatEther(bal)} HYPE (top up above 0.05 HYPE)`);
  }

  // ------------------------------------------------------------------ fee share

  let lastFeeSplitAt = 0;

  /** Forwards the fee wallet's HYPE: the pool share first, then the owner share only if that succeeded. */
  async function maybeSplitFees() {
    if (!feeCfg || !feeWallet) return;
    if (!feeSplitDue(lastFeeSplitAt, Date.now(), feeCfg.intervalSec)) return;
    lastFeeSplitAt = Date.now();
    const balance = await pub.getBalance({ address: feeCfg.feeWallet });
    const split = computeFeeSplit(balance, feeCfg.gasBufferWei, feeCfg.minSplitWei, feeCfg.poolBps);
    if (!split) return;
    const poolHash = await feeWallet.sendTransaction({ to: dep.pool, value: split.toPool });
    const poolRc = await pub.waitForTransactionReceipt({ hash: poolHash, timeout: RECEIPT_TIMEOUT_MS });
    if (poolRc.status !== "success") {
      log(`fee split: pool transfer reverted tx=${poolHash}, owner share not sent, retrying next interval`);
      return;
    }
    const ownerHash = await feeWallet.sendTransaction({ to: feeCfg.owner, value: split.toOwner });
    const ownerRc = await pub.waitForTransactionReceipt({ hash: ownerHash, timeout: RECEIPT_TIMEOUT_MS });
    if (ownerRc.status !== "success") {
      log(`fee split: owner transfer reverted tx=${ownerHash} (pool share already sent tx=${poolHash})`);
      return;
    }
    log(`fee split: pool ${formatEther(split.toPool)} HYPE tx=${poolHash}, owner ${formatEther(split.toOwner)} HYPE tx=${ownerHash}`);
  }

  // ------------------------------------------------------------- Montra claim

  /** Validates MONTRA_TOKEN at startup. Any problem disables the claim step; it never stops the keeper. */
  async function initClaim() {
    if (!claimCfg || !feeAccount) return;
    try {
      const code = await pub.getCode({ address: claimCfg.token });
      if (!code || code === "0x") throw new Error(`MONTRA_TOKEN ${claimCfg.token} has no code on this chain`);
      const [hook, poolId] = await Promise.all([
        pub.readContract({ address: claimCfg.token, abi: montraTokenAbi, functionName: "hook" }),
        pub.readContract({ address: claimCfg.token, abi: montraTokenAbi, functionName: "poolId" }),
      ]);
      log(`montra token ${claimCfg.token} hook=${hook} poolId=${poolId}`);
      try {
        const sim = await pub.simulateContract({
          account: feeAccount,
          address: hook,
          abi: launchHookAbi,
          functionName: "claim",
          args: [poolId, feeAccount.address],
        });
        log(`montra claim on: claimable now ${formatEther(sim.result)} HYPE, minimum ${formatEther(claimCfg.minClaimWei)} HYPE`);
      } catch (e) {
        if (isNotRecipientError(errText(e))) {
          log(`WARNING fee wallet ${feeAccount.address} is not the recipient of the Montra pool ${poolId}; claim step disabled`);
          claimCfg = null;
          return;
        }
        throw e;
      }
      montra = { hook, poolId };
    } catch (e) {
      log(`WARNING montra claim disabled: ${errMsg(e)}`);
      claimCfg = null;
    }
  }

  /** Sweeps the Montra creator tab into the fee wallet as native HYPE, when it is worth the gas. */
  async function maybeClaimMontra() {
    if (!claimCfg || !montra || !feeWallet || !feeAccount || !feeCfg) return;
    // Same cadence as the split, which runs right after and stamps lastFeeSplitAt.
    if (!feeSplitDue(lastFeeSplitAt, Date.now(), feeCfg.intervalSec)) return;
    const { hook, poolId } = montra;
    const sim = await pub.simulateContract({
      account: feeAccount,
      address: hook,
      abi: launchHookAbi,
      functionName: "claim",
      args: [poolId, feeAccount.address],
    });
    if (!shouldClaim(sim.result, claimCfg.minClaimWei)) {
      log(`montra claim skipped: ${formatEther(sim.result)} HYPE is below the minimum`);
      return;
    }
    const hash = await feeWallet.writeContract(sim.request);
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: RECEIPT_TIMEOUT_MS });
    if (rc.status !== "success") {
      log(`montra claim reverted tx=${hash}`);
      return;
    }
    log(`montra claim: ${formatEther(sim.result)} HYPE tx=${hash}`);
  }

  async function tick() {
    // Reveals come first: the log fast path is optional and must never delay them.
    try {
      await walkCommits();
    } catch (e) {
      log(`commit walk failed (continuing with ${pending.size} known pending): ${errMsg(e)}`);
    }

    const blk = await arbBlock();
    if (blk !== lastBlock) {
      lastBlock = blk;
      lastBlockAt = Date.now();
    }

    await revealDue(blk);

    try {
      await scanLogs();
    } catch (e) {
      log(`log scan failed (the id walk still covers every commit): ${errMsg(e)}`);
    }

    const waiting = [...pending.values()].filter((t) => shouldReveal(t, blk) === "wait").length;
    if (shouldPoke(waiting, Date.now() - lastBlockAt)) {
      try {
        const hash = await wallet.sendTransaction({ to: account.address, value: 0n });
        await pub.waitForTransactionReceipt({ hash, timeout: RECEIPT_TIMEOUT_MS });
        log(`poke arbBlock=${blk} stalled=${Math.round((Date.now() - lastBlockAt) / 1000)}s tx=${hash}`);
      } catch (e) {
        log(`poke failed: ${errMsg(e)}`);
      }
      lastBlockAt = Date.now();
    }

    try {
      await checkBalance();
    } catch (e) {
      log(`balance check failed: ${errMsg(e)}`);
    }
    await maybeHarvest();
    // The claim has its own guard: a failure must not block splitting what the wallet already holds.
    try {
      await maybeClaimMontra();
    } catch (e) {
      log(`montra claim failed (continuing with the split): ${errMsg(e)}`);
    }
    try {
      await maybeSplitFees();
    } catch (e) {
      log(`fee split failed (retrying next interval): ${errMsg(e)}`);
    }
  }

  if (feeCfg) {
    log(`fee share on: wallet ${feeCfg.feeWallet} pool=${feeCfg.poolBps}bps owner=${feeCfg.owner} every ${feeCfg.intervalSec}s`);
  }
  await initClaim();
  log(`log fast path from block ${startFrom} (${MAX_SCAN_CHUNKS_PER_TICK} chunks per tick, after reveals); id walk from commit 1`);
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
