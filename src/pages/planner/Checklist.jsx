import { useState } from "react";
import { Badge, Button, IconButton, PageHead, Progress, Tabs } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { daysUntil, formatDate } from "../../lib/util.js";
import { usePlannerData } from "./data.js";

const label = (m) => (m >= 12 ? "12+ months before" : m === 0 ? "Wedding month & after" : `${m} month${m > 1 ? "s" : ""} before`);

export default function Checklist() {
  const { backend, run } = useApp();
  const { wid, editable } = usePlanner();
  const [tasks] = usePlannerData("tasks", { orderBy: "order" });
  const [filter, setFilter] = useState("open");
  const [title, setTitle] = useState("");
  const [months, setMonths] = useState(6);

  const visible = tasks.filter((t) => (filter === "open" ? !t.done : filter === "done" ? t.done : true));
  const groups = [...new Set(visible.map((t) => t.monthsBefore ?? 0))].sort((a, b) => b - a);
  const done = tasks.filter((t) => t.done).length;

  const add = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    await run(() => backend.addDoc(`weddings/${wid}/tasks`, {
      title: title.trim(), category: "Custom", monthsBefore: Number(months), due: "", done: false, order: tasks.length, createdAt: Date.now(),
    }));
    setTitle("");
  };

  return (
    <div className="page">
      <PageHead title="Checklist" sub={`${done} of ${tasks.length} done`} />
      <Progress value={done} max={tasks.length} />
      {editable && (
        <form className="toolbar mt" onSubmit={add}>
          <input placeholder="Add a task…" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="New task" />
          <select value={months} onChange={(e) => setMonths(e.target.value)} aria-label="When">
            {[12, 10, 8, 6, 4, 3, 2, 1, 0].map((m) => <option key={m} value={m}>{label(m)}</option>)}
          </select>
          <Button type="submit" icon="plus">Add</Button>
        </form>
      )}
      <Tabs value={filter} onChange={setFilter} tabs={[{ value: "open", label: "To do" }, { value: "done", label: "Done" }, { value: "all", label: "All" }]} />
      {groups.map((m) => (
        <section key={m} className="task-group">
          <h3>{label(m)}</h3>
          <ul className="tasks">
            {visible.filter((t) => (t.monthsBefore ?? 0) === m).map((t) => {
              const d = daysUntil(t.due);
              return (
                <li key={t.id} className={t.done ? "is-done" : ""}>
                  <label className="check">
                    <input type="checkbox" checked={!!t.done} disabled={!editable} onChange={(e) => run(() => backend.updateDoc(`weddings/${wid}/tasks/${t.id}`, { done: e.target.checked, doneAt: e.target.checked ? Date.now() : null }))} />
                    <span>{t.title}</span>
                  </label>
                  <span className="task-meta">
                    {t.category && <Badge tone="soft">{t.category}</Badge>}
                    {t.due && <span className={`small ${!t.done && d < 0 ? "overdue" : "muted"}`}>{formatDate(t.due, { month: "short", day: "numeric", year: "numeric" })}</span>}
                    {editable && <IconButton icon="trash" label={`Delete task ${t.title}`} onClick={() => run(() => backend.deleteDoc(`weddings/${wid}/tasks/${t.id}`))} />}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!visible.length && <p className="muted">Nothing here.</p>}
    </div>
  );
}
