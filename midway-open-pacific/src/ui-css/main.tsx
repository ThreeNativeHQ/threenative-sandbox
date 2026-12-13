import { createRoot } from "react-dom/client";
import { GameUi } from "./GameUi.js";

// The native CSS compiler lowers this tree into the player executable.
const root = document.getElementById("tn-ui");
if (root === null) throw new Error("Missing #tn-ui element.");
createRoot(root).render(<GameUi />);
