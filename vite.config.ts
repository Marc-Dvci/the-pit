import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: "./",
  publicDir: "static/assets",
  build: {
    outDir: mode === "replay" ? "dist-replay" : "static/app",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
  server: { port: 4190, strictPort: true },
  preview: { port: 4190, strictPort: true },
}));
