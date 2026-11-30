/**
 * The carrier-dive frame probe: spawn airborne, cruise 4 s, dive on the enemy carrier with guns and
 * a bomb for 9 s, pull out for 4 s. Prints fps and p95 per phase plus late shader builds.
 * Real clock, fixed 1920x1080 viewport, real GPU. Run through capture-lock.sh against a dev server.
 *
 *   MIDWAY_URL=http://127.0.0.1:5311 tools/capture-lock.sh node tools/perf-dive.mjs
 */
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const BASE = process.env.MIDWAY_URL || "http://127.0.0.1:5311";
const RUNS = Number(process.env.MIDWAY_RUNS || 1);
const probe = await readFile(new URL("./dive-probe.js", import.meta.url), "utf8");
const browser = await chromium.launch({
  headless: false,
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--disable-gpu-sandbox", "--ignore-gpu-blocklist", "--ozone-platform=x11", "--window-position=1920,0"],
});
try {
  for (let run = 0; run < RUNS; run++) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    let profile = null;
    if (process.env.MIDWAY_PROFILE) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.setSamplingInterval", { interval: 250 });
      await page.exposeBinding("__prof", async (_, on) => { if (on) await cdp.send("Profiler.start"); else profile = (await cdp.send("Profiler.stop")).profile; });
    }
    await page.goto(`${BASE}/${process.env.MIDWAY_DEBUG ? "?tnDebug=1" : ""}`);
    const adapter = await page.evaluate(async () => (await navigator.gpu.requestAdapter()).info.description || "?");
    const r = await page.evaluate(`(${probe})()`);
    const row = (n, s) => `${n.padEnd(7)} fps ${String(s.fps).padStart(5)}  p50 ${s.p50}  p95 ${s.p95}  p99 ${s.p99}  max ${s.max}  >20ms ${s.over20}/${s.n}`;
    console.log(`run ${run + 1} ${r.vp} ${adapter}`);
    for (const n of ["cruise", "dive", "after"]) console.log("  " + row(n, r[n]));
    console.log(`  late shaders: ${r.lateBeforeDive} at spawn, ${r.lateInDive.length} in dive; events ${JSON.stringify(r.log)}`);
    console.log('  budget windows [p50,p95,max] ms:');
    for (const b of r.budgets) console.log(`   t=${b.at} work ${b.work} gpu ${b.gpu} jsBefore ${b.jsBefore} wasmScene ${b.wasmScene}`);
    if (process.env.MIDWAY_SETTLE) {
      // After the fight: fly level away from the fleet for 60 s, then ask whether the ripple field
      // still solves every frame although no splash has landed near the aircraft since.
      const settle = await page.evaluate(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const b = window.midway.battle, p = b.player, f = window.midway.world.ripples.effects.wave;
        const away = Math.atan2(p.x - b.ships[0].x, -(p.z - b.ships[0].z));
        const fly = () => { if (p.mode !== "flight") window.midway.action("Enter"); Object.assign(p, { y: 1500, heading: away, pitch: 0, roll: 0, hp: p.maxHp ?? p.hp }); p.flight?.setAttitude?.(away, 0, 0); };
        for (let i = 0; i < 60; i++) { fly(); await sleep(1000); }
        const v0 = f.version, t0 = performance.now();
        await sleep(2000);
        const energy = f.energy();
        let peak = 0; for (const h of f.height) peak = Math.max(peak, Math.abs(h));
        return { versionsPerSecond: +((f.version - v0) / ((performance.now() - t0) / 1000)).toFixed(1), energy, peakHeightM: peak, nearestSplashS: +(b.time - Math.max(0, ...b.effects.filter((e) => e.type === "splash" || e.waterKind).map((e) => e.t ?? e.time ?? 0))).toFixed(1) };
      });
      console.log("  ripple field 60 s after the fight:", JSON.stringify(settle));
    }
    if (profile) {
      const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
      const dt = new Map(); profile.samples.forEach((id, i) => dt.set(id, (dt.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)));
      let total = 0;
      for (const [id, us] of dt) { const n = byId.get(id).callFrame; const key = `${n.functionName || "(anon)"} ${n.url.split("/").slice(-2).join("/").replace(/\?.*/, "")}:${n.lineNumber + 1}`; self.set(key, (self.get(key) ?? 0) + us); total += us; }
      console.log(`  CPU self time over ${(total / 1e6).toFixed(1)} s:`);
      for (const [k, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.MIDWAY_PROFILE_TOP || 35))) console.log(`   ${(100 * us / total).toFixed(1).padStart(5)}%  ${k}`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
