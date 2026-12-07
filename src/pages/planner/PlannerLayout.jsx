import { useMemo, useState } from "react";
import { Link, NavLink, Route, Routes, useParams } from "react-router-dom";
import { Avatar, Icon, Spinner } from "../../components/ui.jsx";
import { PlannerCtx, useApp } from "../../lib/context.js";
import { useDoc } from "../../lib/hooks.js";
import { ROLES } from "../../lib/defaults.js";
import NotFound from "../NotFound.jsx";
import Copilot from "../../components/Copilot.jsx";
import { aiConfigured } from "../../lib/config.js";
import Overview from "./Overview.jsx";
import Website from "./Website.jsx";
import Events from "./Events.jsx";
import Guests from "./Guests.jsx";
import Rsvp from "./Rsvp.jsx";
import Seating from "./Seating.jsx";
import Registry from "./Registry.jsx";
import Photos from "./Photos.jsx";
import Cards from "./Cards.jsx";
import Messages from "./Messages.jsx";
import Checklist from "./Checklist.jsx";
import Budget from "./Budget.jsx";
import Vendors from "./Vendors.jsx";
import Team from "./Team.jsx";
import Settings from "./Settings.jsx";

const NAV = [
  ["Plan", [
    ["", "Overview", "home", Overview],
    ["checklist", "Checklist", "checkSquare", Checklist],
    ["budget", "Budget", "wallet", Budget],
    ["vendors", "Vendors", "briefcase", Vendors],
  ]],
  ["Guests", [
    ["guests", "Guest list", "users", Guests],
    ["rsvp", "RSVPs", "check", Rsvp],
    ["seating", "Seating chart", "grid", Seating],
    ["messages", "Messages", "send", Messages],
  ]],
  ["Website", [
    ["website", "Design & pages", "globe", Website],
    ["events", "Events & schedule", "calendar", Events],
    ["registry", "Registry", "gift", Registry],
    ["photos", "Photos", "image", Photos],
    ["cards", "Invitations", "card", Cards],
  ]],
  ["Wedding", [
    ["team", "Collaborators", "team", Team],
    ["settings", "Settings", "gear", Settings],
  ]],
];

export default function PlannerLayout() {
  const { wid } = useParams();
  const { user, signOut, mode } = useApp();
  const [wedding, loadingW] = useDoc(`weddings/${wid}`);
  const [site, loadingS] = useDoc(`sites/${wid}`);
  const [menuOpen, setMenuOpen] = useState(false);

  const ctx = useMemo(() => {
    if (!wedding || !site) return null;
    const role = wedding.roles?.[user.uid] || "viewer";
    return {
      wid,
      wedding,
      site,
      role,
      editable: role === "owner" || role === "editor",
      isOwner: role === "owner",
      currency: wedding.currency || "USD",
      events: site.events || [],
    };
  }, [wid, wedding, site, user.uid]);

  if (loadingW || loadingS) return <Spinner />;
  if (!wedding || !site) return <NotFound message="This wedding doesn't exist, or you're not one of its planners." />;

  return (
    <PlannerCtx.Provider value={ctx}>
      <div className={`planner ${menuOpen ? "menu-open" : ""}`}>
        <aside className="sidebar">
          <div className="sidebar-head">
            <Link to="/app" className="brand"><span className="brand-mark">◎◎</span> OpenVows</Link>
            <button className="icon-btn sidebar-toggle" aria-label="Menu" onClick={() => setMenuOpen((o) => !o)}>
              <Icon name={menuOpen ? "x" : "menu"} />
            </button>
          </div>
          <div className="sidebar-couple">
            <span className="script">{wedding.coupleNames?.a} &amp; {wedding.coupleNames?.b}</span>
            <a className="sidebar-sitelink" href={`/w/${wedding.slug}`} target="_blank" rel="noreferrer">
              <Icon name="external" size={14} /> View website {site.published ? "" : "(draft)"}
            </a>
          </div>
          <nav className="sidebar-nav" onClick={() => setMenuOpen(false)}>
            {NAV.map(([group, items]) => (
              <div key={group} className="nav-group">
                <div className="nav-group-label">{group}</div>
                {items.map(([path, label, icon]) => (
                  <NavLink key={path} end={path === ""} to={`/app/${wid}${path ? `/${path}` : ""}`} className="nav-item">
                    <Icon name={icon} /> {label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="sidebar-foot">
            <Avatar name={user.displayName} photo={user.photoURL} size={28} />
            <div className="sidebar-user">
              <span>{user.displayName || user.email}</span>
              <small>{ROLES[ctx.role]}</small>
            </div>
            {mode !== "local" && (
              <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={signOut}>
                <Icon name="logout" />
              </button>
            )}
          </div>
        </aside>
        <main className="planner-main">
          {!ctx.editable && (
            <div className="banner">You have view-only access to this wedding. Ask an owner to make you an editor.</div>
          )}
          {mode === "local" && (
            <div className="banner banner-soft">
              Local mode: everything is saved in this browser only. Add Firebase settings to sync and invite collaborators.
            </div>
          )}
          <Routes>
            {NAV.flatMap(([, items]) => items).map(([path, , , Comp]) => (
              <Route key={path} index={path === ""} path={path || undefined} element={<Comp />} />
            ))}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        {aiConfigured && <Copilot key={wid} />}
      </div>
    </PlannerCtx.Provider>
  );
}
