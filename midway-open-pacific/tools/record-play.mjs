/**
 * You fly, this records. Opens Midway on the real display and records ONLY the game tab at 60 fps.
 * It skips the briefing and drops you airborne. F8 puts you in a dive on the Japanese carrier,
 * F7 puts you 250 m behind a Zero.
 *   F9  start a take; F9 again saves it to $MIDWAY_REEL as take-01.mp4, take-02.mp4, ...
 *   Close the window to finish.
 *
 *   DISPLAY=:0 MIDWAY_REEL=~/Downloads/midway-reel/takes node tools/record-play.mjs
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const URL = process.env.MIDWAY_URL || "http://127.0.0.1:5311";
const OUT = process.env.MIDWAY_REEL || `${process.env.HOME}/Downloads/midway-reel/takes`;
const TEST = Number(process.env.MIDWAY_TEST_SECONDS || 0); // self-check: one take of N seconds, then exit
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: false,
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--disable-gpu-sandbox", "--ignore-gpu-blocklist",
    "--ozone-platform=x11", "--window-position=0,0", "--auto-select-tab-capture-source-by-title=midway-open-pacific"],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
import { readdirSync } from "node:fs";
let n = readdirSync(OUT).filter((f) => /^take-\d+/.test(f)).length; // never overwrite an earlier take
page.on("download", async (d) => {
  const path = `${OUT}/take-${String(++n).padStart(2, "0")}.${d.suggestedFilename().split(".").pop()}`;
  await d.saveAs(path);
  console.log("saved", path);
});
await page.goto(URL);
await page.waitForSelector("#loading.hidden", { state: "attached", timeout: 180000 });
await page.waitForSelector("#briefing:not(.hidden)");
await page.evaluate(async () => {
  const urls = performance.getEntriesByType("resource").map((e) => e.name).filter((n) => /\/src\/game\.ts(?:\?|$)/.test(n)).reverse();
  for (const u of urls) { const s = (await import(u)).default.scene; if (s?.battle) { window.midway = s; break; } }
  if (!window.midway) throw new Error("no scene");
  document.querySelector("#start-air").click();
  // F8: 1.25 km up, 1 km behind the Japanese carrier, nose on its deck, dive brakes out.
  addEventListener("keydown", (e) => {
    if (e.code !== "F8" || e.repeat) return;
    e.preventDefault();
    const b = window.midway.battle, p = b.player;
    const t = b.ships.find((x) => x.team === "jp" && x.kind === "carrier" && x.hp > 0) ?? b.ships.find((x) => x.team === "jp" && x.kind === "carrier");
    const back = 1050, height = 1250, h = t.heading + 0.35, sp = 105, pitch = -Math.atan2(height, back);
    Object.assign(p, { mode: "flight", x: t.x - Math.sin(h) * back, y: height, z: t.z + Math.cos(h) * back, heading: h, pitch, roll: 0,
      vx: Math.sin(h) * Math.cos(pitch) * sp, vy: Math.sin(pitch) * sp, vz: -Math.cos(h) * Math.cos(pitch) * sp, speed: sp });
    p.flight?.setAttitude?.(h, pitch, 0);
    p.brakes = true;
    p.bombs = Math.max(p.bombs ?? 0, 1);
  }, true);
  // F7: a Zero 250 m ahead at the player's height and heading, flying away.
  addEventListener("keydown", (e) => {
    if (e.code !== "F7" || e.repeat) return;
    e.preventDefault();
    const b = window.midway.battle, p = b.player, h = p.heading, sp = Math.max(85, p.speed);
    Object.assign(p, { mode: "flight", y: Math.max(500, p.y), pitch: 0, roll: 0, vx: Math.sin(h) * sp, vy: 0, vz: -Math.cos(h) * sp, speed: sp });
    p.flight?.setAttitude?.(h, 0, 0);
    b.aircraft.push({ id: `rec-zero-${Math.round(b.time * 10)}`, team: "jp", kind: "fighter", airframe: "zero", home: "nowhere",
      x: p.x + Math.sin(h) * 250, y: p.y + 10, z: p.z - Math.cos(h) * 250, heading: h, pitch: 0, roll: 0, speed: sp - 8,
      hp: 60, maxHp: 60, ammo: 100, fuel: 100, mode: "flight", age: 0, think: 0, target: null, gunTimer: 0, attackCooldown: 0, wing: false, phase: 0, vx: 0, vy: 0, vz: 0 });
  }, true);
});
await page.evaluate(() => {
  let rec = null;
  const base = document.title;
  const start = async () => {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60, width: 1920, height: 1080 }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include" });
    // Fail closed unless this is the game tab: a screen or window capture would record the desktop.
    if (stream.getVideoTracks()[0].getSettings().displaySurface !== "browser") { stream.getTracks().forEach((t) => t.stop()); throw new Error("not the game tab"); }
    const type = ["video/mp4;codecs=avc1.640028", "video/webm;codecs=vp9"].find((t) => MediaRecorder.isTypeSupported(t));
    const chunks = [];
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 30_000_000 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob(chunks, { type })), download: `take.${type.includes("mp4") ? "mp4" : "webm"}` });
      a.click();
      document.title = base;
    };
    rec.start(250);
    document.title = `● REC ${base}`; // the title bar shows the state; the capture does not
  };
  window.__toggle = () => { if (rec?.state === "recording") { rec.stop(); rec = null; } else start(); };
  addEventListener("keydown", (e) => { if (e.code === "F9" && !e.repeat) { e.preventDefault(); window.__toggle(); } }, true);
});
console.log(`F7 = behind a Zero. F8 = dive on the Japanese carrier. F9 starts and stops a take; takes go to ${OUT}. Close the window to finish.`);
if (TEST) {
  await page.waitForTimeout(3000);
  await page.keyboard.press("F8");
  console.log("after F8", JSON.stringify(await page.evaluate(() => { const p = window.midway.battle.player; return { y: Math.round(p.y), mode: p.mode, status: window.midway.battle.status }; })));
  await page.keyboard.press("F9");
  await page.waitForTimeout(TEST * 1000);
  await page.keyboard.press("F9");
  await page.waitForTimeout(3000);
  await browser.close();
} else {
  await new Promise((r) => browser.on("disconnected", r));
}
