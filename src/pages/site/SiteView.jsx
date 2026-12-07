import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Button, Spinner } from "../../components/ui.jsx";
import { useApp } from "../../lib/context.js";
import { useDoc } from "../../lib/hooks.js";
import { siteBySlug } from "../../lib/api.js";
import { passwordHash } from "../../lib/util.js";
import NotFound from "../NotFound.jsx";
import SiteRenderer from "./SiteRenderer.jsx";

/** Public route: /w/:slug/:page? — resolves the slug, then renders the site. */
export default function SiteView() {
  const { slug, "*": rest } = useParams();
  const { backend } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const [wid, setWid] = useState(undefined);

  useEffect(() => {
    let alive = true;
    setWid(undefined);
    siteBySlug(backend, slug)
      .then((id) => alive && setWid(id))
      .catch(() => alive && setWid(null));
    return () => {
      alive = false;
    };
  }, [backend, slug]);

  const [site, loading] = useDoc(wid ? `sites/${wid}` : null);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    if (site?.coupleNames) document.title = `${site.coupleNames.a} & ${site.coupleNames.b}`;
  }, [site?.coupleNames]);

  if (wid === undefined || (wid && loading)) return <Spinner />;
  if (!wid || !site) {
    return <NotFound message="This wedding website doesn't exist or hasn't been published yet." />;
  }

  const page = (rest || "").split("/")[0] || "home";
  const enabled = (site.pages || []).filter((p) => p.enabled).map((p) => p.key);
  const current = enabled.includes(page) ? page : "home";

  const storedOk = typeof sessionStorage !== "undefined" && sessionStorage.getItem(`ov:pw:${wid}`) === site.passwordHash;
  if (site.passwordHash && !unlocked && !storedOk) {
    return <PasswordGate site={site} wid={wid} onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <SiteRenderer
      site={site}
      wid={wid}
      page={current}
      search={loc.search}
      setPage={(key) => {
        nav(key === "home" ? `/w/${slug}` : `/w/${slug}/${key}`);
        window.scrollTo?.(0, 0);
      }}
    />
  );
}

function PasswordGate({ site, wid, onUnlock }) {
  const [pw, setPw] = useState("");
  const [wrong, setWrong] = useState(false);
  const submit = (e) => {
    e.preventDefault();
    const h = passwordHash(wid, pw);
    if (h === site.passwordHash) {
      sessionStorage.setItem(`ov:pw:${wid}`, h);
      onUnlock();
    } else setWrong(true);
  };
  return (
    <div className="signin-page">
      <form className="signin-card" onSubmit={submit}>
        <span className="script big-script">{site.coupleNames?.a} &amp; {site.coupleNames?.b}</span>
        <p className="muted">This website is password protected. You'll find the password on your invitation.</p>
        <input type="password" aria-label="Site password" value={pw} onChange={(e) => { setPw(e.target.value); setWrong(false); }} autoFocus />
        {wrong && <p className="error">That's not the right password.</p>}
        <Button type="submit" className="btn-block">Enter</Button>
      </form>
    </div>
  );
}
