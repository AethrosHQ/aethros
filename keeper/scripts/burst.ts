// Local load test for the keeper: fires a burst of commits at an anvil fork and measures how
// fast the keeper reveals them. Refuses to run against anything that is not an anvil node.
//
//   RPC_URL=http://127.0.0.1:8545 NETWORK=anvil npx tsx scripts/burst.ts
//
// Env: BURST_COMMITS (default 70), BURST_SECONDS (default 30), BURST_ACCOUNTS (default 7).
// Committers are fresh keys funded with anvil_setBalance; nothing here ever touches a live chain.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  parseEther,
  toHex,
  type Address,
  type Hash,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { urnAbi } from "../src/abi";
import { HASH_WINDOW } from "../src/logic";

const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const network = process.env.NETWORK ?? "anvil";
const COMMITS = Number(process.env.BURST_COMMITS ?? 70);
const SECONDS = Number(process.env.BURST_SECONDS ?? 30);
const ACCOUNTS = Number(process.env.BURST_ACCOUNTS ?? 7);
const WAIT_LIMIT_MS = 300_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const transport = http(rpcUrl);
  const raw = createPublicClient({ transport });
  try {
    await raw.request({ method: "anvil_nodeInfo" as any, params: [] as any });
  } catch {
    throw new Error(`refusing: ${rpcUrl} does not answer anvil_nodeInfo (not an anvil node)`);
  }

  const depPath = fileURLToPath(new URL(`../../deployments/${network}.json`, import.meta.url));
  const dep = JSON.parse(readFileSync(depPath, "utf8")) as { urn: Address; chainId: number };
  const chain = defineChain({
    id: dep.chainId,
    name: network,
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
  const pub = createPublicClient({ chain, transport, pollingInterval: 250 });

  const accounts = Array.from({ length: ACCOUNTS }, () => privateKeyToAccount(generatePrivateKey()));
  for (const a of accounts) {
    await raw.request({ method: "anvil_setBalance" as any, params: [a.address, toHex(parseEther("1000"))] as any });
  }
  const wallets = accounts.map((account) => createWalletClient({ account, chain, transport, pollingInterval: 250 }));
  const nonces = await Promise.all(accounts.map((a) => pub.getTransactionCount({ address: a.address })));

  const price = await pub.readContract({ address: dep.urn, abi: urnAbi, functionName: "price" });
  const spacing = (SECONDS * 1000) / COMMITS;
  console.log(`burst: ${COMMITS} commits over ~${SECONDS}s from ${ACCOUNTS} fresh accounts, urn=${dep.urn}`);

  type Sent = { hash: Hash; at: number };
  const sent: Sent[] = [];
  const t0 = Date.now();
  for (let i = 0; i < COMMITS; i++) {
    const k = i % ACCOUNTS;
    const count = (i % 4) + 1; // 1..4 Shades, at most 175 per 70 commits: fits the Genesis wave
    const hash = await wallets[k].writeContract({
      address: dep.urn,
      abi: urnAbi,
      functionName: "commit",
      args: [count, 0],
      value: price * BigInt(count),
      nonce: nonces[k]++,
      gas: 400_000n,
    });
    sent.push({ hash, at: Date.now() });
    const wait = t0 + (i + 1) * spacing - Date.now();
    if (wait > 0) await sleep(wait);
  }
  const burstMs = Date.now() - t0;

  const commits: Array<{ id: bigint; target: bigint; block: bigint; at: number; count: number }> = [];
  for (const s of sent) {
    const rc = await pub.waitForTransactionReceipt({ hash: s.hash });
    if (rc.status !== "success") throw new Error(`commit reverted: ${s.hash}`);
  }
  const firstBlock = (await pub.getTransactionReceipt({ hash: sent[0].hash })).blockNumber;
  const lastBlock = (await pub.getTransactionReceipt({ hash: sent[sent.length - 1].hash })).blockNumber;
  const committed = await pub.getContractEvents({
    address: dep.urn,
    abi: urnAbi,
    eventName: "Committed",
    fromBlock: firstBlock,
    toBlock: lastBlock,
    strict: true,
  });
  const ourHashes = new Set(sent.map((s) => s.hash));
  const atByHash = new Map(sent.map((s) => [s.hash, s.at]));
  for (const l of committed) {
    if (!ourHashes.has(l.transactionHash)) continue;
    commits.push({ id: l.args.id, target: l.args.target, block: l.blockNumber, at: atByHash.get(l.transactionHash)!, count: l.args.count });
  }
  console.log(`burst sent in ${(burstMs / 1000).toFixed(1)}s: ${commits.length} commits, ${commits.reduce((a, c) => a + c.count, 0)} Shades, blocks ${firstBlock}..${lastBlock}`);

  // Wait for the keeper. Track when each commit is first seen revealed.
  const seenAt = new Map<bigint, number>();
  const waitStart = Date.now();
  while (seenAt.size < commits.length && Date.now() - waitStart < WAIT_LIMIT_MS) {
    const rows = await pub.multicall({
      allowFailure: false,
      contracts: commits.map((c) => ({ address: dep.urn, abi: urnAbi, functionName: "commits", args: [c.id] }) as const),
      multicallAddress: "0xcA11bde05977b3631167028862bE2a173976CA11",
    });
    const now = Date.now();
    rows.forEach((r, i) => {
      if (r[5] && !seenAt.has(commits[i].id)) seenAt.set(commits[i].id, now);
    });
    if (seenAt.size < commits.length) await sleep(250);
  }

  const head = await pub.getBlockNumber();
  const revealed = await pub.getContractEvents({
    address: dep.urn,
    abi: urnAbi,
    eventName: "Revealed",
    fromBlock: firstBlock,
    toBlock: head,
    strict: true,
  });
  const revealBlock = new Map(revealed.map((l) => [l.args.id, l.blockNumber]));

  let late = 0;
  let minLeft: bigint | null = null;
  let maxLatency = 0;
  const latencies: number[] = [];
  for (const c of commits) {
    const rb = revealBlock.get(c.id);
    if (rb === undefined) {
      late++;
      continue;
    }
    const left = c.target + HASH_WINDOW - rb;
    if (left < 0n) late++;
    if (minLeft === null || left < minLeft) minLeft = left;
    const lat = (seenAt.get(c.id) ?? Date.now()) - c.at;
    latencies.push(lat);
    if (lat > maxLatency) maxLatency = lat;
  }
  latencies.sort((a, b) => a - b);
  const median = latencies.length ? latencies[Math.floor(latencies.length / 2)] : 0;
  const lastCommitAt = Math.max(...commits.map((c) => c.at));
  const allDoneAt = seenAt.size ? Math.max(...seenAt.values()) : Date.now();

  console.log(`revealed ${revealBlock.size >= commits.length ? "all" : `${seenAt.size}/${commits.length}`} commits`);
  console.log(`commit->reveal latency: median ${(median / 1000).toFixed(1)}s, max ${(maxLatency / 1000).toFixed(1)}s`);
  console.log(`all revealed ${((allDoneAt - lastCommitAt) / 1000).toFixed(1)}s after the last commit (${((allDoneAt - t0) / 1000).toFixed(1)}s after the first)`);
  console.log(`smallest margin to target+256: ${minLeft} blocks; late or missing: ${late}`);
  if (late > 0 || seenAt.size < commits.length) process.exit(1);
}

main().catch((e) => {
  console.error(`burst failed: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`);
  process.exit(1);
});
