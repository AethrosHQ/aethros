import { describe, expect, it } from "vitest";
import elysium from "../lib/deployments/elysium.json";
import type { Deployment } from "../lib/contracts";
import { explorerAddressUrl, PHASES, RELEASES, releaseContracts, STATUS_LABEL, waveProgress } from "../lib/roadmap";

const MONTHS = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Q[1-4])\b|\b20\d\d\b/;

describe("roadmap content", () => {
  it("has three phases in order, each with items and a known status", () => {
    expect(PHASES.map((p) => p.id)).toEqual(["now", "next", "later"]);
    for (const p of PHASES) {
      expect(p.items.length).toBeGreaterThan(0);
      expect(STATUS_LABEL[p.status]).toBeTruthy();
      for (const it of p.items) expect(STATUS_LABEL[it.status]).toBeTruthy();
    }
  });

  it("never puts a date on a future item", () => {
    for (const p of PHASES)
      for (const it of p.items) {
        if (it.status === "shipped") continue;
        expect(it.text).not.toMatch(MONTHS);
        expect(it.meta ?? "").not.toMatch(MONTHS);
      }
  });

  it("shows live progress on exactly one item, the Genesis wave", () => {
    const withProgress = PHASES.flatMap((p) => p.items).filter((i) => i.genesisProgress);
    expect(withProgress).toHaveLength(1);
    expect(withProgress[0].text).toContain("333");
  });

  it("dates the Genesis release", () => {
    const genesis = RELEASES.find((r) => r.id === "genesis")!;
    expect(genesis.date).toBe("December 2026");
    expect(genesis.items).toHaveLength(6);
  });

  it("lists the token release with its contract and the Montra link", () => {
    const token = RELEASES.find((r) => r.id === "token")!;
    expect(token.date).toBe("December 2026");
    expect(token.contracts?.[0].address).toBe("0xc593daf34c42424a998245175e84aeb07f23e5a7");
    expect(token.action?.href).toBe("https://montramarkets.xyz/token/0xc593daf34c42424a998245175e84aeb07f23e5a7");
    const launch = PHASES.flatMap((p) => p.items).find((i) => i.text.includes("token launch"))!;
    expect(launch.status).toBe("shipped");
  });
});

describe("roadmap helpers", () => {
  it("lists ShadeNFT, SummoningUrn and HarvestPool from the deployment", () => {
    const refs = releaseContracts(elysium as Deployment);
    expect(refs.map((r) => r.name)).toEqual(["ShadeNFT", "SummoningUrn", "HarvestPool"]);
    expect(refs[0].address).toBe(elysium.nft);
    expect(refs[1].address).toBe(elysium.urn);
    expect(refs[2].address).toBe(elysium.pool);
    expect(releaseContracts(null)).toEqual([]);
  });

  it("builds explorer address links", () => {
    expect(explorerAddressUrl("https://elysium.kinetiq.xyz/explorer", "0xabc")).toBe(
      "https://elysium.kinetiq.xyz/explorer/address/0xabc",
    );
    expect(explorerAddressUrl("https://x.test/explorer/", "0xabc")).toBe("https://x.test/explorer/address/0xabc");
  });

  it("clamps wave progress", () => {
    expect(waveProgress(0, 333)).toBe(0);
    expect(waveProgress(111, 333)).toBeCloseTo(1 / 3);
    expect(waveProgress(400, 333)).toBe(1);
    expect(waveProgress(5, 0)).toBe(0);
    expect(waveProgress(Number.NaN, 333)).toBe(0);
  });
});
