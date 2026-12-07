/// <reference types="vitest" />
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Google sign-in opens a popup that Firebase watches; a stricter COOP header
// cuts the page off from it. Same reasoning as in Tabby.
const authPopupHeaders = { "Cross-Origin-Opener-Policy": "same-origin-allow-popups" };

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks: { firebase: ["firebase/app", "firebase/auth", "firebase/firestore"] },
      },
    },
  },
  server: { headers: authPopupHeaders },
  preview: { headers: authPopupHeaders },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./test/setup.js",
    include: ["test/**/*.test.{js,jsx}"],
    exclude: ["test/rules/**"],
  },
});
