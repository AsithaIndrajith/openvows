import { Button, CommitInput, IconButton, PageHead, Progress, Stat } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { money } from "../../lib/util.js";
import { usePlannerData } from "./data.js";

export default function Budget() {
  const { backend, run } = useApp();
  const { wid, wedding, editable, currency } = usePlanner();
  const [lines] = usePlannerData("budget", { orderBy: "order" });
  const total = Number(wedding.budgetTotal) || 0;
  const est = lines.reduce((s, l) => s + (Number(l.estimated) || 0), 0);
  const actual = lines.reduce((s, l) => s + (Number(l.actual) || 0), 0);
  const paid = lines.reduce((s, l) => s + (Number(l.paid) || 0), 0);
  const patch = (id, p) => run(() => backend.updateDoc(`weddings/${wid}/budget/${id}`, p));
  const num = (v) => Math.max(0, Number(String(v).replace(/[^0-9.]/g, "")) || 0);

  return (
    <div className="page">
      <PageHead title="Budget" sub="Plan by category, then track what you actually spend and pay.">
        {editable && <Button icon="plus" onClick={() => run(() => backend.addDoc(`weddings/${wid}/budget`, { category: "Other", item: "New item", estimated: 0, actual: 0, paid: 0, order: lines.length, createdAt: Date.now() }))}>Add line</Button>}
      </PageHead>
      <div className="stats">
        <div className="stat">
          <div className="stat-value">
            {editable ? <CommitInput aria-label="Total budget" className="stat-input" value={String(total)} onCommit={(v) => run(() => backend.updateDoc(`weddings/${wid}`, { budgetTotal: num(v) }))} /> : money(total, currency)}
          </div>
          <div className="stat-label">Total budget ({currency})</div>
        </div>
        <Stat label="Estimated" value={money(est, currency)} tone={est > total && total ? "danger" : undefined} />
        <Stat label="Actual cost" value={money(actual, currency)} />
        <Stat label="Paid so far" value={money(paid, currency)} sub={`${money(Math.max(0, actual - paid), currency)} still due`} />
      </div>
      <Progress value={actual} max={total || actual || 1} />
      <p className="muted small">{total ? `${money(Math.max(0, total - actual), currency)} left of your budget` : "Set a total budget to track what's left."}</p>
      <table className="table card budget-table">
        <thead><tr><th>Item</th><th className="hide-sm">Category</th><th>Estimated</th><th>Actual</th><th>Paid</th><th /></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}>
              <td><CommitInput aria-label="Item" disabled={!editable} value={l.item} onCommit={(v) => patch(l.id, { item: v })} /></td>
              <td className="hide-sm"><CommitInput aria-label="Category" disabled={!editable} value={l.category} onCommit={(v) => patch(l.id, { category: v })} /></td>
              {["estimated", "actual", "paid"].map((k) => (
                <td key={k}><CommitInput aria-label={`${k} for ${l.item}`} inputMode="decimal" disabled={!editable} value={String(l[k] || 0)} onCommit={(v) => patch(l.id, { [k]: num(v) })} /></td>
              ))}
              <td>{editable && <IconButton icon="trash" label={`Delete ${l.item}`} onClick={() => run(() => backend.deleteDoc(`weddings/${wid}/budget/${l.id}`))} />}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><th>Total</th><th className="hide-sm" /><th>{money(est, currency)}</th><th>{money(actual, currency)}</th><th>{money(paid, currency)}</th><th /></tr></tfoot>
      </table>
      {lines.some((l) => l.actual > 0) && (
        <div className="card mt">
          <h3>Where it's going</h3>
          {lines.filter((l) => l.actual > 0).sort((a, b) => b.actual - a.actual).map((l) => (
            <div key={l.id} className="bar-row">
              <span>{l.item}</span>
              <Progress value={l.actual} max={actual} />
              <span className="small">{money(l.actual, currency)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
