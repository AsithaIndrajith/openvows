import { Link } from "react-router-dom";
import TopNav from "../components/TopNav.jsx";
import { Badge, Empty, Spinner } from "../components/ui.jsx";
import { useApp } from "../lib/context.js";
import { useColl } from "../lib/hooks.js";
import { ROLES } from "../lib/defaults.js";
import { daysUntil, formatDate } from "../lib/util.js";

export default function WeddingList() {
  const { user } = useApp();
  const [weddings, loading] = useColl("weddings", {
    where: [["members", "array-contains", user.uid]],
    orderBy: ["updatedAt", "desc"],
  });
  return (
    <div className="page-plain">
      <TopNav />
      <main className="container">
        <div className="page-head">
          <div>
            <h1>Your weddings</h1>
            <p className="muted">Weddings you own or help plan.</p>
          </div>
          <Link className="btn btn-primary" to="/app/new">+ New wedding</Link>
        </div>
        {loading ? (
          <Spinner />
        ) : !weddings.length ? (
          <Empty icon="rings" title="No weddings yet" action={<Link className="btn btn-primary" to="/app/new">Create your wedding</Link>}>
            Create one, or open an invite link someone sent you to help plan theirs.
          </Empty>
        ) : (
          <div className="wedding-cards">
            {weddings.map((w) => {
              const days = daysUntil(w.date);
              return (
                <Link key={w.id} to={`/app/${w.id}`} className="wedding-card">
                  <span className="script">{w.coupleNames?.a} &amp; {w.coupleNames?.b}</span>
                  <span className="muted">{w.date ? formatDate(w.date) : "Date to be decided"}</span>
                  <span className="wedding-card-meta">
                    <Badge>{ROLES[w.roles?.[user.uid]] || "Member"}</Badge>
                    {days != null && days >= 0 && <Badge tone="accent">{days} days to go</Badge>}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
