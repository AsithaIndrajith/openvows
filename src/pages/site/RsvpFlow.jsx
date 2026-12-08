import { useEffect, useState } from "react";
import { Button, Field, Spinner } from "../../components/ui.jsx";
import { useApp } from "../../lib/context.js";
import { findInvitation, getInvite, submitOpenRsvp, submitRsvp } from "../../lib/api.js";
import { formatDate, formatTime } from "../../lib/util.js";

/**
 * Guest RSVP: find your invitation by name (or arrive with ?invite=token),
 * answer per person per event, then a confirmation. Guests can come back and
 * change their answers with the same name or link.
 */
export default function RsvpFlow({ site, wid, preview, search }) {
  const { backend } = useApp();
  const token = new URLSearchParams(search).get("invite");
  const [step, setStep] = useState(token ? "loading" : "find");
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState("");

  const open = async (tok) => {
    setStep("loading");
    const inv = await getInvite(backend, wid, tok).catch(() => null);
    if (!inv) {
      setError("We couldn't find that invitation. Try searching by name.");
      setStep("find");
      return;
    }
    setInvite(inv);
    setStep("form");
  };

  useEffect(() => {
    if (token) open(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const rsvp = site.rsvp || {};
  return (
    <div className="site-rsvp">
      {step !== "done" && <p className="site-lead">{site.content?.rsvp?.intro}</p>}
      {rsvp.deadline && step !== "done" && <p className="site-deadline">Kindly reply by {formatDate(rsvp.deadline)}</p>}
      {step === "loading" && <Spinner />}
      {step === "find" && <FindInvite wid={wid} site={site} error={error} onFound={open} onOpen={() => setStep("open")} />}
      {step === "form" && invite && <RsvpForm site={site} wid={wid} invite={invite} preview={preview} onDone={(inv) => { setInvite(inv); setStep("done"); }} onBack={() => setStep("find")} />}
      {step === "open" && <OpenRsvpForm site={site} wid={wid} preview={preview} onDone={() => setStep("openDone")} onBack={() => setStep("find")} />}
      {step === "openDone" && <div className="site-card center"><h2>Thank you!</h2><p>Your reply has been sent to the couple.</p></div>}
      {step === "done" && invite && <Confirmation site={site} invite={invite} onEdit={() => setStep("form")} />}
    </div>
  );
}

function FindInvite({ wid, site, error, onFound, onOpen }) {
  const { backend } = useApp();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [busy, setBusy] = useState(false);
  const [miss, setMiss] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!first.trim()) return;
    setBusy(true);
    setMiss(false);
    const tok = await findInvitation(backend, wid, first, last).catch(() => null);
    setBusy(false);
    if (tok) onFound(tok);
    else setMiss(true);
  };

  return (
    <form className="site-card site-find" onSubmit={submit}>
      <h2>Find your invitation</h2>
      {error && <p className="error">{error}</p>}
      <div className="grid-2">
        <Field label="First name"><input value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" /></Field>
        <Field label="Last name"><input value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" /></Field>
      </div>
      <button type="submit" className="site-btn" disabled={busy}>{busy ? "Looking…" : "Find my invitation"}</button>
      {miss && (
        <div className="site-miss">
          <p>We couldn't find that name. Try it exactly as it appears on your invitation.</p>
          {site.rsvp?.allowOpenRsvp && <button type="button" className="site-link" onClick={onOpen}>Not on the list? Send your RSVP anyway</button>}
        </div>
      )}
    </form>
  );
}

function RsvpForm({ site, wid, invite, preview, onDone, onBack }) {
  const { backend, run } = useApp();
  const rsvp = site.rsvp || {};
  const allEvents = site.events || [];
  const events = invite.eventIds?.length ? allEvents.filter((e) => invite.eventIds.includes(e.id)) : allEvents.filter((e) => e.visibility !== "invited");
  const [responses, setResponses] = useState(() => invite.responses || {});
  const [plusOn, setPlusOn] = useState(!!invite.plusOne?.name);
  const [plusOne, setPlusOne] = useState(invite.plusOne || { name: "", events: {}, meal: "" });
  const [answers, setAnswers] = useState(invite.answers || {});
  const [note, setNote] = useState(invite.note || "");
  const [contact, setContact] = useState(invite.contact || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const setEv = (gid, eid, v) => setResponses((r) => ({ ...r, [gid]: { ...r[gid], events: { ...r[gid]?.events, [eid]: v } } }));
  const setField = (gid, k, v) => setResponses((r) => ({ ...r, [gid]: { ...r[gid], [k]: v } }));
  const anyYes = (gid) => Object.values(responses[gid]?.events || {}).includes("yes");

  const submit = async (e) => {
    e.preventDefault();
    const missing = invite.members.some((m) => events.some((ev) => !responses[m.guestId]?.events?.[ev.id]));
    if (missing) return setErr("Please answer for everyone, for each event.");
    if (preview) return setErr("This is a preview, so RSVPs are disabled here.");
    setBusy(true);
    const payload = {
      responses,
      plusOne: invite.plusOneAllowed && plusOn && plusOne.name.trim() ? { ...plusOne, name: plusOne.name.trim() } : null,
      answers,
      note,
      contact,
    };
    const ok = await run(async () => {
      await submitRsvp(backend, wid, invite.id, payload);
      return true;
    });
    setBusy(false);
    if (ok) onDone({ ...invite, ...payload });
  };

  return (
    <form className="site-card site-rsvp-form" onSubmit={submit}>
      <h2>{invite.partyName}</h2>
      {events.map((ev) => (
        <section key={ev.id} className="rsvp-event">
          <h3>{ev.name}</h3>
          <p className="site-muted">{formatDate(ev.date)}{ev.start && ` · ${formatTime(ev.start)}`}{ev.venue && ` · ${ev.venue}`}</p>
          {invite.members.map((m) => (
            <div key={m.guestId} className="rsvp-person" role="radiogroup" aria-label={`${m.firstName} ${m.lastName}, ${ev.name}`}>
              <span>{m.firstName} {m.lastName}</span>
              <span className="rsvp-choice">
                <label className={responses[m.guestId]?.events?.[ev.id] === "yes" ? "is-on" : ""}>
                  <input type="radio" name={`${m.guestId}-${ev.id}`} checked={responses[m.guestId]?.events?.[ev.id] === "yes"} onChange={() => setEv(m.guestId, ev.id, "yes")} /> Joyfully accepts
                </label>
                <label className={responses[m.guestId]?.events?.[ev.id] === "no" ? "is-on" : ""}>
                  <input type="radio" name={`${m.guestId}-${ev.id}`} checked={responses[m.guestId]?.events?.[ev.id] === "no"} onChange={() => setEv(m.guestId, ev.id, "no")} /> Regretfully declines
                </label>
              </span>
            </div>
          ))}
          {invite.plusOneAllowed && plusOn && plusOne.name && (
            <div className="rsvp-person">
              <span>{plusOne.name} (guest)</span>
              <span className="rsvp-choice">
                {["yes", "no"].map((v) => (
                  <label key={v} className={plusOne.events?.[ev.id] === v ? "is-on" : ""}>
                    <input type="radio" name={`plus-${ev.id}`} checked={plusOne.events?.[ev.id] === v} onChange={() => setPlusOne({ ...plusOne, events: { ...plusOne.events, [ev.id]: v } })} /> {v === "yes" ? "Accepts" : "Declines"}
                  </label>
                ))}
              </span>
            </div>
          )}
        </section>
      ))}

      {invite.plusOneAllowed && (
        <section className="rsvp-event">
          <label className="check"><input type="checkbox" checked={plusOn} onChange={(e) => setPlusOn(e.target.checked)} /> I'm bringing a guest</label>
          {plusOn && <Field label="Guest's full name"><input value={plusOne.name} onChange={(e) => setPlusOne({ ...plusOne, name: e.target.value })} /></Field>}
        </section>
      )}

      {(rsvp.askMeal || rsvp.askDietary) && (
        <section className="rsvp-event">
          <h3>Food</h3>
          {invite.members.filter((m) => anyYes(m.guestId)).map((m) => (
            <div key={m.guestId} className="grid-2">
              {rsvp.askMeal && (
                <Field label={`Meal for ${m.firstName}`}>
                  <select value={responses[m.guestId]?.meal || ""} onChange={(e) => setField(m.guestId, "meal", e.target.value)}>
                    <option value="">Choose…</option>
                    {(rsvp.mealOptions || []).map((o) => <option key={o}>{o}</option>)}
                  </select>
                </Field>
              )}
              {rsvp.askDietary && (
                <Field label={`Dietary needs for ${m.firstName}`}><input value={responses[m.guestId]?.dietary || ""} onChange={(e) => setField(m.guestId, "dietary", e.target.value)} placeholder="Allergies, vegan…" /></Field>
              )}
            </div>
          ))}
          {rsvp.askMeal && plusOn && plusOne.name && Object.values(plusOne.events || {}).includes("yes") && (
            <Field label={`Meal for ${plusOne.name}`}>
              <select value={plusOne.meal || ""} onChange={(e) => setPlusOne({ ...plusOne, meal: e.target.value })}>
                <option value="">Choose…</option>
                {(rsvp.mealOptions || []).map((o) => <option key={o}>{o}</option>)}
              </select>
            </Field>
          )}
          {!invite.members.some((m) => anyYes(m.guestId)) && <p className="site-muted">Choose meals once you've accepted.</p>}
        </section>
      )}

      {(rsvp.questions || []).map((q) => (
        <Field key={q.id} label={q.label}>
          {q.type === "yesno" ? (
            <select value={answers[q.id] || ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}>
              <option value="">Choose…</option><option>Yes</option><option>No</option>
            </select>
          ) : (
            <input value={answers[q.id] || ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
          )}
        </Field>
      ))}
      {rsvp.askSong && <Field label="Song request"><input value={answers.song || ""} onChange={(e) => setAnswers({ ...answers, song: e.target.value })} placeholder="What will get you dancing?" /></Field>}
      <Field label="Email (for updates)"><input type="email" value={contact} onChange={(e) => setContact(e.target.value)} /></Field>
      <Field label="A note for the couple"><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {err && <p className="error" role="alert">{err}</p>}
      <div className="rsvp-actions">
        <button type="button" className="site-link" onClick={onBack}>Not you?</button>
        <button type="submit" className="site-btn" disabled={busy}>{busy ? "Sending…" : "Send RSVP"}</button>
      </div>
    </form>
  );
}

function Confirmation({ site, invite, onEdit }) {
  const events = site.events || [];
  const attending = invite.members.filter((m) => Object.values(invite.responses?.[m.guestId]?.events || {}).includes("yes"));
  return (
    <div className="site-card center site-confirm">
      <h2>{attending.length ? "We can't wait to see you!" : "We'll miss you!"}</h2>
      <ul className="plain-list">
        {invite.members.map((m) => (
          <li key={m.guestId}>
            <strong>{m.firstName}</strong>:{" "}
            {Object.entries(invite.responses?.[m.guestId]?.events || {})
              .map(([eid, v]) => `${events.find((e) => e.id === eid)?.name || "Event"}: ${v === "yes" ? "attending" : "not attending"}`)
              .join(", ")}
          </li>
        ))}
        {invite.plusOne?.name && <li><strong>{invite.plusOne.name}</strong> (guest)</li>}
      </ul>
      <button type="button" className="site-link" onClick={onEdit}>Change my reply</button>
    </div>
  );
}

function OpenRsvpForm({ site, wid, preview, onDone, onBack }) {
  const { backend, run } = useApp();
  const rsvp = site.rsvp || {};
  const [f, setF] = useState({ name: "", email: "", attending: true, guests: 1, meal: "", dietary: "", note: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!f.name.trim() || preview) return;
    const ok = await run(async () => {
      await submitOpenRsvp(backend, wid, { ...f, name: f.name.trim(), guests: Math.max(1, Number(f.guests) || 1), attending: !!f.attending });
      return true;
    });
    if (ok) onDone();
  };

  return (
    <form className="site-card" onSubmit={submit}>
      <h2>Send your RSVP</h2>
      <div className="grid-2">
        <Field label="Your full name"><input required value={f.name} onChange={set("name")} /></Field>
        <Field label="Email"><input type="email" value={f.email} onChange={set("email")} /></Field>
      </div>
      <div className="rsvp-choice">
        <label className={f.attending ? "is-on" : ""}><input type="radio" name="open-att" checked={f.attending} onChange={() => setF({ ...f, attending: true })} /> Joyfully accepts</label>
        <label className={!f.attending ? "is-on" : ""}><input type="radio" name="open-att" checked={!f.attending} onChange={() => setF({ ...f, attending: false })} /> Regretfully declines</label>
      </div>
      {f.attending && (
        <div className="grid-2">
          <Field label="How many people (including you)?"><input type="number" min="1" max="10" value={f.guests} onChange={set("guests")} /></Field>
          {rsvp.askMeal && (
            <Field label="Meal">
              <select value={f.meal} onChange={set("meal")}>
                <option value="">Choose…</option>
                {(rsvp.mealOptions || []).map((o) => <option key={o}>{o}</option>)}
              </select>
            </Field>
          )}
        </div>
      )}
      <Field label="A note for the couple"><textarea rows={3} value={f.note} onChange={set("note")} /></Field>
      <div className="rsvp-actions">
        <button type="button" className="site-link" onClick={onBack}>Back</button>
        <button type="submit" className="site-btn" disabled={preview}>Send</button>
      </div>
    </form>
  );
}
