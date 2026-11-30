// Godot's glTF importer refuses KHR_mesh_quantization, which stress-lab/assets/mannequin.glb uses.
// This writes a float copy of the same mesh, skin and clips:
//   NODE_PATH=<engine repo>/node_modules node tools/dequantize.mjs <in.glb> <out.glb>
import { createRequire } from "node:module";

const require = createRequire(`${process.env.NODE_PATH ?? process.cwd()}/`);
const { NodeIO } = await import(require.resolve("@gltf-transform/core"));
const { ALL_EXTENSIONS } = await import(require.resolve("@gltf-transform/extensions"));
const { dequantize } = await import(require.resolve("@gltf-transform/functions"));
const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("usage: dequantize.mjs <in.glb> <out.glb>");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const document = await io.read(input);
await document.transform(dequantize());
for (const extension of document.getRoot().listExtensionsUsed())
  if (extension.extensionName === "KHR_mesh_quantization") extension.dispose();
await io.write(output, document);
console.log(`wrote ${output}`);
