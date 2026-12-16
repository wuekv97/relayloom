import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const wallet = env.VITE_WALLET_READONLY === "true";
  const planner = env.VITE_PLANNER_ONLY === "true";
  if (wallet && planner) throw Error("The wallet console and standalone planner are separate builds.");
  const standalone = wallet || planner;
  return {
    plugins: [
      react(),
      standalone && {
        name: "static-public-assets",
        apply: "build",
        generateBundle() {
          for (const fileName of ["mark.svg", "THIRD_PARTY.txt"]) {
            this.emitFile({ type: "asset", fileName, source: readFileSync("public/" + fileName) });
          }
        },
      },
    ],
    build: {
      copyPublicDir: !standalone,
      rolldownOptions: {
        input: { console: "index.html", about: "about.html" },
        output: {
          codeSplitting: {
            groups: [{ name: "react", test: /node_modules\/(react|react-dom|scheduler)\// }],
          },
        },
      },
    },
    server: { host: "127.0.0.1", port: 5174, strictPort: true },
  };
});
