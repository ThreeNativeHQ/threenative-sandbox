/**
 * Cook the first-person rear station to one GLB per airframe, at build time.
 *
 * `buildRearStationModel` (src/render/rear-station.ts) stays the source of truth. This runs it with
 * stock three in headless Chromium (its textures are 2D-canvas drawings), exports the result with
 * GLTFExporter to `assets/rear-station.<airframe>.glb`, and writes what glTF cannot carry to
 * `src/render/rear-station.cooked.ts`. The asset bake then compresses the GLB like every other model,
 * and the game loads it off the main thread instead of drawing ~40 canvases and building the
 * geometry on it (1.5 s on an Iris Xe, 3.2 s on an RTX 2080 desktop).
 *
 *   node tools/cook-rear-station.mjs          # cook when stale or missing (runs before dev/build)
 *   node tools/cook-rear-station.mjs --force  # cook unconditionally
 *   node tools/cook-rear-station.mjs --check  # exit 1 when the cooked notes are older than the source
 *
 * The GLBs are derived output (~50 MB each before the bake compresses them), so they stay out of git.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCES = ["src/render/rear-station.ts", "src/render/assets.ts", "src/sim/gun-mount.ts", "tools/cook-rear-station.mjs"];
const GENERATED = join(root, "src/render/rear-station.cooked.ts");

const hash = createHash("sha256");
for (const file of SOURCES) hash.update(await readFile(join(root, file)));
const source = hash.digest("hex").slice(0, 16);

if (process.argv.includes("--check")) {
  const generated = await readFile(GENERATED, "utf8");
  if (!generated.includes(`"source": "${source}"`)) {
    console.error(`rear station cook is stale (source ${source}); run: node tools/cook-rear-station.mjs`);
    process.exit(1);
  }
  console.log(`rear station cook is current (${source})`);
  process.exit(0);
}

// Skip a current cook: the generated notes name this source hash and every GLB is on disk.
if (!process.argv.includes("--force")) {
  const generated = await readFile(GENERATED, "utf8").catch(() => "");
  const files = [...generated.matchAll(/"file": "([^"]+)"/g)].map((m) => join(root, "assets", m[1]));
  if (generated.includes(`"source": "${source}"`) && files.length > 0 && files.every((f) => existsSync(f))) {
    console.log(`rear station cook is current (${source})`);
    process.exit(0);
  }
}

// The page-side cook: build, turn instancing into plain meshes, record non-glTF state, export.
const entry = `
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildRearStationModel } from "./src/render/rear-station.ts";
import { REAR_GUN_MOUNTS } from "./src/sim/gun-mount.ts";

function bakeInstances(model) {
  const instanced = [];
  model.traverse((o) => { if (o.isInstancedMesh) instanced.push(o); });
  for (const im of instanced) {
    const matrix = new T.Matrix4();
    const parts = [];
    for (let i = 0; i < im.count; i += 1) {
      im.getMatrixAt(i, matrix);
      parts.push((im.geometry.index ? im.geometry.toNonIndexed() : im.geometry.clone()).applyMatrix4(matrix));
    }
    const mesh = new T.Mesh(mergeGeometries(parts), im.material);
    mesh.name = im.name;
    mesh.position.copy(im.position);
    mesh.quaternion.copy(im.quaternion);
    mesh.scale.copy(im.scale);
    mesh.castShadow = im.castShadow;
    mesh.receiveShadow = im.receiveShadow;
    mesh.visible = im.visible;
    const parent = im.parent;
    parent.children[parent.children.indexOf(im)] = mesh;
    mesh.parent = parent;
    im.parent = null;
  }
}

function notesOf(model) {
  const notes = {};
  const byMaterial = new Map();
  model.traverseVisible((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) throw new Error("multi-material mesh " + o.name);
    const meshes = byMaterial.get(o.material) ?? [];
    meshes.push(o);
    byMaterial.set(o.material, meshes);
  });
  let index = 0;
  for (const [material, meshes] of byMaterial) {
    material.name = (material.name || "material") + "#" + index++;
    const shadow = meshes.map((m) => [m.castShadow, m.receiveShadow].join());
    if (new Set(shadow).size > 1) throw new Error("mixed shadow flags on " + material.name);
    if (material.bumpMap && material.bumpMap !== material.map) throw new Error("bump map is not the colour map on " + material.name);
    const texture = material.map ?? material.normalMap ?? material.roughnessMap;
    notes[material.name] = {
      envMapIntensity: material.envMapIntensity ?? null,
      bumpScale: material.bumpMap ? material.bumpScale : null,
      polygonOffset: material.polygonOffset,
      polygonOffsetFactor: material.polygonOffsetFactor,
      depthWrite: material.depthWrite,
      transparent: material.transparent,
      opacity: material.opacity,
      alphaTest: material.alphaTest,
      anisotropy: texture?.anisotropy ?? 1,
      castShadow: meshes[0].castShadow,
      receiveShadow: meshes[0].receiveShadow,
    };
    // Restored from the notes at load; left out of the file so the bake never sees EXT_materials_bump.
    material.bumpMap = null;
  }
  return notes;
}

window.cook = async () => {
  const out = {};
  for (const airframe of Object.keys(REAR_GUN_MOUNTS)) {
    const model = buildRearStationModel(airframe);
    bakeInstances(model);
    const materials = notesOf(model);
    const glb = await new GLTFExporter().parseAsync(model, { binary: true, onlyVisible: true });
    const bytes = new Uint8Array(glb);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    out[airframe] = { glb: btoa(binary), materials };
  }
  return out;
};
`;

const bundle = await build({
  stdin: { contents: entry, resolveDir: root, loader: "js" },
  bundle: true,
  format: "iife",
  platform: "browser",
  write: false,
  logLevel: "warning",
  plugins: [
    {
      // rear-station.ts reaches @threenative/core only through assets.ts's unrelated merge helper;
      // the cook runs on stock three, so the engine package is stubbed out.
      name: "stub-engine",
      setup(b) {
        b.onResolve({ filter: /^@threenative\/core$/ }, () => ({ path: "core", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const mergeParts = undefined;", loader: "js" }));
      },
    },
  ],
});

const browser = await chromium.launch({ headless: true });
let cooked;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setContent("<!doctype html><html><body></body></html>");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  cooked = await page.evaluate(() => window.cook());
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  await browser.close();
}

const airframes = {};
for (const [airframe, { glb, materials }] of Object.entries(cooked)) {
  const file = `rear-station.${airframe}.glb`;
  const bytes = Buffer.from(glb, "base64");
  await writeFile(join(root, "assets", file), bytes);
  airframes[airframe] = { file, materials };
  console.log(`${file}: ${(bytes.length / 1e6).toFixed(2)} MB, ${Object.keys(materials).length} materials`);
}

const template = await readFile(GENERATED, "utf8");
const head = template.slice(0, template.indexOf("export const COOKED_REAR_STATIONS"));
await writeFile(
  GENERATED,
  `${head}export const COOKED_REAR_STATIONS: {
  readonly source: string;
  readonly airframes: Readonly<Record<string, { readonly file: string; readonly materials: Readonly<Record<string, CookedMaterial>> }>>;
} = ${JSON.stringify({ source, airframes }, null, 2)};
`,
);
console.log(`wrote ${GENERATED} (source ${source})`);
