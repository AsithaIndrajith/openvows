import { useState } from "react";
import { Badge, Button, CommitInput, Empty, Field, IconButton, Modal, PageHead, Progress, Tabs } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { useColl } from "../../lib/hooks.js";
import { newId } from "../../lib/backend.js";
import { compressImage, money } from "../../lib/util.js";

export default function Registry() {
  const { backend, run } = useApp();
  const { wid, site, editable, currency } = usePlanner();
  const [items] = useColl(`sites/${wid}/registry`, { orderBy: "order" });
  const [editing, setEditing] = useState(null);
  const [tab, setTab] = useState("items");
  const links = site.content?.registry?.links || [];

  const saveLinks = (next) => run(() => backend.updateDoc(`sites/${wid}`, { "content.registry.links": next, updatedAt: Date.now() }));

  const save = async (item) => {
    const { id, ...data } = item;
    if (id) await run(() => backend.updateDoc(`sites/${wid}/registry/${id}`, data), "Saved");
    else await run(() => backend.addDoc(`sites/${wid}/registry`, { ...data, claims: [], claimed: 0, raised: 0, order: items.length, createdAt: Date.now() }), "Added to registry");
    setEditing(null);
  };

  const totalClaims = items.flatMap((i) => i.claims || []);

  return (
    <div className="page">
      <PageHead title="Registry" sub="Gifts from any store, cash funds, and links to registries elsewhere — guests can mark what they've bought.">
        {editable && <Button variant="ghost" icon="plus" onClick={() => setEditing({ kind: "fund", name: "Honeymoon fund", goal: 2000, description: "", payLink: "", currency })}>Add cash fund</Button>}
        {editable && <Button icon="plus" onClick={() => setEditing({ kind: "gift", name: "", url: "", price: "", qty: 1, image: "", description: "" })}>Add gift</Button>}
      </PageHead>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: "items", label: "Gifts & funds", count: items.length },
        { value: "claims", label: "Received", count: totalClaims.length },
        { value: "links", label: "Other registries", count: links.length },
      ]} />

      {tab === "items" && (!items.length ? (
        <Empty icon="gift" title="Your registry is empty">Add gifts by pasting a link from any shop, or create a cash fund for the honeymoon or a new home.</Empty>
      ) : (
        <div className="registry-grid">
          {items.map((it) => (
            <article key={it.id} className="card registry-item">
              {it.image ? <img src={it.image} alt="" /> : <div className="registry-ph">{it.kind === "fund" ? "♡" : "🎁"}</div>}
              <h3>{it.name}</h3>
              {it.kind === "fund" ? (
                <>
                  <Progress value={it.raised || 0} max={it.goal || 1} />
                  <p className="small">{money(it.raised || 0, currency)} of {money(it.goal, currency)}</p>
                </>
              ) : (
                <p className="small">
                  {it.price ? money(it.price, currency) : ""} · {it.claimed || 0}/{it.qty || 1} purchased
                  {(it.claimed || 0) >= (it.qty || 1) && <Badge tone="success">Fulfilled</Badge>}
                </p>
              )}
              {editable && (
                <div className="row-actions">
                  <IconButton icon="edit" label={`Edit ${it.name}`} onClick={() => setEditing(it)} />
                  <IconButton icon="trash" label={`Delete ${it.name}`} onClick={() => window.confirm(`Remove ${it.name}?`) && run(() => backend.deleteDoc(`sites/${wid}/registry/${it.id}`))} />
                </div>
              )}
            </article>
          ))}
        </div>
      ))}

      {tab === "claims" && (!totalClaims.length ? <Empty icon="heart" title="Nothing yet">When guests mark a gift as bought or contribute to a fund, it shows here — handy for thank-you notes.</Empty> : (
        <table className="table card">
          <thead><tr><th>From</th><th>Gift</th><th>Amount</th><th className="hide-sm">Message</th><th>Date</th></tr></thead>
          <tbody>
            {items.flatMap((it) => (it.claims || []).map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{it.name}</td>
                <td>{it.kind === "fund" ? money(c.amount, currency) : `×${c.qty}`}</td>
                <td className="hide-sm muted">{c.message}</td>
                <td className="muted small">{new Date(c.at).toLocaleDateString()}</td>
              </tr>
            )))}
          </tbody>
        </table>
      ))}

      {tab === "links" && (
        <div className="card form-card">
          <p className="muted">Already have registries at other stores? Link them and they'll appear on your Registry page.</p>
          {links.map((l, i) => (
            <div key={l.id || i} className="member-row">
              <CommitInput aria-label="Store name" placeholder="Store name" disabled={!editable} value={l.name} onCommit={(v) => saveLinks(links.map((x, j) => (j === i ? { ...x, name: v } : x)))} />
              <CommitInput aria-label="Registry URL" placeholder="https://…" disabled={!editable} value={l.url} onCommit={(v) => saveLinks(links.map((x, j) => (j === i ? { ...x, url: v } : x)))} />
              {editable && <IconButton icon="trash" label="Remove link" onClick={() => saveLinks(links.filter((_, j) => j !== i))} />}
            </div>
          ))}
          {editable && <Button variant="link" icon="plus" onClick={() => saveLinks([...links, { id: newId(8), name: "", url: "" }])}>Add registry link</Button>}
        </div>
      )}

      {editing && <ItemModal item={editing} onSave={save} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ItemModal({ item, onSave, onClose }) {
  const { toast } = useApp();
  const [it, setIt] = useState(item);
  const set = (k) => (e) => setIt({ ...it, [k]: e.target.value });
  const fund = it.kind === "fund";
  const upload = async (file) => {
    try {
      const { dataUrl } = await compressImage(file, { maxSide: 600, maxBytes: 150_000 });
      setIt({ ...it, image: dataUrl });
    } catch (e) {
      toast(e.message, "error");
    }
  };
  const submit = () => {
    if (!it.name?.trim()) return;
    const { id, kind, name, description = "", image = "" } = it;
    const common = { id, kind, name: name.trim(), description, image };
    onSave(fund
      ? { ...common, goal: Number(it.goal) || 0, payLink: it.payLink || "" }
      : { ...common, url: it.url || "", price: Number(it.price) || 0, qty: Math.max(1, Number(it.qty) || 1) });
  };
  return (
    <Modal title={it.id ? `Edit ${item.name}` : fund ? "New cash fund" : "New gift"} onClose={onClose} footer={<Button onClick={submit}>Save</Button>}>
      <Field label={fund ? "Fund name" : "Gift name"}><input value={it.name} onChange={set("name")} /></Field>
      {fund ? (
        <div className="grid-2">
          <Field label="Goal"><input type="number" min="0" value={it.goal} onChange={set("goal")} /></Field>
          <Field label="Where to send money" hint="A PayPal / Venmo / bank link, shown to guests"><input value={it.payLink} onChange={set("payLink")} /></Field>
        </div>
      ) : (
        <>
          <Field label="Link to the product"><input type="url" value={it.url} onChange={set("url")} placeholder="https://…" /></Field>
          <div className="grid-2">
            <Field label="Price"><input type="number" min="0" step="0.01" value={it.price} onChange={set("price")} /></Field>
            <Field label="Quantity wanted"><input type="number" min="1" value={it.qty} onChange={set("qty")} /></Field>
          </div>
        </>
      )}
      <Field label="Description"><textarea rows={2} value={it.description} onChange={set("description")} /></Field>
      <Field label="Image" hint="Upload a picture or paste an image URL">
        <div className="member-row">
          <input value={it.image?.startsWith("data:") ? "(uploaded image)" : it.image || ""} onChange={set("image")} placeholder="https://…" />
          <label className="btn btn-ghost btn-sm">Upload<input type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && upload(e.target.files[0])} /></label>
        </div>
      </Field>
    </Modal>
  );
}
