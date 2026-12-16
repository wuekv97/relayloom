import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const standalone = loadEnv(mode, process.cwd()).VITE_PLANNER_ONLY === "true";
  return {
    plugins: [
      react(),
      standalone && {
        name: "planner-public-assets",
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
