#!/usr/bin/env python3
"""Builds and runs the Godot stress lab and turns its frame CSV into a `stress-loop.mjs record` fair run.

    python3 tools/run.py build                                   -> meshes, float mannequin, release binary
    python3 tools/run.py capture <out.png>
    python3 tools/run.py measure --run <n>                       -> rows/tnmatched-uncapped-<n>.json
    python3 tools/run.py mean rows/<a>.json rows/<b>.json --out <file>
    python3 tools/run.py selftest

The quiet-host gate, the shared measure lock, the 120-frame window metrics and the mean are the Unreal arm's
(`../stress-lab-unreal/tools/run.py`), so both rival arms are measured by one definition.
"""
import csv
import hashlib
import importlib.util
import json
import math
import os
import subprocess
import sys
import time

LAB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SANDBOX = os.path.dirname(LAB)
ENGINE = os.path.join(os.path.dirname(SANDBOX), "threenative-engine")
sys.dont_write_bytecode = True  # importing the Unreal arm leaves no __pycache__ in its folder
spec = importlib.util.spec_from_file_location("ue", os.path.join(SANDBOX, "stress-lab-unreal/tools/run.py"))
ue = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ue)

GODOT = os.environ.get("GODOT_BIN", "godot")
BINARY = os.path.join(LAB, "build/stress-lab-godot.x86_64")
ASSETS = os.path.join(LAB, "meshes")
SETUP = "tnmatched"  # the ThreeNative `high` tier in Godot terms (stress.gd setup_look); the only setup so far
COUNTS = {k: v for k, v in ue.COUNTS.items()}


def log(message):
    print(f"run: {message}", flush=True)


def godot_version():
    return subprocess.check_output([GODOT, "--version"], text=True).strip().splitlines()[-1]


def build():
    three = os.path.join(os.path.realpath(os.path.join(ENGINE, "packages/core/node_modules/three")), "build/three.module.js")
    subprocess.check_call(["node", os.path.join(SANDBOX, "stress-lab-unreal/tools/export_meshes.mjs"),
                           os.path.join(ASSETS, "stress-meshes.gltf")], env={**os.environ, "TN_THREE": three})
    subprocess.check_call(["node", os.path.join(LAB, "tools/dequantize.mjs"),
                           os.path.join(SANDBOX, "stress-lab/assets/mannequin.glb"), os.path.join(ASSETS, "mannequin.glb")],
                          env={**os.environ, "NODE_PATH": os.path.join(ENGINE, "node_modules")})
    # Godot imports every file under the project at export: a frame CSV would become a translation table.
    for folder in ("rows", "meshes", "build", "judge"):
        os.makedirs(os.path.join(LAB, folder), exist_ok=True)
        open(os.path.join(LAB, folder, ".gdignore"), "a").close()
    # Release template: a debug export costs several times the frame time (PRD-066).
    out = subprocess.run([GODOT, "--headless", "--path", LAB, "--export-release", "Linux", BINARY],
                         capture_output=True, text=True)
    errors = [line for line in (out.stdout + out.stderr).splitlines() if "ERROR" in line]
    if out.returncode != 0 or errors or not os.path.exists(BINARY):
        raise SystemExit("run: export failed\n" + "\n".join(errors or [out.stderr[-2000:]]))
    log(f"built {BINARY} with {godot_version()}")


def launch(mode, out, log_path, uncapped):
    """Runs the game to its own quit; returns the load samples [(loadavg1, foreign)]."""
    env = {**os.environ, "TN_STRESS_MODE": mode, "TN_STRESS_OUT": out, "TN_STRESS_ASSETS": ASSETS,
           "TN_STRESS_UNCAPPED": "1" if uncapped else "0", "DISPLAY": os.environ.get("DISPLAY", ":0")}
    samples, alpha, own = [], 1 - math.exp(-1 / 60), 0.0
    with open(log_path, "w") as sink:
        child = subprocess.Popen([BINARY, "--resolution", "1280x720"], cwd=LAB, env=env, stdout=sink,
                                 stderr=subprocess.STDOUT)
        log(f"{mode} pid {child.pid}")
        try:
            while child.poll() is None:
                own += alpha * (ue.runnable_threads(child.pid) - own)
                total = ue.load1()
                samples.append((total, round(max(0.0, total - own), 2)))
                time.sleep(1)
                if len(samples) > 600:
                    raise RuntimeError("Godot ran past 10 minutes")
        finally:
            if child.poll() is None:  # only our own child, by its exact pid
                child.terminate()
                child.wait(30)
    if child.returncode != 0:
        raise SystemExit(f"run: Godot exited {child.returncode}; see {log_path}")
    return samples


def binary_sha():
    digest = hashlib.sha256()
    with open(BINARY, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()[:12]


def counts_of(path):
    """Median main and shadow draws and triangles over the profiled frames: Godot counts each pass itself."""
    with open(path, newline="") as f:
        frames = list(csv.DictReader(f))
    pick = lambda key: ue.median([float(row[key]) for row in frames])
    return {"mainDraws": pick("MainDraws"), "shadowDraws": pick("ShadowDraws"),
            "mainTrianglesM": round(pick("MainPrims") / 1e6, 3), "shadowTrianglesM": round(pick("ShadowPrims") / 1e6, 3)}


def fair_run(csv_path, meta, samples, uncapped):
    seconds, windows, metrics = ue.metrics_of(ue.read_csv(csv_path))
    metrics.update(counts_of(csv_path))
    foreign = [s[1] for s in samples]
    commit = f"Godot-{meta['godot']}"
    return {
        "report": {"schema": "stress-lab-report/1", "commit": commit, "preset": "real", "layers": ue.LAYERS,
                   "adapter": meta["adapter"], "viewport": meta["viewport"], "counts": COUNTS, "seconds": seconds,
                   "windows": windows, "metrics": metrics},
        "build": {"kind": "native", "sha256": binary_sha(), "commit": commit},
        "load": foreign,
        "dpr": 1,
        "pass": "uncapped" if uncapped else "vsync",
        "setup": SETUP,
        "loadavg1Peak": max(s[0] for s in samples),
        "void": ue.void_reason(foreign),
    }


def checked_meta(path):
    meta = json.load(open(path))
    built = meta["built"]
    want = {k: v for k, v in COUNTS.items()}
    if built != want:
        raise SystemExit(f"run: Godot built {built}, the stress lab has {want}")
    if meta["viewport"] != "1280x720":
        raise SystemExit(f"run: viewport {meta['viewport']}, want 1280x720")
    return meta


def capture(out):
    ue.locked(lambda: launch("capture", out, os.path.join(LAB, "build/capture.log"), False))
    if not os.path.exists(out):
        raise SystemExit(f"run: no capture at {out}")
    log(f"wrote {out}")


def measure(run):
    os.makedirs(os.path.join(LAB, "rows"), exist_ok=True)
    stem = os.path.join(LAB, "rows", f"{SETUP}-uncapped-{run}")
    samples = ue.locked(lambda: launch("measure", stem + ".csv", os.path.join(LAB, f"build/measure-{run}.log"), True))
    meta = checked_meta(stem + ".meta.json")
    if meta["adapter"] not in ue.gpu()[0]:
        raise SystemExit(f"run: Godot drew on {meta['adapter']}, not {ue.gpu()[0]}")
    result = fair_run(stem + ".csv", meta, samples, True)
    with open(stem + ".json", "w") as f:
        json.dump(result, f, indent=1)
    m = result["report"]["metrics"]
    log(f"{stem}.json fps {m['fps']} presented p95 {m['presentedP95Ms']} cpu p95 {m['frameP95Ms']} gpu p95 "
        f"{m['gpuP95Ms']} draws {m['mainDraws']}+{m['shadowDraws']} tris {m['mainTrianglesM']}+{m['shadowTrianglesM']} M "
        f"void {result['void']}")


def selftest():
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "f.csv")
        with open(path, "w") as f:
            f.write("FrameTime,GameThreadTime,RenderThreadTime,GPUTime,CpuTime,MainDraws,ShadowDraws,MainPrims,ShadowPrims\n")
            for i in range(240):
                f.write(f"{10 + i % 10},2,3,{7 + i % 2},5,{900 + i % 3},400,2500000,1500000\n")
        seconds, windows, m = ue.metrics_of(ue.read_csv(path))
        assert windows == 2 and m["frameP50Ms"] == 5.0 and m["gpuP95Ms"] == 8.0, m  # CpuTime, not max(game, render)
        c = counts_of(path)
        assert c == {"mainDraws": 901.0, "shadowDraws": 400.0, "mainTrianglesM": 2.5, "shadowTrianglesM": 1.5}, c
    print("selftest ok")


def main(argv):
    flag = lambda name, default=None: argv[argv.index(name) + 1] if name in argv else default
    if argv[:1] == ["build"]:
        return build()
    if argv[:1] == ["capture"] and len(argv) > 1:
        return capture(os.path.abspath(argv[1]))
    if argv[:1] == ["measure"] and flag("--run"):
        return measure(flag("--run"))
    if argv[:1] == ["mean"] and flag("--out"):
        return ue.mean(argv[1:argv.index("--out")], flag("--out"), engine=f"Godot {godot_version()}", lab="stress-lab-godot")
    if argv[:1] == ["selftest"]:
        return selftest()
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
