/**
 * Fixed-pose look capture: the same five frames every run, so a look change has a BEFORE and an
 * AFTER a judge can compare. Run through capture-lock.sh against a dev server.
 *
 *   MIDWAY_URL=http://127.0.0.1:5311 MIDWAY_SHOTS=~/Downloads/x/before tools/capture-look.sh
 */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const URL = process.env.MIDWAY_URL || "http://127.0.0.1:5311";
const OUT = process.env.MIDWAY_SHOTS || "screenshots/look";
const LABEL = process.env.MIDWAY_LABEL || "";

const browser = await chromium.launch({
  headless: false,
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--disable-gpu-sandbox", "--ignore-gpu-blocklist", "--ozone-platform=x11"],
});
const errors = [];
const markers = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    const t = m.text();
    // The engine posts telemetry cross-origin, and COEP blocks it: not a game error.
    if (m.type() === "error" && !/api\/telemetry/.test(m.location()?.url ?? "")) errors.push(`${t} ${m.location()?.url ?? ""}`);
    if (/^TN_/.test(t)) markers.push(t.slice(0, 600));
  });
  await page.goto(URL);
  await page.waitForSelector("#loading.hidden", { state: "attached", timeout: 180000 });
  await page.waitForSelector("#briefing:not(.hidden)");
  await page.evaluate(async () => {
    const urls = performance.getEntriesByType("resource").map((e) => e.name).filter((n) => /\/src\/game\.ts(?:\?|$)/.test(n));
    for (const url of urls.reverse()) {
      const scene = (await import(url)).default.scene;
      if (scene) { window.midway = scene; break; }
    }
    if (!window.midway) throw new Error("Loaded game has no scene");
  });
  // An A/B arm: merge MIDWAY_LOOK (JSON) into the world's look and rebuild the post chain.
  if (process.env.MIDWAY_LOOK) await page.evaluate((o) => { const W = window.midway.world; W.constructor.LOOK = { ...W.constructor.LOOK, ...o }; W.applyLook(); }, JSON.parse(process.env.MIDWAY_LOOK));
  const adapter = await page.evaluate(async () => {
    const a = await navigator.gpu.requestAdapter();
    return { vendor: a.info.vendor, architecture: a.info.architecture, description: a.info.description };
  });
  assert.ok(adapter.vendor && !/swiftshader|lavapipe/i.test(JSON.stringify(adapter)), `software adapter: ${JSON.stringify(adapter)}`);
  console.log("adapter", JSON.stringify(adapter));
  await mkdir(OUT, { recursive: true });
  // Let the deferred hulls stream in and the exposure settle before the first frame.
  await page.waitForTimeout(6000);

  const poses = await page.evaluate(() => {
    const s = window.midway, b = s.world.battle;
    const home = b.ships.find((x) => x.id === b.player.home) ?? b.ships[0], sun = s.world.sunDir;
    const enemy = b.ships.find((x) => x.team !== "us" && x.kind === "carrier") ?? b.ships.find((x) => x.team !== "us");
    return { home: { x: home.x, z: home.z, heading: home.heading }, enemy: { x: enemy.x, z: enemy.z }, sun: { x: sun.x, y: sun.y, z: sun.z } };
  });
  const { home, sun } = poses;
  const along = (d, h) => ({ x: home.x - sun.x * d, y: h, z: home.z - sun.z * d });
  const shots = [
    // Sea toward the low dawn sun: glitter, reflection, horizon haze.
    ["sea-sun-300m", along(600, 300), { x: home.x + sun.x * 3000, y: 0, z: home.z + sun.z * 3000 }],
    // Sea away from the sun: body colour and sky reflection.
    ["sea-away-120m", along(-400, 120), { x: home.x - sun.x * 3000, y: 0, z: home.z - sun.z * 3000 }],
    // Low over the water beside the carrier: wave detail and wake.
    ["sea-low-12m", { x: home.x + 90, y: 12, z: home.z + 160 }, { x: home.x, y: 4, z: home.z }],
    // The deck from above: contact shadows, island shadow, deck crew.
    ["deck-45m", { x: home.x + 35, y: 45, z: home.z + 50 }, { x: home.x, y: 12, z: home.z }],
    // The task force at range: distant hull shadows and ambient.
    ["fleet-1500m", along(1500, 260), { x: home.x, y: 0, z: home.z }],
  ];
  const report = { label: LABEL, adapter, shots: [] };
  const only = process.env.MIDWAY_POSES?.split(",");
  for (const [name, eye, at] of shots.filter(([n]) => !only || only.includes(n))) {
    await page.evaluate(({ eye, at }) => {
      const s = window.midway, w = s.world;
      s.paused = true;
      w.__updateCamera ??= w.updateCamera;
      w.updateCamera = () => {};
      w.camera.position.set(eye.x, eye.y, eye.z);
      w.camera.lookAt(at.x, at.y, at.z);
      w.camera.updateMatrixWorld();
      // The briefing and HUD sit over the frame; hide every DOM layer but the canvas.
      for (const el of document.body.children) if (!el.querySelector?.("canvas") && el.tagName !== "CANVAS") el.style.visibility = "hidden";
    }, { eye, at });
    const before = markers.length;
    await page.waitForTimeout(6500);
    const budget = markers.slice(before).filter((m) => m.startsWith("TN_FRAME_BUDGET:")).pop();
    const frame = budget ? (() => { try { return JSON.parse(budget.slice(16).replace(/,"[^"]*$/, "") + "}").frame; } catch { return /"frame":\{[^}]*\}/.exec(budget)?.[0]; } })() : undefined;
    // Frame timing at this pose: rAF intervals over ~2 s.
    const timing = await page.evaluate(() => new Promise((res) => {
      const t = []; let last = performance.now();
      const tick = (now) => { t.push(now - last); last = now; if (t.length < 120) requestAnimationFrame(tick); else { t.sort((a, b) => a - b); res({ medianMs: +t[60].toFixed(2), p95Ms: +t[114].toFixed(2) }); } };
      requestAnimationFrame(tick);
    }));
    await page.screenshot({ path: `${OUT}/${name}.png` });
    report.shots.push({ name, ...timing, frame });
    console.log(name, JSON.stringify(timing), typeof frame === "string" ? frame : JSON.stringify(frame));
  }
  report.markers = [...new Set(markers.map((m) => m.split(/[ {]/)[0]))];
  report.stages = markers.filter((m) => /^TN_(RENDER_CHAIN|WORLD_ENVIRONMENT|VIRTUAL_SHADOW|TONEMAP|QUALITY)/.test(m)).slice(0, 8);
  report.chain = markers.filter((m) => /TN_RENDER_CHAIN|TN_VIRTUAL_SHADOW|TN_TONEMAP|TN_AUTO_EXPOSURE|TN_SCENE_WARNING|TN_FRAME_BUDGET/.test(m)).slice(-12);
  report.errors = errors;
  await writeFile(`${OUT}/report.json`, JSON.stringify(report, null, 2));
  assert.deepEqual(errors, [], `page errors: ${errors.join("\n")}`);
} catch (e) {
  console.log("errors", JSON.stringify(errors.slice(0, 20), null, 1));
  console.log("markers", JSON.stringify(markers.slice(-30), null, 1));
  throw e;
} finally {
  await browser.close();
}
