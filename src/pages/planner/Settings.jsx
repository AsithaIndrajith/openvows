import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Field, PageHead, Toggle } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { changeSlug, deleteWedding, setSitePassword, updateBasics } from "../../lib/api.js";

export default function Settings() {
  const { backend, run, toast } = useApp();
  const { wid, wedding, site, editable, isOwner } = usePlanner();
  const nav = useNavigate();
  const [f, setF] = useState({
    nameA: wedding.coupleNames?.a || "", nameB: wedding.coupleNames?.b || "", date: wedding.date || "",
    location: wedding.location || "", currency: wedding.currency || "USD",
  });
  const [slug, setSlug] = useState(wedding.slug);
  const [password, setPassword] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const saveBasics = (e) => {
    e.preventDefault();
    run(() => updateBasics(backend, wid, f), "Saved");
  };

  const saveSlug = async (e) => {
    e.preventDefault();
    const next = await run(() => changeSlug(backend, wid, wedding.slug, slug));
    if (next) {
      setSlug(next);
      toast(`Your website is now at /w/${next}`, "success");
    }
  };

  return (
    <div className="page">
      <PageHead title="Settings" />

      <form className="card form-card" onSubmit={saveBasics}>
        <h2>The basics</h2>
        <div className="grid-2">
          <Field label="Partner 1"><input value={f.nameA} onChange={set("nameA")} disabled={!editable} /></Field>
          <Field label="Partner 2"><input value={f.nameB} onChange={set("nameB")} disabled={!editable} /></Field>
          <Field label="Wedding date"><input type="date" value={f.date} onChange={set("date")} disabled={!editable} /></Field>
          <Field label="Location"><input value={f.location} onChange={set("location")} disabled={!editable} /></Field>
          <Field label="Currency" hint="3-letter code, e.g. USD, EUR, INR"><input value={f.currency} maxLength={3} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} disabled={!editable} /></Field>
        </div>
        {editable && <Button type="submit">Save</Button>}
      </form>

      <form className="card form-card" onSubmit={saveSlug}>
        <h2>Website address</h2>
        <Field label="Address" hint={`${window.location.origin}/w/${slug}`}>
          <div className="slug-input">
            <span>/w/</span>
            <input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} disabled={!editable} aria-label="Website address" />
          </div>
        </Field>
        {editable && <Button type="submit" disabled={slug === wedding.slug}>Change address</Button>}
      </form>

      <div className="card form-card">
        <h2>Privacy</h2>
        <Toggle
          checked={site.published}
          disabled={!editable}
          onChange={(v) => run(() => backend.updateDoc(`sites/${wid}`, { published: v, updatedAt: Date.now() }), v ? "Your website is live!" : "Website hidden")}
          label={site.published ? "Website is published" : "Website is a draft (only planners can see it)"}
        />
        <Field label="Site password" hint={site.passwordHash ? "A password is set. Guests are asked for it before seeing your site." : "Optional. Guests must type it to see your site."}>
          <div className="member-row">
            <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={site.passwordHash ? "Type a new password" : "e.g. june2027"} disabled={!editable} />
            <Button variant="ghost" disabled={!editable || !password} onClick={() => run(() => setSitePassword(backend, wid, password), "Password set").then(() => setPassword(""))}>Set</Button>
            {site.passwordHash && <Button variant="ghost" disabled={!editable} onClick={() => run(() => setSitePassword(backend, wid, ""), "Password removed")}>Remove</Button>}
          </div>
        </Field>
        <p className="hint">
          The password keeps casual visitors out; it isn't a vault. Personal RSVP links and the guest list are protected separately
          by Firestore rules.
        </p>
      </div>

      {isOwner && (
        <div className="card form-card danger-zone">
          <h2>Delete wedding</h2>
          <p className="muted">Deletes the website, guest list, RSVPs, photos and everything else, for every collaborator. This can't be undone.</p>
          <Button variant="danger" icon="trash" onClick={async () => {
            const typed = window.prompt(`Type DELETE to permanently delete ${wedding.coupleNames?.a} & ${wedding.coupleNames?.b}'s wedding.`);
            if (typed !== "DELETE") return;
            const ok = await run(async () => {
              await deleteWedding(backend, wid, wedding.slug);
              return true;
            }, "Wedding deleted");
            if (ok) nav("/app");
          }}>Delete this wedding</Button>
        </div>
      )}
    </div>
  );
}
