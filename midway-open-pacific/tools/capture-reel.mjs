/**
 * Gameplay reel: short clips filmed frame-stepped on a fake page clock, so the video is a smooth
 * 60 fps whatever the host draws in real time. Keys drive the aircraft where a person would
 * (throttle, stick, guns, bomb, views); the dives and the gunner's aim are scripted for framing.
 *
 *   MIDWAY_URL=... MIDWAY_REEL=~/Downloads/x tools/capture-lock.sh node tools/capture-reel.mjs
 * Then: tools/reel-encode.sh ~/Downloads/x
 */
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const URL = process.env.MIDWAY_URL || "http://127.0.0.1:5311";
const OUT = process.env.MIDWAY_REEL || "screenshots/reel";
// 60 fps, one frame per fixed sim step: at 30 every frame skipped a step and the reel read as laggy.
const FPS = Number(process.env.MIDWAY_REEL_FPS || 60);
const ONLY = process.env.MIDWAY_CLIPS?.split(",");
const browser = await chromium.launch({ headless: false, args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--disable-gpu-sandbox", "--ignore-gpu-blocklist", "--ozone-platform=x11"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const clips = [];
const broken = [];
try {
  await page.goto(URL);
  await page.waitForSelector("#loading.hidden", { state: "attached", timeout: 180000 });
  await page.waitForSelector("#briefing:not(.hidden)");
  await page.evaluate(async () => {
    const urls = performance.getEntriesByType("resource").map((e) => e.name).filter((n) => /\/src\/game\.ts(?:\?|$)/.test(n)).reverse();
    for (const u of urls) { const s = (await import(u)).default.scene; if (s?.battle) { window.midway = s; return; } }
    throw new Error("no scene");
  });
  await page.waitForTimeout(4000);
  await page.clock.install();

  const held = new Set();
  const hold = async (key, on) => {
    if (on && !held.has(key)) { held.add(key); await page.keyboard.down(key); }
    if (!on && held.has(key)) { held.delete(key); await page.keyboard.up(key); }
  };
  const release = async () => { for (const k of [...held]) await hold(k, false); };
  const run = (ms) => page.clock.runFor(ms);
  // A key must stay down across game frames, or the fake clock lets down and up land between two.
  // One-shot orders go through the scene's own key handler once: a key tap under the fake clock is
  // read on several frames, so C cycled every camera and landed back on the chase view.
  const tap = async (code) => { await page.evaluate((c) => window.midway.action(c), code); await run(100); };
  /** Film `seconds` of play; `each(frame)` runs before every frame (steering, triggers). */
  const film = async (name, caption, seconds, each) => {
    if (ONLY && !ONLY.includes(name)) { for (let f = 0; f < seconds * FPS; f++) { await each?.(f); await run(1000 / FPS); } return; }
    const dir = `${OUT}/${String(clips.length + 1).padStart(2, "0")}-${name}`;
    await mkdir(dir, { recursive: true });
    for (let f = 0; f < seconds * FPS; f++) {
      // `each` returns "stop" to end the take early (the aircraft was lost): keep what was filmed.
      if ((await each?.(f)) === "stop") { console.log(`clip ${name} stopped at frame ${f}`); break; }
      await run(1000 / FPS);
      await page.screenshot({ path: `${dir}/${String(f).padStart(4, "0")}.jpg`, type: "jpeg", quality: 92 });
    }
    clips.push({ dir, caption });
    console.log("filmed", name);
    if (ONLY && clips.length === ONLY.length) throw Object.assign(new Error("done"), { done: true });
  };
  /** Keep the aircraft alive for the reel: flak still hits and shows, it just never ends the take. */
  const replaceIfLost = async () => {
    for (let i = 0; i < 3 && (await page.evaluate(() => window.midway.battle.player.mode)) !== "flight"; i++) { await tap("Enter"); await run(2500); }
    await page.evaluate(() => { const p = window.midway.battle.player; if (p.mode !== "flight") Object.assign(p, { mode: "flight", gear: false }); });
  };
  const invulnerable = () => page.evaluate(() => {
    const p = window.midway.battle.player;
    if (p.maxHp) p.hp = p.maxHp;
    // Hit points alone leave the parts broken: a dead engine stalled the next take.
    for (const part of Object.values(p.damage ?? {})) if (part && typeof part === "object" && "integrity" in part) part.integrity = 1;
    p.engineCut = false;
  });

  // ---- 1. Deck launch ------------------------------------------------------------------------
  await page.click("#start-deck");
  await page.evaluate(() => document.activeElement?.blur?.());
  // The cockpit must be whole on the first C press after the reveal: interior fitted and drawn.
  for (let i = 0; i < 50 && !(await page.evaluate(() => window.midway.battle.status === "playing")); i++) await run(100);
  await tap("KeyC");
  await run(200);
  const cockpit = await page.evaluate(() => { const m = window.midway.world.playerMesh; return { mode: window.midway.world.cameraMode, interior: m.userData.cockpitInterior?.visible === true }; });
  await page.screenshot({ path: `${OUT}/first-cockpit-press.jpg`, type: "jpeg", quality: 90 });
  console.log(`first cockpit press: ${JSON.stringify(cockpit)}`);
  for (let i = 0; i < 3; i++) await tap("KeyC");
  await hold("KeyW", true);
  await run(7000);
  let pulled = false;
  // Camera inside an aircraft (own or parked) is a broken frame: count them.
  await film("launch", "Deck launch from USS Enterprise", 9, async (f) => {
    const hitBy = await page.evaluate(() => {
      // Inside the world-space bounds of any drawn mesh of the player's or a parked aircraft.
      const w = window.midway.world, c = w.camera.position, V = c.constructor, corner = new V();
      const roots = [[w.playerMesh, "own aircraft"], ...[...w.meshes.values()].flatMap((m) => (m.userData.parked ?? []).map((a) => [a, "parked aircraft"]))];
      for (const [root, label] of roots) {
        let hit = false;
        root?.traverseVisible?.((o) => {
          if (hit || !o.isMesh || !o.geometry) return;
          o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
          const b = o.geometry.boundingBox;
          let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
          for (let i = 0; i < 8; i++) {
            corner.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld);
            lo = [Math.min(lo[0], corner.x), Math.min(lo[1], corner.y), Math.min(lo[2], corner.z)];
            hi = [Math.max(hi[0], corner.x), Math.max(hi[1], corner.y), Math.max(hi[2], corner.z)];
          }
          hit = c.x > lo[0] && c.x < hi[0] && c.y > lo[1] && c.y < hi[1] && c.z > lo[2] && c.z < hi[2];
        });
        if (hit) return label;
      }
      return null;
    });
    if (hitBy) broken.push(`${f}:${hitBy}`);
    const p = await page.evaluate(() => { const p = window.midway.battle.player; return { mode: p.mode, speed: p.speed, y: p.y }; });
    if (!pulled && p.speed > 38) { pulled = true; await hold("ArrowDown", true); }
    if (pulled && f % 1 === 0 && p.y > 30) await hold("ArrowDown", false);
  });
  await release();
  console.log(`launch camera inside an aircraft on ${broken.length} frames ${broken.slice(0, 8).join(" ")}`);

  // ---- 2 and 3. The dive on a Japanese carrier, chase view then cockpit -----------------------
  const rollIn = (back, height) => page.evaluate(([back, height]) => {
    const b = window.midway.battle, p = b.player;
    const t = b.ships.find((x) => x.team === "jp" && x.kind === "carrier" && x.hp > 0);
    const h = t.heading + 0.35, x = t.x - Math.sin(h) * back, z = t.z + Math.cos(h) * back;
    const pitch = -Math.atan2(height, back), sp = 105;
    Object.assign(p, { x, y: height, z, heading: h, pitch, roll: 0, vx: Math.sin(h) * Math.cos(pitch) * sp, vy: Math.sin(pitch) * sp, vz: -Math.cos(h) * Math.cos(pitch) * sp, speed: sp });
    p.flight?.setAttitude?.(h, pitch, 0);
    p.brakes = true;
    window.__diveTarget = t.id;
    return t.name;
  }, [back, height]);
  /** Fly the dive line at the ship's led position; guns inside 1100 m, bomb at 420 m, pull out at 260 m. */
  const dive = () => {
    let bombed = false, pulling = false;
    return async () => {
      await invulnerable();
      const st = await page.evaluate(([pulling, turn]) => {
        const b = window.midway.battle, p = b.player, t = b.ships.find((x) => x.id === window.__diveTarget);
        // Lead by what is in flight: rounds at ~850 m/s while the guns fire, the bomb's fall from
        // the release height after. Leading by the aircraft's own arrival time (~10 s) put the
        // aim point ~150 m ahead of the carrier, so the guns raked open water.
        const range = Math.hypot(t.x - p.x, t.z - p.z, p.y);
        const tti = p.y > 600 ? range / (850 + p.speed) : p.y / Math.max(60, p.speed);
        const lx = t.x + Math.sin(t.heading) * t.speed * tti, lz = t.z - Math.cos(t.heading) * t.speed * tti;
        const dx = lx - p.x, dz = lz - p.z, flat = Math.hypot(dx, dz);
        const want = Math.atan2(dx, -dz), err = Math.atan2(Math.sin(want - p.heading), Math.cos(want - p.heading));
        if (!pulling) {
          // Small corrections only: a yanked attitude loads the airframe past 7.5 g and it fails.
          const heading = p.heading + Math.max(-turn, Math.min(turn, err));
          const pitchWant = -Math.atan2(p.y - 16, flat);
          const pitch = p.pitch + Math.max(-turn, Math.min(turn, pitchWant - p.pitch));
          p.flight?.setAttitude?.(heading, pitch, 0);
        }
        return { y: p.y, dist: Math.hypot(flat, p.y), onTarget: Math.abs(err) < 0.05, lost: p.mode !== "flight", brakes: p.brakes };
      }, [pulling, 0.18 / FPS]);
      if (st.lost) return "stop";
      if (!pulling) await hold("Space", st.dist < 1000 && st.onTarget);
      if (!bombed && st.y < 420) { bombed = true; await tap("KeyB"); }
      if (!pulling && st.y < 260) { pulling = true; await hold("Space", false); await hold("ArrowDown", true); if (st.brakes) await tap("KeyF"); }
    };
  };
  await replaceIfLost();
  const target = await rollIn(900, 1050);
  await run(300);
  await film("dive", `Dive-bombing ${target}: guns, then the bomb`, 11, dive());
  await release();
  await run(1500);

  await replaceIfLost();
  await invulnerable();
  await rollIn(800, 950);
  await tap("KeyC");
  await run(400);
  await film("cockpit", "Same dive from the cockpit", 9, dive());
  await release();
  await tap("KeyC");
  await run(1500);

  // ---- 4. Rear gunner against a Zero astern ---------------------------------------------------
  await replaceIfLost();
  await page.evaluate(() => {
    const b = window.midway.battle, p = b.player, home = b.ships.find((x) => x.id === p.home);
    const h = home.heading + 1.2, sp = 85;
    Object.assign(p, { x: home.x + 1500, y: 650, z: home.z - 900, heading: h, pitch: 0.02, roll: 0, vx: Math.sin(h) * sp, vy: 0, vz: -Math.cos(h) * sp, speed: sp });
    p.flight?.setAttitude?.(h, 0.02, 0);
    const fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
    const foe = { id: `reel-zero-${Math.round(b.time)}`, team: "jp", kind: "fighter", airframe: "zero", home: "nowhere",
      x: p.x - fx * 260 + rx * 40, y: p.y + 25, z: p.z - fz * 260 + rz * 40, heading: h, pitch: 0, roll: 0, speed: 92,
      hp: 60, maxHp: 60, ammo: 100, fuel: 100, mode: "flight", age: 0, think: 0, target: null, gunTimer: 0, attackCooldown: 0, wing: false, phase: 0, vx: 0, vy: 0, vz: 0 };
    b.aircraft.push(foe);
    window.__foe = foe.id;
  });
  await tap("KeyY");
  await run(600);
  await film("gunner", "Rear gunner: a Zero on our tail", 9, async (f) => {
    await invulnerable();
    const alive = await page.evaluate(() => {
      const s = window.midway, b = s.battle, p = b.player, foe = b.aircraft.find((a) => a.id === window.__foe);
      if (!foe || foe.hp <= 0 || !p.gunner) return false;
      // The gun's local frame off the sim's own aim: -forward at rest, +right at yaw 90°, +up at pitch 90°.
      const save = [p.gunnerYaw, p.gunnerPitch];
      const axis = (y, t) => { p.gunnerYaw = y; p.gunnerPitch = t; return b.gunnerAim(); };
      const back = axis(0, 0), right = axis(Math.PI / 2, 0), up = axis(0, Math.PI / 2);
      [p.gunnerYaw, p.gunnerPitch] = save;
      const d = { x: foe.x - p.x, y: foe.y - p.y, z: foe.z - p.z }, n = Math.hypot(d.x, d.y, d.z);
      const dot = (a) => (a.x * d.x + a.y * d.y + a.z * d.z) / n;
      const yaw = Math.atan2(dot(right), dot(back)), pitch = Math.asin(Math.max(-1, Math.min(1, dot(up))));
      b.aimRear(Math.max(-0.05, Math.min(0.05, yaw - p.gunnerYaw)), Math.max(-0.05, Math.min(0.05, pitch - p.gunnerPitch)));
      return true;
    });
    await hold("Space", alive && f > 8);
  });
  await release();
  await tap("KeyY");
  await run(800);

  // ---- 5. Low pass down the task force ---------------------------------------------------------
  await replaceIfLost();
  await page.evaluate(() => {
    const b = window.midway.battle, p = b.player, home = b.ships.find((x) => x.id === p.home);
    const h = home.heading, back = 700, sp = 95;
    Object.assign(p, { x: home.x - Math.sin(h) * back + Math.cos(h) * 60, y: 55, z: home.z + Math.cos(h) * back + Math.sin(h) * 60, heading: h, pitch: 0.01, roll: 0, vx: Math.sin(h) * sp, vy: 0, vz: -Math.cos(h) * sp, speed: sp });
    p.flight?.setAttitude?.(h, 0.01, 0);
  });
  await run(300);
  await film("flyby", "Low pass along the carrier at dawn", 8, async () => {
    await page.evaluate(() => { const p = window.midway.battle.player; if (p.y < 45) p.flight?.setAttitude?.(p.heading, Math.min(0.08, p.pitch + 0.01), 0); });
  });

  await writeFile(`${OUT}/clips.json`, JSON.stringify({ fps: FPS, clips, errors }, null, 1));
  console.log(JSON.stringify({ clips: clips.length, errors: errors.slice(0, 5) }));
} catch (e) {
  if (!e.done) throw e;
  console.log(`launch camera inside an aircraft on ${broken.length} frames ${broken.slice(0, 8).join(" ")}`);
  await writeFile(`${OUT}/clips.json`, JSON.stringify({ fps: FPS, clips, errors }, null, 1));
} finally {
  await writeFile(`${OUT}/clips.json`, JSON.stringify({ fps: FPS, clips, errors }, null, 1)).catch(() => undefined);
  await browser.close();
}
