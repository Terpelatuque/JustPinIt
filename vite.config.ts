import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  build: {
    target: ["es2022", "chrome105", "safari15"],
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        note: resolve(__dirname, "note.html"),
      },
    },
  },
});
