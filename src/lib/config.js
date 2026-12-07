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
