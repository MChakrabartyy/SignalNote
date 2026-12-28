import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: "web",
  plugins: [react()],
  // The security policy only allows fonts from files, so none may be written into the stylesheet.
  build: { assetsInlineLimit: 0, outDir: "../dist", emptyOutDir: true },
  test: { root: ".", include: ["test/**/*.test.ts"] },
});
