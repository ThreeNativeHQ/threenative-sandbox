/**
 * You fly, this records. Opens Midway on the real display and records ONLY the game tab at 60 fps.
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
    "--ozone-platform=x11", "--auto-select-tab-capture-source-by-title=midway-open-pacific"],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
let n = 0;
page.on("download", async (d) => {
  const path = `${OUT}/take-${String(++n).padStart(2, "0")}.${d.suggestedFilename().split(".").pop()}`;
  await d.saveAs(path);
  console.log("saved", path);
});
await page.goto(URL);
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
console.log(`F9 starts and stops a take; takes go to ${OUT}. Close the window to finish.`);
if (TEST) {
  await page.waitForTimeout(3000);
  await page.keyboard.press("F9");
  await page.waitForTimeout(TEST * 1000);
  await page.keyboard.press("F9");
  await page.waitForTimeout(3000);
  await browser.close();
} else {
  await new Promise((r) => browser.on("disconnected", r));
}
