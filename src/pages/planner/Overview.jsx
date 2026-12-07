import { Link } from "react-router-dom";
import { Badge, Icon, PageHead, Progress, Stat } from "../../components/ui.jsx";
import { usePlanner } from "../../lib/context.js";
import { rsvpSummary } from "../../lib/stats.js";
import { daysUntil, formatDate, money } from "../../lib/util.js";
import { useGuestData, usePlannerData } from "./data.js";

export default function Overview() {
  const { wid, wedding, site, events, currency } = usePlanner();
  const { guests, parties, invites } = useGuestData();
  const [tasks] = usePlannerData("tasks", { orderBy: "order" });
  const [budget] = usePlannerData("budget", { orderBy: "order" });
  const [tables] = usePlannerData("tables");

  const sum = rsvpSummary({ guests, parties, invites, events });
  const days = daysUntil(wedding.date);
  const done = tasks.filter((t) => t.done).length;
  const upcoming = tasks.filter((t) => !t.done).sort((a, b) => (a.due || "9").localeCompare(b.due || "9")).slice(0, 5);
  const spent = budget.reduce((s, b) => s + (Number(b.actual) || 0), 0);
  const seated = guests.filter((g) => g.tableId).length;
  const base = `/app/${wid}`;

  return (
    <div className="page">
      <PageHead title={`Hi, ${wedding.coupleNames?.a} & ${wedding.coupleNames?.b}`} sub={wedding.date ? formatDate(wedding.date) : "Set your date in Settings"} />

      <section className="countdown-card">
        {days == null ? (
          <p>Pick a date to start the countdown.</p>
        ) : days > 0 ? (
          <><span className="count-num">{days}</span><span>days to go</span></>
        ) : days === 0 ? (
          <span className="count-num">Today's the day!</span>
        ) : (
          <span>Married {-days} days ago 💍</span>
        )}
        <div className="countdown-site">
          <Badge tone={site.published ? "success" : "warn"}>{site.published ? "Website live" : "Website draft"}</Badge>
          <Link to={`${base}/website`}>Edit website →</Link>
        </div>
      </section>

      <div className="stats">
        <Stat label="Guests" value={sum.total} sub={`${parties.length} households`} />
        <Stat label="Attending" value={sum.attending} tone="success" />
        <Stat label="Awaiting reply" value={sum.pending} tone="warn" />
        <Stat label="Declined" value={sum.declined} />
        <Stat label="Seated" value={`${seated}/${guests.length}`} sub={`${tables.length} tables`} />
      </div>

      <div className="grid-2 gap-lg">
        <section className="card">
          <div className="card-head">
            <h2>Up next</h2>
            <Link to={`${base}/checklist`}>Checklist →</Link>
          </div>
          <Progress value={done} max={tasks.length} />
          <p className="muted small">{done} of {tasks.length} tasks done</p>
          <ul className="plain-list">
            {upcoming.map((t) => (
              <li key={t.id}>
                <Icon name="checkSquare" size={16} /> {t.title}
                {t.due && <span className="muted small"> · {formatDate(t.due, { month: "short", day: "numeric", year: "numeric" })}</span>}
              </li>
            ))}
            {!upcoming.length && <li className="muted">All caught up!</li>}
          </ul>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Budget</h2>
            <Link to={`${base}/budget`}>Budget →</Link>
          </div>
          <div className="budget-mini">
            <div><span className="muted small">Spent</span><strong>{money(spent, currency)}</strong></div>
            <div><span className="muted small">Budget</span><strong>{money(wedding.budgetTotal, currency)}</strong></div>
          </div>
          <Progress value={spent} max={wedding.budgetTotal || spent || 1} />
          <h3 className="mt">Events</h3>
          <ul className="plain-list">
            {events.map((e) => (
              <li key={e.id}>
                <Icon name="calendar" size={16} /> {e.name}
                <span className="muted small"> · {sum.byEvent[e.id]?.yes || 0} attending</span>
              </li>
            ))}
            {!events.length && <li className="muted"><Link to={`${base}/events`}>Add your ceremony & reception</Link></li>}
          </ul>
        </section>
      </div>

      <section className="quick-links">
        {[
          ["guests", "users", "Add guests"],
          ["website", "globe", "Design website"],
          ["seating", "grid", "Seating chart"],
          ["registry", "gift", "Registry"],
          ["team", "team", "Invite a collaborator"],
        ].map(([p, icon, label]) => (
          <Link key={p} to={`${base}/${p}`} className="quick-link">
            <Icon name={icon} size={20} /> {label}
          </Link>
        ))}
      </section>
    </div>
  );
}
