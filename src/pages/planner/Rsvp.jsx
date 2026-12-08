import { useState } from "react";
import { Badge, Button, CommitInput, Empty, Field, IconButton, Modal, PageHead, Spinner, Stat, Tabs, Toggle } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { addParty, submitRsvp } from "../../lib/api.js";
import { newId } from "../../lib/backend.js";
import { eventStatus, invitesByParty, rsvpSummary } from "../../lib/stats.js";
import { download, formatDate, fullName, toCSV } from "../../lib/util.js";
import { useGuestData, usePlannerData } from "./data.js";

export default function Rsvp() {
  const { backend, run } = useApp();
  const { wid, site, events, editable } = usePlanner();
  const { guests, parties, invites, loading } = useGuestData();
  const [openRsvps] = usePlannerData("rsvps", { orderBy: ["createdAt", "desc"] });
  const [tab, setTab] = useState("responses");
  const [editing, setEditing] = useState(null);

  if (loading) return <Spinner />;
  const sum = rsvpSummary({ guests, parties, invites, events });
  const inv = invitesByParty(invites);
  const rsvp = site.rsvp || {};
  const saveRsvp = (patch) => run(() => backend.updateDoc(`sites/${wid}`, { rsvp: { ...rsvp, ...patch }, updatedAt: Date.now() }));
  const newOpen = openRsvps.filter((r) => r.status === "new");

  const exportCSV = () => {
    const rows = [["Household", "Guest", ...events.map((e) => e.name), "Meal", "Dietary", "Note", "Responded"]];
    for (const p of parties) {
      const invite = inv[p.id];
      for (const g of guests.filter((x) => x.partyId === p.id)) {
        const r = invite?.responses?.[g.id];
        rows.push([p.name, fullName(g), ...events.map((e) => eventStatus(g, e.id, invite)), r?.meal || "", r?.dietary || "", invite?.note || "",
          invite?.respondedAt ? new Date(invite.respondedAt).toLocaleString() : ""]);
      }
      if (invite?.plusOne?.name) rows.push([p.name, `${invite.plusOne.name} (+1)`, ...events.map((e) => invite.plusOne.events?.[e.id] || ""), invite.plusOne.meal || "", "", "", ""]);
    }
    download("rsvps.csv", toCSV(rows));
  };

  return (
    <div className="page">
      <PageHead title="RSVPs" sub={rsvp.deadline ? `Reply by ${formatDate(rsvp.deadline)}` : "Set a reply-by date below"}>
        <Button variant="ghost" icon="download" onClick={exportCSV}>Export</Button>
      </PageHead>

      <div className="stats">
        <Stat label="Attending" value={sum.attending} tone="success" sub={sum.plusOnes ? `incl. ${sum.plusOnes} plus-ones` : null} />
        <Stat label="Pending" value={sum.pending} tone="warn" />
        <Stat label="Declined" value={sum.declined} />
        <Stat label="Households replied" value={`${invites.filter((i) => i.respondedAt).length}/${parties.length}`} />
      </div>

      {events.length > 0 && (
        <div className="event-stats">
          {events.map((e) => {
            const b = sum.byEvent[e.id] || {};
            return (
              <div key={e.id} className="card event-stat">
                <h3>{e.name}</h3>
                <p><strong>{b.yes || 0}</strong> yes · {b.no || 0} no · {b.pending || 0} pending</p>
                {Object.keys(b.meals || {}).length > 0 && (
                  <p className="muted small">{Object.entries(b.meals).map(([m, n]) => `${n} ${m}`).join(" · ")}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { value: "responses", label: "Responses" },
        { value: "open", label: "Open RSVPs", count: newOpen.length || null },
        { value: "settings", label: "Questions & settings" },
      ]} />

      {tab === "responses" && (
        !parties.length ? <Empty icon="check" title="No guests yet">Add guests first; each household gets its own RSVP link.</Empty> : (
          <table className="table card">
            <thead>
              <tr><th>Household</th>{events.map((e) => <th key={e.id} className="hide-sm">{e.name}</th>)}<th>Replied</th><th /></tr>
            </thead>
            <tbody>
              {parties.map((p) => {
                const invite = inv[p.id];
                const members = guests.filter((g) => g.partyId === p.id);
                return (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                      <div className="muted small">{members.map(fullName).join(", ")}{invite?.plusOne?.name ? `, +${invite.plusOne.name}` : ""}</div>
                      {invite?.note && <div className="small note">“{invite.note}”</div>}
                    </td>
                    {events.map((e) => {
                      const yes = members.filter((g) => eventStatus(g, e.id, invite) === "yes").length;
                      const invited = (p.eventIds || []).includes(e.id);
                      return <td key={e.id} className="hide-sm">{invited ? `${yes}/${members.length}` : <span className="muted">-</span>}</td>;
                    })}
                    <td>{invite?.respondedAt ? <Badge tone="success">{new Date(invite.respondedAt).toLocaleDateString()}</Badge> : <Badge tone="warn">Waiting</Badge>}</td>
                    <td className="row-actions">{editable && invite && <IconButton icon="edit" label={`Edit RSVP for ${p.name}`} onClick={() => setEditing({ party: p, invite, members })} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )
      )}

      {tab === "open" && <OpenRsvps rows={openRsvps} />}

      {tab === "settings" && (
        <div className="card form-card">
          <Field label="Reply-by date"><input type="date" value={rsvp.deadline || ""} disabled={!editable} onChange={(e) => saveRsvp({ deadline: e.target.value })} /></Field>
          <Toggle checked={rsvp.askMeal} disabled={!editable} onChange={(v) => saveRsvp({ askMeal: v })} label="Ask for meal choice" />
          {rsvp.askMeal && (
            <Field label="Meal options" hint="Comma separated">
              <CommitInput disabled={!editable} value={(rsvp.mealOptions || []).join(", ")} onCommit={(v) => saveRsvp({ mealOptions: v.split(",").map((s) => s.trim()).filter(Boolean) })} />
            </Field>
          )}
          <Toggle checked={rsvp.askDietary} disabled={!editable} onChange={(v) => saveRsvp({ askDietary: v })} label="Ask about dietary needs" />
          <Toggle checked={rsvp.askSong} disabled={!editable} onChange={(v) => saveRsvp({ askSong: v })} label="Ask for a song request" />
          <Toggle checked={rsvp.allowOpenRsvp} disabled={!editable} onChange={(v) => saveRsvp({ allowOpenRsvp: v })} label="Let people who can't find their invitation send an RSVP anyway" />
          <h3 className="mt">Custom questions</h3>
          {(rsvp.questions || []).map((qn, i) => (
            <div key={qn.id} className="member-row">
              <CommitInput aria-label={`Question ${i + 1}`} disabled={!editable} value={qn.label} onCommit={(v) => saveRsvp({ questions: rsvp.questions.map((x) => (x.id === qn.id ? { ...x, label: v } : x)) })} />
              <select disabled={!editable} value={qn.type} onChange={(e) => saveRsvp({ questions: rsvp.questions.map((x) => (x.id === qn.id ? { ...x, type: e.target.value } : x)) })}>
                <option value="text">Short answer</option>
                <option value="yesno">Yes / No</option>
              </select>
              {editable && <IconButton icon="trash" label="Remove question" onClick={() => saveRsvp({ questions: rsvp.questions.filter((x) => x.id !== qn.id) })} />}
            </div>
          ))}
          {editable && <Button variant="link" icon="plus" onClick={() => saveRsvp({ questions: [...(rsvp.questions || []), { id: newId(8), label: "Will you need a shuttle from the hotel?", type: "yesno" }] })}>Add question</Button>}
        </div>
      )}

      {editing && <EditResponses {...editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EditResponses({ party, invite, members, onClose }) {
  const { backend, run } = useApp();
  const { wid, events, site } = usePlanner();
  const invited = events.filter((e) => (party.eventIds || []).includes(e.id));
  const [responses, setResponses] = useState(invite.responses || {});
  const setEv = (gid, eid, v) => setResponses({ ...responses, [gid]: { ...responses[gid], events: { ...responses[gid]?.events, [eid]: v } } });
  const setMeal = (gid, meal) => setResponses({ ...responses, [gid]: { ...responses[gid], meal } });

  const save = async () => {
    await run(() => submitRsvp(backend, wid, invite.id, {
      responses, plusOne: invite.plusOne || null, answers: invite.answers || {}, note: invite.note || "", contact: invite.contact || "",
    }), "RSVP updated");
    onClose();
  };

  return (
    <Modal title={`RSVP for ${party.name}`} onClose={onClose} footer={<Button onClick={save}>Save</Button>}>
      {members.map((g) => (
        <div key={g.id} className="rsvp-edit">
          <strong>{fullName(g)}</strong>
          {invited.map((e) => (
            <label key={e.id} className="check">
              {e.name}
              <select value={responses[g.id]?.events?.[e.id] || ""} onChange={(ev) => setEv(g.id, e.id, ev.target.value)}>
                <option value="">No reply</option>
                <option value="yes">Attending</option>
                <option value="no">Not attending</option>
              </select>
            </label>
          ))}
          {site.rsvp?.askMeal && (
            <select aria-label={`Meal for ${fullName(g)}`} value={responses[g.id]?.meal || ""} onChange={(e) => setMeal(g.id, e.target.value)}>
              <option value="">Meal…</option>
              {(site.rsvp.mealOptions || []).map((m) => <option key={m}>{m}</option>)}
            </select>
          )}
        </div>
      ))}
    </Modal>
  );
}

function OpenRsvps({ rows }) {
  const { backend, run } = useApp();
  const { wid, events, editable } = usePlanner();
  if (!rows.length) return <Empty icon="mail" title="No open RSVPs">When someone can't find their invitation, their reply lands here.</Empty>;

  const addToList = async (r) => {
    const [firstName, ...rest] = (r.name || "").split(" ");
    await run(async () => {
      const partyId = await addParty(backend, wid, {
        name: r.name,
        guests: [{ firstName, lastName: rest.join(" "), email: r.email || "" }],
        eventIds: events.map((e) => e.id),
      });
      // Carry their answer over so they don't show as "pending".
      const party = await backend.getDoc(`weddings/${wid}/parties/${partyId}`);
      const [guest] = await backend.listColl(`weddings/${wid}/guests`, { where: [["partyId", "==", partyId]] });
      const answer = r.attending ? "yes" : "no";
      await submitRsvp(backend, wid, party.token, {
        responses: {
          [guest.id]: {
            events: Object.fromEntries(events.map((e) => [e.id, r.events?.[e.id] || answer])),
            meal: r.meal || "",
            dietary: r.dietary || "",
          },
        },
        note: r.note || "",
      });
      await backend.updateDoc(`weddings/${wid}/rsvps/${r.id}`, { status: "added" });
    }, "Added to the guest list");
  };

  return (
    <div className="open-rsvps">
      {rows.map((r) => (
        <div key={r.id} className="card open-rsvp">
          <div>
            <strong>{r.name}</strong> {r.email && <span className="muted">· {r.email}</span>}
            <div>
              <Badge tone={r.attending ? "success" : "danger"}>{r.attending ? "Attending" : "Not attending"}</Badge>
              {r.guests > 1 && <Badge>{r.guests} people</Badge>}
              {r.meal && <Badge tone="soft">{r.meal}</Badge>}
              {r.status !== "new" && <Badge>{r.status}</Badge>}
            </div>
            {r.note && <p className="note small">“{r.note}”</p>}
            <p className="muted small">{new Date(r.createdAt).toLocaleString()}</p>
          </div>
          {editable && r.status === "new" && (
            <div className="row-actions">
              <Button small onClick={() => addToList(r)}>Add to guest list</Button>
              <Button small variant="ghost" onClick={() => run(() => backend.updateDoc(`weddings/${wid}/rsvps/${r.id}`, { status: "dismissed" }))}>Dismiss</Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
