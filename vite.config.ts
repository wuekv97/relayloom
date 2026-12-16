import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [react()],
  build: {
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
});
