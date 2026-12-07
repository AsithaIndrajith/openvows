import { useState } from "react";
import { useNavigate } from "react-router-dom";
import TopNav from "../components/TopNav.jsx";
import { Button, Field } from "../components/ui.jsx";
import { useApp } from "../lib/context.js";
import { createWedding } from "../lib/api.js";

const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD", "NZD", "SGD", "ZAR", "JPY", "BRL", "MXN", "AED", "CHF"];

export default function CreateWedding() {
  const { backend, user, run } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ nameA: "", nameB: "", date: "", location: "", budget: "", currency: "USD" });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!f.nameA.trim() || !f.nameB.trim()) return;
    setBusy(true);
    const wid = await run(() => createWedding(backend, user, { ...f, nameA: f.nameA.trim(), nameB: f.nameB.trim() }));
    setBusy(false);
    if (wid) nav(`/app/${wid}`);
  };

  return (
    <div className="page-plain">
      <TopNav />
      <main className="container narrow">
        <form className="card create-card" onSubmit={submit}>
          <h1>Let's set up your wedding</h1>
          <p className="muted">You can change all of this later.</p>
          <div className="grid-2">
            <Field label="Your first name"><input required value={f.nameA} onChange={set("nameA")} autoFocus /></Field>
            <Field label="Your partner's first name"><input required value={f.nameB} onChange={set("nameB")} /></Field>
          </div>
          <div className="grid-2">
            <Field label="Wedding date" hint="Leave blank if you haven't decided."><input type="date" value={f.date} onChange={set("date")} /></Field>
            <Field label="City / location"><input value={f.location} onChange={set("location")} placeholder="e.g. Lisbon, Portugal" /></Field>
          </div>
          <div className="grid-2">
            <Field label="Total budget (optional)"><input type="number" min="0" value={f.budget} onChange={set("budget")} /></Field>
            <Field label="Currency">
              <select value={f.currency} onChange={set("currency")}>
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <Button type="submit" disabled={busy} className="btn-block">{busy ? "Creating…" : "Create our wedding"}</Button>
        </form>
      </main>
    </div>
  );
}
