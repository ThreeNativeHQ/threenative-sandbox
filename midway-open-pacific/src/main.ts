import { onLaunchFailure } from "@threenative/core";
import { acceptHotUpdate } from "@threenative/core/hot";
import game from "./game.js";
import { createDomShell } from "./ui/dom.js";
import { setShell } from "./ui/port.js";

import.meta.hot?.accept();
acceptHotUpdate(game, import.meta.hot);
// The DOM in index.html is this game's UI, and only the web entry knows about it. The native
// entry (src/game.ts) keeps the null shell and runs the same simulation with no UI.
const shell = createDomShell();
setShell(shell);
// The scene reports its own launch, but a browser that cannot start a renderer fails before any
// scene exists. Without this the loading screen waits forever and the reason stays in the console.
const offStartFailure = onLaunchFailure((failure) => {
  if (failure.kind !== "start-failed") return;
  shell.loading({ failure: failure.message, label: "The game could not start.", progress: 0 });
});
import.meta.hot?.dispose(offStartFailure);
void game.start();
