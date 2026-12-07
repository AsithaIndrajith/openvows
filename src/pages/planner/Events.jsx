import { useState } from "react";
import { Button, Empty, Field, Icon, IconButton, Modal, PageHead } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { newId } from "../../lib/backend.js";
import { syncInvite } from "../../lib/api.js";
import { EVENT_TYPES } from "../../lib/defaults.js";
import { formatDate, formatTime } from "../../lib/util.js";

/** Events live on the public site doc (they're shown on the Schedule page). */
export default function Events() {
  const { backend, run } = useApp();
  const { wid, wedding, events, editable } = usePlanner();
  const [editing, setEditing] = useState(null);

  const save = (list) =>
    run(() => backend.updateDoc(`sites/${wid}`, {
      events: [...list].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`)),
      updatedAt: Date.now(),
    }));

  const upsert = async (ev) => {
    const exists = events.some((e) => e.id === ev.id);
    await save(exists ? events.map((e) => (e.id === ev.id ? ev : e)) : [...events, ev]);
    // A new event is offered to everyone already on the list; trim per household on the guest list.
    if (!exists) {
      const parties = await backend.listColl(`weddings/${wid}/parties`);
      for (const p of ev.visibility === "invited" ? [] : parties) {
        await backend.updateDoc(`weddings/${wid}/parties/${p.id}`, { eventIds: [...new Set([...(p.eventIds || []), ev.id])] });
        await syncInvite(backend, wid, p.id);
      }
    }
    setEditing(null);
  };

  const remove = async (ev) => {
    if (!window.confirm(`Delete “${ev.name}”?`)) return;
    await save(events.filter((e) => e.id !== ev.id));
  };

  const blank = () => ({
    id: newId(10), name: events.length ? "Reception" : "Ceremony", type: events.length ? "Reception" : "Ceremony",
    date: wedding.date || "", start: "16:00", end: "", venue: "", address: "", dressCode: "", notes: "", visibility: "all",
  });

  return (
    <div className="page">
      <PageHead title="Events & schedule" sub="Shown on your website's Schedule page and used for per-event RSVPs.">
        {editable && <Button icon="plus" onClick={() => setEditing(blank())}>Add event</Button>}
      </PageHead>
      {!events.length ? (
        <Empty icon="calendar" title="No events yet" action={editable && <Button icon="plus" onClick={() => setEditing(blank())}>Add your ceremony</Button>}>
          Add the ceremony, reception, rehearsal dinner, brunch — anything guests should know about.
        </Empty>
      ) : (
        <div className="event-list">
          {events.map((e) => (
            <article key={e.id} className="card event-card">
              <div className="event-date">
                <span>{formatDate(e.date, { month: "short" })}</span>
                <strong>{formatDate(e.date, { day: "numeric" })}</strong>
              </div>
              <div className="event-body">
                <h3>{e.name} {e.visibility === "invited" && <span className="muted small">(invite only)</span>}</h3>
                <p className="muted"><Icon name="clock" size={14} /> {formatDate(e.date)}{e.start && ` · ${formatTime(e.start)}`}{e.end && ` – ${formatTime(e.end)}`}</p>
                {(e.venue || e.address) && <p className="muted"><Icon name="pin" size={14} /> {[e.venue, e.address].filter(Boolean).join(", ")}</p>}
                {e.dressCode && <p className="small">Dress code: {e.dressCode}</p>}
              </div>
              {editable && (
                <div className="row-actions">
                  <IconButton icon="edit" label={`Edit ${e.name}`} onClick={() => setEditing(e)} />
                  <IconButton icon="trash" label={`Delete ${e.name}`} onClick={() => remove(e)} />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {editing && <EventModal event={editing} onSave={upsert} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EventModal({ event, onSave, onClose }) {
  const [e, setE] = useState(event);
  const set = (k) => (ev) => setE({ ...e, [k]: ev.target.value });
  return (
    <Modal title={event.name ? `Event: ${event.name}` : "New event"} onClose={onClose} footer={<Button onClick={() => e.name.trim() && onSave(e)}>Save event</Button>}>
      <div className="grid-2">
        <Field label="Event name"><input value={e.name} onChange={set("name")} /></Field>
        <Field label="Type">
          <select value={e.type} onChange={set("type")}>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </Field>
        <Field label="Date"><input type="date" value={e.date} onChange={set("date")} /></Field>
        <div className="grid-2">
          <Field label="Starts"><input type="time" value={e.start} onChange={set("start")} /></Field>
          <Field label="Ends"><input type="time" value={e.end} onChange={set("end")} /></Field>
        </div>
        <Field label="Venue"><input value={e.venue} onChange={set("venue")} /></Field>
        <Field label="Address"><input value={e.address} onChange={set("address")} /></Field>
        <Field label="Dress code"><input value={e.dressCode} onChange={set("dressCode")} placeholder="e.g. Black tie optional" /></Field>
        <Field label="Who sees it?">
          <select value={e.visibility} onChange={set("visibility")}>
            <option value="all">Everyone (shown on the website)</option>
            <option value="invited">Only invited households</option>
          </select>
        </Field>
      </div>
      <Field label="Notes for guests"><textarea rows={3} value={e.notes} onChange={set("notes")} /></Field>
    </Modal>
  );
}
