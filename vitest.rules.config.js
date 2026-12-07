import { defineConfig } from "vitest/config";

// Firestore security-rule tests. They need the emulator (and so Java):
//   npm run test:rules
export default defineConfig({
  test: { environment: "node", include: ["test/rules/**/*.test.js"], testTimeout: 20000 },
});
