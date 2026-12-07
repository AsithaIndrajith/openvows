import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { createBackend } from "./lib/backend.js";
import { AppCtx, useApp } from "./lib/context.js";
import { Button, Spinner } from "./components/ui.jsx";
import Landing from "./pages/Landing.jsx";
import WeddingList from "./pages/WeddingList.jsx";
import CreateWedding from "./pages/CreateWedding.jsx";
import JoinWedding from "./pages/JoinWedding.jsx";
import PlannerLayout from "./pages/planner/PlannerLayout.jsx";
import SiteView from "./pages/site/SiteView.jsx";
import NotFound from "./pages/NotFound.jsx";

export default function App({ backend: injected }) {
  const [backend, setBackend] = useState(injected || null);
  const [reason, setReason] = useState(null);
  const [user, setUser] = useState(undefined);
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);

  useEffect(() => {
    if (injected) return;
    let alive = true;
    createBackend().then(({ backend, reason }) => {
      if (!alive) return;
      setBackend(backend);
      setReason(reason);
    });
    return () => {
      alive = false;
    };
  }, [injected]);

  useEffect(() => backend?.onUserChange((u) => setUser(u || null)), [backend]);

  const toast = useCallback((message, tone = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3200);
  }, []);

  /** Run an async action, reporting failure as a toast instead of throwing. */
  const run = useCallback(
    async (fn, success) => {
      try {
        const out = await fn();
        if (success) toast(success, "success");
        return out;
      } catch (err) {
        console.error(err);
        toast(friendlyError(err), "error");
        return undefined;
      }
    },
    [toast]
  );

  const signIn = useCallback(() => run(() => backend.signInWithGoogle()), [backend, run]);
  const signOut = useCallback(() => run(() => backend.signOutUser()), [backend, run]);

  const ctx = useMemo(
    () => ({ backend, user, reason, toast, run, signIn, signOut, mode: backend?.mode }),
    [backend, user, reason, toast, run, signIn, signOut]
  );

  if (!backend || user === undefined) return <Spinner />;

  return (
    <AppCtx.Provider value={ctx}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app" element={<RequireUser><WeddingList /></RequireUser>} />
        <Route path="/app/new" element={<RequireUser><CreateWedding /></RequireUser>} />
        <Route path="/app/:wid/*" element={<RequireUser><PlannerLayout /></RequireUser>} />
        <Route path="/join/:wid/:code" element={<RequireUser why="join"><JoinWedding /></RequireUser>} />
        <Route path="/w/:slug/*" element={<SiteView />} />
        <Route path="/404" element={<NotFound />} />
        <Route path="*" element={<Navigate to="/404" replace />} />
      </Routes>
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`} role={t.tone === "error" ? "alert" : "status"}>
            {t.message}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  );
}

function RequireUser({ children, why }) {
  const { user, signIn, mode, reason } = useApp();
  const loc = useLocation();
  if (user) return children;
  return (
    <div className="signin-page">
      <div className="signin-card">
        <div className="brand brand-lg">
          <span className="brand-mark">◎◎</span> OpenVows
        </div>
        <h1>{why === "join" ? "Sign in to join the planning" : "Sign in to plan your wedding"}</h1>
        <p className="muted">
          {why === "join"
            ? "You've been invited to help plan a wedding. Sign in with Google and you'll be added straight away."
            : "Your wedding is saved to your Google account, so you can plan from any device and invite your partner or family to help."}
        </p>
        <Button icon="globe" onClick={signIn} className="btn-block">
          {mode === "local" ? "Continue in this browser" : "Continue with Google"}
        </Button>
        {mode === "local" && (
          <p className="hint">
            {reason === "firebase-error" ? "Firebase failed to start, so" : "Firebase isn't configured, so"} everything is
            saved in this browser only.
          </p>
        )}
        <small className="hint">Signing in to see {loc.pathname}</small>
      </div>
    </div>
  );
}

export function friendlyError(err) {
  const code = err?.code || "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return "Sign-in was cancelled.";
  if (code === "auth/unauthorized-domain") return "This domain isn't authorised for sign-in. Add it in Firebase → Authentication → Settings.";
  if (code === "permission-denied" || code === "firestore/permission-denied") return "You don't have permission to do that.";
  if (code === "unavailable") return "You're offline. Changes will sync when you reconnect.";
  return err?.message || "Something went wrong.";
}
