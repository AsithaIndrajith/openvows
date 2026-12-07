import { useMemo, useRef, useState } from "react";
import { Badge, Button, Empty, Field, IconButton, Modal, PageHead, Spinner, Toggle } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { addGuestToParty, addParty, deleteGuest, deleteParty, importGuests, updateGuest, updateParty } from "../../lib/api.js";
import { guestStatus, invitesByParty } from "../../lib/stats.js";
import { download, fullName, guestsFromCSV, toCSV } from "../../lib/util.js";
import { useGuestData, usePlannerData } from "./data.js";

const STATUS_TONE = { attending: "success", declined: "danger", pending: "warn" };
const STATUS_LABEL = { attending: "Attending", declined: "Declined", pending: "Pending" };

export const rsvpLink = (slug, token) => `${window.location.origin}/w/${slug}/rsvp?invite=${token}`;

export default function Guests() {
  const { backend, run, toast } = useApp();
  const { wid, wedding, site, editable, events } = usePlanner();
  const { guests, parties, invites, loading } = useGuestData();
  const [tables] = usePlannerData("tables");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [tag, setTag] = useState("");
  const [modal, setModal] = useState(null);
  const fileRef = useRef();

  const inv = invitesByParty(invites);
  const tableName = Object.fromEntries(tables.map((t) => [t.id, t.name]));
  const partyById = Object.fromEntries(parties.map((p) => [p.id, p]));
  const allTags = [...new Set(guests.flatMap((g) => g.tags || []))].sort();
  const sideLabel = { a: wedding.coupleNames?.a, b: wedding.coupleNames?.b, both: "Both" };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return guests.filter((g) => {
      if (needle && !`${fullName(g)} ${g.email} ${partyById[g.partyId]?.name}`.toLowerCase().includes(needle)) return false;
      if (tag && !(g.tags || []).includes(tag)) return false;
      if (status !== "all" && guestStatus(g, partyById[g.partyId], inv[g.partyId]) !== status) return false;
      return true;
    });
  }, [guests, q, tag, status, partyById, inv]);

  const grouped = parties
    .map((p) => ({ party: p, members: filtered.filter((g) => g.partyId === p.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) }))
    .filter((x) => x.members.length);

  const exportCSV = () => {
    const rows = [["First name", "Last name", "Party", "Email", "Phone", "Address", "Side", "Tags", "Child", "RSVP", "Meal", "Table", "Notes"]];
    for (const g of guests) {
      const p = partyById[g.partyId];
      const r = inv[g.partyId]?.responses?.[g.id];
      rows.push([g.firstName, g.lastName, p?.name, g.email, g.phone, g.address, g.side, (g.tags || []).join("; "), g.isChild ? "yes" : "",
        STATUS_LABEL[guestStatus(g, p, inv[g.partyId])], r?.meal || "", tableName[g.tableId] || "", g.notes]);
    }
    download("guest-list.csv", toCSV(rows));
  };

  const importFile = async (file) => {
    const drafts = guestsFromCSV(await file.text());
    if (!drafts.length) return toast("No guests found in that file. Use columns like First name, Last name, Email, Party.", "error");
    const n = await run(() => importGuests(backend, wid, drafts, events.map((e) => e.id)));
    if (n != null) toast(`Imported ${drafts.length} guests in ${n} households.`, "success");
  };

  if (loading) return <Spinner />;

  return (
    <div className="page">
      <PageHead title="Guest list" sub={`${guests.length} guests in ${parties.length} households`}>
        {editable && (
          <>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files[0] && importFile(e.target.files[0]) && (e.target.value = "")} />
            <Button variant="ghost" icon="upload" onClick={() => fileRef.current.click()}>Import CSV</Button>
          </>
        )}
        <Button variant="ghost" icon="download" onClick={exportCSV} disabled={!guests.length}>Export</Button>
        {editable && <Button icon="plus" onClick={() => setModal({ type: "party" })}>Add guests</Button>}
      </PageHead>

      <div className="toolbar">
        <input className="search" type="search" placeholder="Search guests…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search guests" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by RSVP">
          <option value="all">All RSVPs</option>
          <option value="attending">Attending</option>
          <option value="pending">Pending</option>
          <option value="declined">Declined</option>
        </select>
        {allTags.length > 0 && (
          <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filter by tag">
            <option value="">All tags</option>
            {allTags.map((t) => <option key={t}>{t}</option>)}
          </select>
        )}
      </div>

      {!guests.length ? (
        <Empty icon="users" title="Start your guest list" action={editable && <Button icon="plus" onClick={() => setModal({ type: "party" })}>Add guests</Button>}>
          Add households one at a time, or import a spreadsheet (CSV with First name, Last name, Email, Party columns).
        </Empty>
      ) : (
        <div className="party-list">
          {grouped.map(({ party, members }) => {
            const invite = inv[party.id];
            return (
              <section key={party.id} className="party">
                <header className="party-head">
                  <div>
                    <strong>{party.name}</strong>
                    <span className="muted small">
                      {" "}· {(party.eventIds || []).map((id) => events.find((e) => e.id === id)?.name).filter(Boolean).join(", ") || "No events"}
                      {party.plusOneAllowed && " · +1 allowed"}
                    </span>
                    {invite?.plusOne?.name && <Badge tone="accent">+1: {invite.plusOne.name}</Badge>}
                  </div>
                  <div className="row-actions">
                    <IconButton icon="link" label="Copy personal RSVP link" onClick={() => {
                      navigator.clipboard?.writeText(rsvpLink(wedding.slug, party.token));
                      toast("RSVP link copied", "success");
                    }} />
                    {editable && <IconButton icon="edit" label={`Edit household ${party.name}`} onClick={() => setModal({ type: "editParty", party })} />}
                  </div>
                </header>
                <table className="table">
                  <tbody>
                    {members.map((g) => {
                      const st = guestStatus(g, party, invite);
                      const resp = invite?.responses?.[g.id];
                      return (
                        <tr key={g.id}>
                          <td>
                            <span className="guest-name">{fullName(g)}</span>
                            {g.isChild && <Badge>Child</Badge>}
                            {(g.tags || []).map((t) => <Badge key={t} tone="soft">{t}</Badge>)}
                          </td>
                          <td className="muted hide-sm">{g.email}</td>
                          <td className="muted hide-sm">{sideLabel[g.side] || ""}</td>
                          <td>
                            <Badge tone={STATUS_TONE[st]}>{STATUS_LABEL[st]}</Badge>
                            {resp?.meal && <span className="muted small"> {resp.meal}</span>}
                          </td>
                          <td className="muted hide-sm">{tableName[g.tableId] || ""}</td>
                          <td className="row-actions">
                            {editable && <IconButton icon="edit" label={`Edit ${fullName(g)}`} onClick={() => setModal({ type: "guest", guest: g })} />}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            );
          })}
          {!grouped.length && <p className="muted">No guests match those filters.</p>}
        </div>
      )}

      {modal?.type === "party" && <PartyModal onClose={() => setModal(null)} />}
      {modal?.type === "editParty" && <EditPartyModal party={modal.party} onClose={() => setModal(null)} />}
      {modal?.type === "guest" && <GuestModal guest={modal.guest} party={partyById[modal.guest.partyId]} parties={parties} onClose={() => setModal(null)} />}
    </div>
  );
}

const blankGuest = () => ({ firstName: "", lastName: "", email: "", isChild: false });

function PartyModal({ onClose }) {
  const { backend, run } = useApp();
  const { wid, events, wedding } = usePlanner();
  const [name, setName] = useState("");
  const [members, setMembers] = useState([blankGuest()]);
  const [eventIds, setEventIds] = useState(events.map((e) => e.id));
  const [plusOne, setPlusOne] = useState(false);
  const [side, setSide] = useState("both");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);

  const setM = (i, k, v) => setMembers(members.map((m, j) => (j === i ? { ...m, [k]: v } : m)));
  const valid = members.some((m) => m.firstName.trim() || m.lastName.trim());

  const save = async (again) => {
    if (!valid) return;
    setBusy(true);
    const tagList = tags.split(",").map((t) => t.trim()).filter(Boolean);
    const ok = await run(
      () => addParty(backend, wid, {
        name: name.trim(),
        guests: members.filter((m) => m.firstName.trim() || m.lastName.trim()).map((m) => ({ ...m, side, tags: tagList })),
        eventIds,
        plusOneAllowed: plusOne,
      }),
      "Guests added"
    );
    setBusy(false);
    if (ok) {
      if (again) {
        setName("");
        setMembers([blankGuest()]);
        setPlusOne(false);
      } else onClose();
    }
  };

  return (
    <Modal title="Add a household" onClose={onClose} wide footer={<>
      <Button variant="ghost" onClick={() => save(true)} disabled={!valid || busy}>Save & add another</Button>
      <Button onClick={() => save(false)} disabled={!valid || busy}>Save</Button>
    </>}>
      <Field label="Household name" hint="Optional — e.g. “The Garcia Family”. Defaults to the first guest's name.">
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <h3 className="mt">People</h3>
      {members.map((m, i) => (
        <div key={i} className="member-row">
          <input aria-label={`First name ${i + 1}`} placeholder="First name" value={m.firstName} onChange={(e) => setM(i, "firstName", e.target.value)} />
          <input aria-label={`Last name ${i + 1}`} placeholder="Last name" value={m.lastName} onChange={(e) => setM(i, "lastName", e.target.value)} />
          <input aria-label={`Email ${i + 1}`} placeholder="Email (optional)" type="email" value={m.email} onChange={(e) => setM(i, "email", e.target.value)} />
          <label className="check"><input type="checkbox" checked={m.isChild} onChange={(e) => setM(i, "isChild", e.target.checked)} /> Child</label>
          {members.length > 1 && <IconButton icon="x" label="Remove person" onClick={() => setMembers(members.filter((_, j) => j !== i))} />}
        </div>
      ))}
      <Button variant="link" icon="plus" onClick={() => setMembers([...members, { ...blankGuest(), lastName: members[0].lastName }])}>Add another person</Button>

      <div className="grid-2 mt">
        <Field label="Whose guests?">
          <select value={side} onChange={(e) => setSide(e.target.value)}>
            <option value="both">Both</option>
            <option value="a">{wedding.coupleNames?.a}</option>
            <option value="b">{wedding.coupleNames?.b}</option>
          </select>
        </Field>
        <Field label="Tags" hint="Comma separated, e.g. family, college">
          <input value={tags} onChange={(e) => setTags(e.target.value)} />
        </Field>
      </div>
      <EventPicker events={events} value={eventIds} onChange={setEventIds} />
      <Toggle checked={plusOne} onChange={setPlusOne} label="Allow a plus-one" />
    </Modal>
  );
}

function EventPicker({ events, value, onChange }) {
  if (!events.length) return <p className="muted small">Add events (ceremony, reception…) under Events & schedule to invite guests to them.</p>;
  return (
    <fieldset className="checks">
      <legend>Invited to</legend>
      {events.map((e) => (
        <label key={e.id} className="check">
          <input type="checkbox" checked={value.includes(e.id)} onChange={(ev) => onChange(ev.target.checked ? [...value, e.id] : value.filter((x) => x !== e.id))} />
          {e.name}
        </label>
      ))}
    </fieldset>
  );
}

function EditPartyModal({ party, onClose }) {
  const { backend, run } = useApp();
  const { wid, events } = usePlanner();
  const [name, setName] = useState(party.name);
  const [eventIds, setEventIds] = useState(party.eventIds || []);
  const [plusOne, setPlusOne] = useState(!!party.plusOneAllowed);
  const [newPerson, setNewPerson] = useState(blankGuest());

  const save = async () => {
    await run(() => updateParty(backend, wid, party.id, { name, eventIds, plusOneAllowed: plusOne }), "Household saved");
    onClose();
  };
  const addPerson = async () => {
    if (!newPerson.firstName.trim()) return;
    await run(() => addGuestToParty(backend, wid, party.id, newPerson), "Added to household");
    setNewPerson(blankGuest());
  };
  const remove = async () => {
    if (!window.confirm(`Delete the household “${party.name}” and everyone in it?`)) return;
    await run(() => deleteParty(backend, wid, party.id), "Household deleted");
    onClose();
  };

  return (
    <Modal title="Edit household" onClose={onClose} footer={<>
      <Button variant="danger" icon="trash" onClick={remove}>Delete household</Button>
      <Button onClick={save}>Save</Button>
    </>}>
      <Field label="Household name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <EventPicker events={events} value={eventIds} onChange={setEventIds} />
      <Toggle checked={plusOne} onChange={setPlusOne} label="Allow a plus-one" />
      <h3 className="mt">Add someone to this household</h3>
      <div className="member-row">
        <input placeholder="First name" aria-label="New first name" value={newPerson.firstName} onChange={(e) => setNewPerson({ ...newPerson, firstName: e.target.value })} />
        <input placeholder="Last name" aria-label="New last name" value={newPerson.lastName} onChange={(e) => setNewPerson({ ...newPerson, lastName: e.target.value })} />
        <Button variant="ghost" icon="plus" onClick={addPerson}>Add</Button>
      </div>
    </Modal>
  );
}

function GuestModal({ guest, party, parties, onClose }) {
  const { backend, run } = useApp();
  const { wid, wedding } = usePlanner();
  const [g, setG] = useState({ ...guest, tags: (guest.tags || []).join(", ") });
  const set = (k) => (e) => setG({ ...g, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const save = async () => {
    const patch = {
      firstName: g.firstName, lastName: g.lastName, email: g.email, phone: g.phone || "", address: g.address || "",
      side: g.side, isChild: !!g.isChild, notes: g.notes || "", partyId: g.partyId,
      tags: g.tags.split(",").map((t) => t.trim()).filter(Boolean),
    };
    await run(() => updateGuest(backend, wid, guest.id, patch, party?.id), "Guest saved");
    onClose();
  };
  const remove = async () => {
    if (!window.confirm(`Remove ${fullName(guest)} from the guest list?`)) return;
    await run(() => deleteGuest(backend, wid, guest), "Guest removed");
    onClose();
  };

  return (
    <Modal title={`Edit ${fullName(guest)}`} onClose={onClose} footer={<>
      <Button variant="danger" icon="trash" onClick={remove}>Remove guest</Button>
      <Button onClick={save}>Save</Button>
    </>}>
      <div className="grid-2">
        <Field label="First name"><input value={g.firstName} onChange={set("firstName")} /></Field>
        <Field label="Last name"><input value={g.lastName} onChange={set("lastName")} /></Field>
        <Field label="Email"><input type="email" value={g.email || ""} onChange={set("email")} /></Field>
        <Field label="Phone"><input value={g.phone || ""} onChange={set("phone")} /></Field>
      </div>
      <Field label="Mailing address"><textarea rows={2} value={g.address || ""} onChange={set("address")} /></Field>
      <div className="grid-2">
        <Field label="Household">
          <select value={g.partyId} onChange={set("partyId")}>
            {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Whose guest?">
          <select value={g.side} onChange={set("side")}>
            <option value="both">Both</option>
            <option value="a">{wedding.coupleNames?.a}</option>
            <option value="b">{wedding.coupleNames?.b}</option>
          </select>
        </Field>
      </div>
      <Field label="Tags" hint="Comma separated"><input value={g.tags} onChange={set("tags")} /></Field>
      <label className="check"><input type="checkbox" checked={!!g.isChild} onChange={set("isChild")} /> Child</label>
      <Field label="Notes"><textarea rows={2} value={g.notes || ""} onChange={set("notes")} /></Field>
    </Modal>
  );
}
