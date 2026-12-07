// config.js: Firebase project settings for OpenVows.
//
// Still to switch on in the Firebase console (console.firebase.google.com):
//   Authentication → Sign-in method → enable **Google** (the only provider,
//     planners and collaborators sign in; wedding guests never need an account)
//   Authentication → Settings → Authorized domains → add wherever you host it
//   Firestore Database → Create database → Rules → paste `firestore.rules`
//
// Put the VITE_FIREBASE_* values in a local .env file. If they are missing,
// empty, or left as placeholders, OpenVows falls back to local-only mode:
// everything still works, but weddings stay in this browser and collaborators are off.

const env = import.meta.env ?? {};

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY ?? "",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: env.VITE_FIREBASE_PROJECT_ID ?? "",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? "",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: env.VITE_FIREBASE_APP_ID ?? "",
};

export const isConfigured = Object.values(firebaseConfig).every(
  (v) => typeof v === "string" && v.trim() && !v.startsWith("VITE_") && !v.startsWith("PASTE_")
);

// ── AI copilot ────────────────────────────────────────────────────────────────
// Set by whoever deploys OpenVows, like the Firebase settings above. Any
// OpenAI-compatible chat API with tool calling works; the defaults are DeepSeek.
// Leave VITE_AI_API_KEY empty to hide the copilot.
//
// Note: with no server (Firebase's free plan), this key is built into the
// JavaScript every visitor downloads. Use a key with a small balance or limit.

export const aiConfig = {
  apiKey: (env.VITE_AI_API_KEY ?? "").trim(),
  baseUrl: (env.VITE_AI_BASE_URL || "https://api.deepseek.com").replace(/\/+$/, ""),
  model: env.VITE_AI_MODEL || "deepseek-flash",
  // reasoning_effort sent with each request ("none" | "low" | "high"); empty to omit.
  effort: env.VITE_AI_REASONING_EFFORT ?? "low",
  // Messages each planner can send per day from one browser (0 = no limit).
  dailyLimit: Number(env.VITE_AI_DAILY_LIMIT ?? 150) || 0,
};

export const aiConfigured = !!aiConfig.apiKey && !aiConfig.apiKey.startsWith("VITE_");
