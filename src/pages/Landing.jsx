import { Link } from "react-router-dom";
import TopNav from "../components/TopNav.jsx";
import { Icon } from "../components/ui.jsx";

const FEATURES = [
  ["globe", "Beautiful wedding website", "Eight themes, your own colours and fonts, a custom web address and optional password."],
  ["checkSquare", "RSVPs that track themselves", "Per-event replies, meal choices, custom questions, plus-ones and personal invite links."],
  ["users", "Guest list & households", "Group guests into parties, tag them, import from a spreadsheet and export anytime."],
  ["grid", "Drag-and-drop seating chart", "Lay out round, square and banquet tables, seat guests by dragging, auto-seat households."],
  ["gift", "Registry & cash funds", "Link gifts from any store, add honeymoon funds, and let guests mark what they bought."],
  ["image", "Shared photo album", "Your photos plus guest uploads, with approval before anything goes live."],
  ["card", "Save-the-dates & invitations", "Design printable cards and download them as images."],
  ["team", "Plan together", "Invite your partner, family or planner with a link. Owners, editors and viewers."],
  ["wallet", "Budget, checklist & vendors", "A month-by-month checklist, budget tracker and vendor contacts in one place."],
];

export default function Landing() {
  return (
    <div className="landing">
      <TopNav />
      <section className="hero">
        <p className="eyebrow">Free & open source · every feature, for everyone</p>
        <h1>Plan the whole wedding<br />in one place.</h1>
        <p className="lead">
          A wedding website, guest list, RSVPs, seating chart, registry and planning tools — with no premium tier,
          no ads and no paywall. Host it yourself on Firebase's free plan.
        </p>
        <div className="hero-actions">
          <Link className="btn btn-primary btn-lg" to="/app/new">Start planning — it's free</Link>
          <a className="btn btn-ghost btn-lg" href="https://github.com/AsithaIndrajith/openvows" target="_blank" rel="noreferrer">
            View the source
          </a>
        </div>
        <div className="hero-card" aria-hidden="true">
          <div className="hero-card-inner">
            <span className="script">Ava &amp; Sam</span>
            <span className="hero-date">June 12, 2027 · Lisbon</span>
            <span className="hero-rsvp">RSVP</span>
          </div>
        </div>
      </section>
      <section className="features">
        {FEATURES.map(([icon, title, text]) => (
          <article key={title} className="feature">
            <div className="feature-icon"><Icon name={icon} size={22} /></div>
            <h3>{title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </section>
      <footer className="landing-foot">
        <p>OpenVows is MIT-licensed. Your data lives in your own Firebase project.</p>
      </footer>
    </div>
  );
}
