/**
 * The DEV pill (Game | Dashboard switcher) check. Boots this game's real Vite config and asserts
 * that the dev page carries the pill script, which `createAssetLibraryPlugin()` injects. A config
 * that hand-lists plugins without it loses the pill without a word; this fails instead.
 * Run: node scripts/check-dev-pill.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const server = await createServer({
  root,
  logLevel: "silent",
  server: { middlewareMode: true, watch: null },
});
try {
  const html = await server.transformIndexHtml("/", readFileSync(resolve(root, "index.html"), "utf8"));
  assert.ok(html.includes("tn-dev-shell"), "vite.config.ts lost createAssetLibraryPlugin(): pnpm dev shows no DEV pill");
  console.log("dev pill: ok");
} finally {
  await server.close();
}
