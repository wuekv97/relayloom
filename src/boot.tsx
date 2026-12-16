import "@fontsource-variable/geist";
import "@fontsource/ibm-plex-mono/latin-400.css";
import { createRoot } from "react-dom/client";

const root = createRoot(document.getElementById("root")!);
if (import.meta.env.VITE_PLANNER_ONLY === "true") {
  document.title = "Payment planner · Relayloom";
  void import("./Planner").then(({ Planner }) => root.render(<Planner />));
} else {
  document.title = "Overview · Relayloom";
  void import("./main").then(({ mountConsole }) => mountConsole(root));
}
