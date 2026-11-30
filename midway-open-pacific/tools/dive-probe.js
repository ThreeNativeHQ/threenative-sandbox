async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const t0 = performance.now();
  while (!document.querySelector("#loading.hidden") && performance.now() - t0 < 150000) await sleep(500);
  if (!window.midway) {
    const urls = performance.getEntriesByType("resource").map(e => e.name).filter(n => /\/src\/game\.ts(?:\?|$)/.test(n));
    for (const url of urls.reverse()) { const s = (await import(url)).default.scene; if (s) { window.midway = s; break; } }
  }
  const late = [];
  if (!window.__hooked) { window.__hooked = true; for (const lvl of ["debug", "info", "log", "warn", "error"]) { const o = console[lvl].bind(console); console[lvl] = (...a) => { const s = String(a[0] ?? ""); if (s.startsWith("TN_PROGRAM_LATE")) (window.__late ??= []).push([Math.round(performance.now()), s.slice(16, 60)]); if (/^TN_(FRAME_BUDGET|DEBUG_REPORT|HOT_CALL|SCENE_WARNING|FRAME_SPANS)/.test(s)) (window.__tn ??= []).push([Math.round(performance.now()), s]); o(...a); }; } }
  window.__late = []; window.__tn = [];
  document.querySelector("#start-air").click();
  while (window.midway.battle.status !== "playing" && performance.now() - t0 < 170000) await sleep(200);
  await sleep(5000);
  const sample = (ms, each) => new Promise(res => { const d = []; let last = performance.now(); const end = last + ms;
    const tick = (now) => { d.push([now, now - last]); last = now; each?.(); if (now < end) requestAnimationFrame(tick); else res(d); }; requestAnimationFrame(tick); });
  const stats = (rows) => { const d = rows.map(r => r[1]), s = [...d].sort((a, b) => a - b), q = (p) => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1);
    return { n: d.length, fps: +(1000 * d.length / d.reduce((a, b) => a + b, 0)).toFixed(1), p50: q(.5), p95: q(.95), p99: q(.99), max: q(1), over20: d.filter(x => x > 20).length, over34: d.filter(x => x > 34).length }; };
  const cruise = stats(await sample(4000));
  const lateBeforeDive = window.__late.length;
  const b = window.midway.battle, p = b.player;
  const t = b.ships.find(x => x.team === "jp" && x.kind === "carrier" && x.hp > 0);
  const back = 900, height = 1050, h = t.heading + 0.35, sp = 105, pitch = -Math.atan2(height, back);
  await window.__prof?.(true);
  const diveStart = performance.now();
  if (window.__acc) for (const k in window.__acc) delete window.__acc[k];
  const aircraftAtDive = b.aircraft?.length, effectsAtDive = b.effects?.length;
  Object.assign(p, { x: t.x - Math.sin(h) * back, y: height, z: t.z + Math.cos(h) * back, heading: h, pitch, roll: 0, vx: Math.sin(h) * Math.cos(pitch) * sp, vy: Math.sin(pitch) * sp, vz: -Math.cos(h) * Math.cos(pitch) * sp, speed: sp });
  p.flight?.setAttitude?.(h, pitch, 0); p.brakes = true;
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code === "Space" ? " " : code, bubbles: true }));
  let firing = false, bombed = false, pulled = false; const log = [];
  const at = () => Math.round(performance.now() - diveStart);
  const dive = await sample(9000, () => {
    if (p.mode !== "flight") return;
    const flat = Math.hypot(t.x - p.x, t.z - p.z), dist = Math.hypot(flat, p.y);
    if (!pulled) {
      const want = Math.atan2(t.x - p.x, -(t.z - p.z)), err = Math.atan2(Math.sin(want - p.heading), Math.cos(want - p.heading));
      const pw = -Math.atan2(p.y - 12, flat);
      p.flight?.setAttitude?.(p.heading + Math.max(-.006, Math.min(.006, err)), p.pitch + Math.max(-.006, Math.min(.006, pw - p.pitch)), 0);
    }
    if (!firing && dist < 1100 && !pulled) { firing = true; key("keydown", "Space"); log.push(["guns", at()]); }
    if (!bombed && p.y < 420) { bombed = true; window.midway.action("KeyB"); log.push(["bomb", at()]); }
    if (!pulled && p.y < 260) { pulled = true; key("keyup", "Space"); key("keydown", "ArrowDown"); log.push(["pull", at()]); }
  });
  key("keyup", "ArrowDown"); key("keyup", "Space");
  const diveFrames = dive.length, acc = window.__acc ? Object.entries(window.__acc).map(([k, [ms, c]]) => [k, +(ms / diveFrames).toFixed(3), +(c / diveFrames).toFixed(1)]).sort((a, b) => b[1] - a[1]).slice(0, 14) : null;
  const counts = { aircraftAtDive, effectsAtDive, aircraftEnd: b.aircraft?.length, effectsEnd: b.effects?.length, projectiles: b.projectiles?.length };
  const after = stats(await sample(4000));
  await window.__prof?.(false);
  const hitches = dive.filter(r => r[1] > 20).map(r => [Math.round(r[0] - diveStart), +r[1].toFixed(1)]);
  window.__diveStart = diveStart;
  const budgets = (window.__tn ?? []).filter(([, m]) => m.startsWith("TN_FRAME_BUDGET")).map(([ts, m]) => { try { const j = JSON.parse(m.slice(m.indexOf("{"))); const f = (o) => o && [+o.p50?.toFixed(1), +o.p95?.toFixed(1), +o.max?.toFixed(1)]; return { at: Math.round(ts - diveStart), work: f(j.frame), gpu: f(j.gpu), jsBefore: f(j.stages?.jsBefore), wasmScene: f(j.stages?.wasmScene), update: f(j.phases?.update) }; } catch { return null; } }).filter(Boolean);
  return { budgets, acc, counts, vp: innerWidth + "x" + innerHeight, cruise, dive: stats(dive), after, log, hitches, lateBeforeDive, lateInDive: window.__late.slice(lateBeforeDive).map(([ts, k]) => [Math.round(ts - diveStart), k]) };
}
