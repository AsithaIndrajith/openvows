import { useState } from "react";
import { Badge, Button, Empty, Field, IconButton, Modal, PageHead } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { VENDOR_CATEGORIES } from "../../lib/defaults.js";
import { money } from "../../lib/util.js";
import { usePlannerData } from "./data.js";

const STATUSES = ["Researching", "Contacted", "Booked", "Paid in full"];
const TONE = { Researching: "neutral", Contacted: "warn", Booked: "accent", "Paid in full": "success" };

export default function Vendors() {
  const { backend, run } = useApp();
  const { wid, editable, currency } = usePlanner();
  const [vendors] = usePlannerData("vendors");
  const [editing, setEditing] = useState(null);

  const save = async (v) => {
    const { id, ...data } = v;
    if (id) await run(() => backend.updateDoc(`weddings/${wid}/vendors/${id}`, data), "Vendor saved");
    else await run(() => backend.addDoc(`weddings/${wid}/vendors`, { ...data, createdAt: Date.now() }), "Vendor added");
    setEditing(null);
  };

  return (
    <div className="page">
      <PageHead title="Vendors" sub="Everyone you're working with, in one place.">
        {editable && <Button icon="plus" onClick={() => setEditing({ name: "", category: "Photographer", status: "Researching", contact: "", email: "", phone: "", website: "", cost: "", deposit: "", notes: "" })}>Add vendor</Button>}
      </PageHead>
      {!vendors.length ? (
        <Empty icon="briefcase" title="No vendors yet">Keep track of quotes, contacts, deposits and contracts.</Empty>
      ) : (
        <div className="vendor-grid">
          {vendors.map((v) => (
            <article key={v.id} className="card vendor">
              <div className="card-head">
                <div>
                  <h3>{v.name}</h3>
                  <span className="muted small">{v.category}</span>
                </div>
                <Badge tone={TONE[v.status]}>{v.status}</Badge>
              </div>
              {v.contact && <p className="small">{v.contact}</p>}
              <p className="small">
                {v.email && <a href={`mailto:${v.email}`}>{v.email}</a>} {v.phone && <a href={`tel:${v.phone}`}>{v.phone}</a>}
              </p>
              {v.website && <p className="small"><a href={v.website} target="_blank" rel="noreferrer">Website</a></p>}
              {(v.cost || v.deposit) && <p className="small">Cost {money(v.cost, currency)} · Deposit {money(v.deposit, currency)}</p>}
              {v.notes && <p className="muted small">{v.notes}</p>}
              {editable && (
                <div className="row-actions">
                  <IconButton icon="edit" label={`Edit ${v.name}`} onClick={() => setEditing(v)} />
                  <IconButton icon="trash" label={`Delete ${v.name}`} onClick={() => window.confirm(`Delete ${v.name}?`) && run(() => backend.deleteDoc(`weddings/${wid}/vendors/${v.id}`))} />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {editing && <VendorModal vendor={editing} onSave={save} onClose={() => setEditing(null)} />}
    </div>
  );
}

function VendorModal({ vendor, onSave, onClose }) {
  const [v, setV] = useState(vendor);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal title={vendor.id ? `Edit ${vendor.name}` : "New vendor"} onClose={onClose} footer={<Button onClick={() => v.name.trim() && onSave({ ...v, cost: Number(v.cost) || 0, deposit: Number(v.deposit) || 0 })}>Save</Button>}>
      <div className="grid-2">
        <Field label="Business name"><input value={v.name} onChange={set("name")} /></Field>
        <Field label="Category"><select value={v.category} onChange={set("category")}>{VENDOR_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Status"><select value={v.status} onChange={set("status")}>{STATUSES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Contact person"><input value={v.contact} onChange={set("contact")} /></Field>
        <Field label="Email"><input type="email" value={v.email} onChange={set("email")} /></Field>
        <Field label="Phone"><input value={v.phone} onChange={set("phone")} /></Field>
        <Field label="Website"><input type="url" value={v.website} onChange={set("website")} /></Field>
        <div className="grid-2">
          <Field label="Total cost"><input type="number" min="0" value={v.cost} onChange={set("cost")} /></Field>
          <Field label="Deposit"><input type="number" min="0" value={v.deposit} onChange={set("deposit")} /></Field>
        </div>
      </div>
      <Field label="Notes"><textarea rows={3} value={v.notes} onChange={set("notes")} /></Field>
    </Modal>
  );
}
