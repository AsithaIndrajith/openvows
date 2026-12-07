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
    // No manualChunks for firebase: forcing app/auth/firestore into one chunk
    // breaks the order their components register in, and auth then fails with
    // "Component auth has not been registered yet". The dynamic imports in
    // backend.js already split Firebase out of the main bundle.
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
