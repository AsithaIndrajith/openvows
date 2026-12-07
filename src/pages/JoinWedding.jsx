import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Spinner } from "../components/ui.jsx";
import { useApp } from "../lib/context.js";
import { joinWedding } from "../lib/api.js";
import { friendlyError } from "../App.jsx";

export default function JoinWedding() {
  const { wid, code } = useParams();
  const { backend, user, toast } = useApp();
  const nav = useNavigate();
  const [error, setError] = useState(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    joinWedding(backend, wid, code, user)
      .then((result) => {
        toast(result === "already" ? "You're already part of this wedding." : "You've joined the planning team!", "success");
        nav(`/app/${wid}`, { replace: true });
      })
      .catch((err) => setError(friendlyError(err)));
  }, [backend, wid, code, user, nav, toast]);

  return (
    <div className="signin-page">
      <div className="signin-card">
        <div className="brand brand-lg"><span className="brand-mark">◎◎</span> OpenVows</div>
        {error ? (
          <>
            <h1>Couldn't join</h1>
            <p className="muted">{error}</p>
            <Link className="btn btn-primary" to="/app">Go to my weddings</Link>
          </>
        ) : (
          <>
            <h1>Joining…</h1>
            <Spinner />
          </>
        )}
      </div>
    </div>
  );
}
