import { createRoot } from "react-dom/client";
import { GameUi } from "./GameUi.js";

/**
 * The Scriptw build's UI entry: `scripts/` stages `GameUi` through the native CSS host, which has
 * no JS realm to run `src/ui/main.tsx`'s DOM shell. The same markup and the same `src/style.css`,
 * written as the JSX the native CSS lowering reads, so the briefing, the flight HUD and the
 * overlays keep their ids, classes and intents.
 */
const root = document.getElementById("tn-ui");
if (root === null) throw new Error("Missing #tn-ui element.");
createRoot(root).render(<GameUi />);
