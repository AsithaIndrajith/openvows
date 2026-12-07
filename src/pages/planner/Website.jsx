import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, CommitInput, Field, IconButton, PageHead, Tabs, Toggle } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { newId } from "../../lib/backend.js";
import { FONT_CHOICES, PAGE_DEFS, THEMES } from "../../lib/defaults.js";
import { compressImage } from "../../lib/util.js";
import SiteRenderer from "../site/SiteRenderer.jsx";

export default function Website() {
  const { backend, run } = useApp();
  const { wid, site, wedding, editable } = usePlanner();
  const [tab, setTab] = useState("design");
  const [page, setPage] = useState("home");
  const [device, setDevice] = useState("desktop");

  const update = (patch) => run(() => backend.updateDoc(`sites/${wid}`, { ...patch, updatedAt: Date.now() }));
  const url = `${window.location.origin}/w/${wedding.slug}`;

  return (
    <div className="page page-wide">
      <PageHead title="Website" sub={<a href={url} target="_blank" rel="noreferrer">{url}</a>}>
        <Badge tone={site.published ? "success" : "warn"}>{site.published ? "Published" : "Draft"}</Badge>
        {editable && (
          <Button variant={site.published ? "ghost" : "primary"} icon={site.published ? "eye" : "globe"} onClick={() => update({ published: !site.published })}>
            {site.published ? "Unpublish" : "Publish website"}
          </Button>
        )}
      </PageHead>

      <div className="designer">
        <div className="designer-panel">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: "design", label: "Design" }, { value: "pages", label: "Pages" }, { value: "content", label: "Content" }]} />
          <fieldset disabled={!editable} className="bare">
            {tab === "design" && <DesignTab site={site} update={update} />}
            {tab === "pages" && <PagesTab site={site} update={update} onOpen={(k) => { setPage(k); setTab("content"); }} />}
            {tab === "content" && <ContentTab site={site} page={page} setPage={setPage} update={update} wid={wid} />}
          </fieldset>
        </div>
        <div className="designer-preview">
          <div className="preview-bar">
            <span className="muted small">Live preview</span>
            <div className="seg">
              <button type="button" className={device === "desktop" ? "is-active" : ""} onClick={() => setDevice("desktop")}>Desktop</button>
              <button type="button" className={device === "mobile" ? "is-active" : ""} onClick={() => setDevice("mobile")}>Phone</button>
            </div>
          </div>
          <div className={`preview-frame preview-${device}`}>
            <SiteRenderer site={site} wid={wid} page={page} setPage={setPage} preview />
          </div>
        </div>
      </div>
    </div>
  );
}

function DesignTab({ site, update }) {
  const { toast } = useApp();
  const theme = THEMES[site.theme] || THEMES.garden;
  const style = site.style || {};
  const setStyle = (k, v) => update({ [`style.${k}`]: v });
  return (
    <div className="stack">
      <h3>Theme</h3>
      <div className="theme-grid">
        {Object.entries(THEMES).map(([k, t]) => (
          <button key={k} type="button" className={`theme-card ${site.theme === k ? "is-active" : ""}`} onClick={() => update({ theme: k, style: {} })} style={{ background: t.bg, color: t.text }}>
            <span style={{ fontFamily: t.script, color: t.accent, fontSize: 22 }}>A &amp; B</span>
            <span style={{ fontFamily: t.heading }}>{t.name}</span>
            <span className="theme-dots"><i style={{ background: t.accent }} /><i style={{ background: t.accent2 }} /><i style={{ background: t.text }} /></span>
          </button>
        ))}
      </div>
      <h3>Customise</h3>
      <div className="grid-3">
        {[["accent", "Accent"], ["bg", "Background"], ["text", "Text"]].map(([k, label]) => (
          <Field key={k} label={label}><input type="color" value={style[k] || theme[k]} onChange={(e) => setStyle(k, e.target.value)} /></Field>
        ))}
      </div>
      <div className="grid-2">
        <Field label="Heading font">
          <select value={style.heading || theme.heading} onChange={(e) => setStyle("heading", e.target.value)}>
            {FONT_CHOICES.map((f) => <option key={f} value={f}>{f.split(",")[0].replace(/'/g, "")}</option>)}
          </select>
        </Field>
        <Field label="Body font">
          <select value={style.body || theme.body} onChange={(e) => setStyle("body", e.target.value)}>
            {FONT_CHOICES.map((f) => <option key={f} value={f}>{f.split(",")[0].replace(/'/g, "")}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Cover photo">
        <div className="member-row">
          <label className="btn btn-ghost btn-sm">
            {site.coverPhoto ? "Replace" : "Upload"}
            <input type="file" accept="image/*" hidden onChange={async (e) => {
              const f = e.target.files[0];
              if (!f) return;
              try {
                const { dataUrl } = await compressImage(f, { maxSide: 1800, maxBytes: 450_000 });
                update({ coverPhoto: dataUrl });
              } catch (err) {
                toast(err.message, "error");
              }
            }} />
          </label>
          {site.coverPhoto && <Button small variant="ghost" onClick={() => update({ coverPhoto: null })}>Remove</Button>}
        </div>
      </Field>
      {Object.keys(style).length > 0 && <Button variant="link" small onClick={() => update({ style: {} })}>Reset to theme defaults</Button>}
    </div>
  );
}

function PagesTab({ site, update, onOpen }) {
  const pages = site.pages || [];
  const set = (next) => update({ pages: next });
  const move = (i, d) => {
    const next = [...pages];
    const j = i + d;
    if (j < 1 || j >= next.length) return; // Welcome stays first
    [next[i], next[j]] = [next[j], next[i]];
    set(next);
  };
  return (
    <ul className="page-rows">
      {pages.map((p, i) => {
        const def = PAGE_DEFS.find((d) => d.key === p.key);
        return (
          <li key={p.key} className={p.enabled ? "" : "is-off"}>
            <Toggle checked={p.enabled} disabled={def?.required} onChange={(v) => set(pages.map((x) => (x.key === p.key ? { ...x, enabled: v } : x)))} label="" />
            <CommitInput aria-label={`Title for ${def?.label}`} value={p.title} onCommit={(v) => set(pages.map((x) => (x.key === p.key ? { ...x, title: v || def?.label } : x)))} />
            <span className="row-actions">
              {i > 0 && <IconButton icon="arrowUp" label="Move up" onClick={() => move(i, -1)} />}
              {i > 0 && <IconButton icon="arrowDown" label="Move down" onClick={() => move(i, 1)} />}
              <IconButton icon="edit" label={`Edit ${p.title} content`} onClick={() => onOpen(p.key)} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Editor for an array of objects stored at content.<page>.<field>. */
function ListEditor({ items = [], fields, onChange, addLabel, blank }) {
  const set = (i, k, v) => onChange(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  return (
    <div className="list-editor">
      {items.map((it, i) => (
        <div key={it.id || i} className="list-item card">
          {fields.map(([k, label, kind]) =>
            kind === "photo" ? (
              <PhotoField key={k} label={label} value={it[k]} onChange={(v) => set(i, k, v)} />
            ) : (
              <Field key={k} label={label}>
                <CommitInput multiline={kind === "multiline"} rows={3} value={it[k] || ""} onCommit={(v) => set(i, k, v)} />
              </Field>
            )
          )}
          <div className="row-actions">
            {i > 0 && <IconButton icon="arrowUp" label="Move up" onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }} />}
            <IconButton icon="trash" label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))} />
          </div>
        </div>
      ))}
      <Button variant="link" icon="plus" onClick={() => onChange([...items, { id: newId(8), ...blank }])}>{addLabel}</Button>
    </div>
  );
}

function PhotoField({ label, value, onChange }) {
  const { toast } = useApp();
  return (
    <Field label={label}>
      <div className="member-row">
        {value && <img src={value} alt="" className="thumb" />}
        <label className="btn btn-ghost btn-sm">
          {value ? "Replace" : "Upload"}
          <input type="file" accept="image/*" hidden onChange={async (e) => {
            const f = e.target.files[0];
            if (!f) return;
            try {
              const { dataUrl } = await compressImage(f, { maxSide: 500, maxBytes: 90_000 });
              onChange(dataUrl);
            } catch (err) {
              toast(err.message, "error");
            }
          }} />
        </label>
      </div>
    </Field>
  );
}

function ContentTab({ site, page, setPage, update, wid }) {
  const c = site.content || {};
  const text = (path, label, multiline, rows = 4) => {
    const value = path.split(".").reduce((o, k) => o?.[k], c);
    return (
      <Field label={label}>
        <CommitInput multiline={multiline} rows={rows} value={value || ""} onCommit={(v) => update({ [`content.${path}`]: v })} />
      </Field>
    );
  };
  const list = (path) => (items) => update({ [`content.${path}`]: items });

  return (
    <div className="stack">
      <Field label="Page">
        <select value={page} onChange={(e) => setPage(e.target.value)}>
          {(site.pages || []).map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}
        </select>
      </Field>
      {page === "home" && (
        <>
          {text("home.headline", "Headline")}
          {text("home.message", "Welcome message", true, 5)}
          <Toggle checked={c.home?.showCountdown} onChange={(v) => update({ "content.home.showCountdown": v })} label="Show countdown" />
        </>
      )}
      {page === "story" && (
        <>
          {text("story.body", "Your story", true, 8)}
          <h3>Timeline</h3>
          <ListEditor items={c.story?.timeline} onChange={list("story.timeline")} addLabel="Add moment" blank={{ when: "", title: "", text: "" }}
            fields={[["when", "When"], ["title", "Title"], ["text", "What happened", "multiline"], ["photo", "Photo", "photo"]]} />
        </>
      )}
      {page === "schedule" && (
        <p className="muted">The schedule shows your events. <Link to={`/app/${wid}/events`}>Manage events →</Link></p>
      )}
      {page === "travel" && (
        <>
          {text("travel.body", "Getting here", true, 5)}
          {text("travel.airports", "Airports & transport", true, 3)}
          <h3>Places to stay</h3>
          <ListEditor items={c.travel?.hotels} onChange={list("travel.hotels")} addLabel="Add hotel" blank={{ name: "", address: "", url: "", code: "", notes: "" }}
            fields={[["name", "Name"], ["address", "Address"], ["url", "Booking link"], ["code", "Group code / rate"], ["notes", "Notes", "multiline"]]} />
        </>
      )}
      {page === "party" && (
        <>
          {text("party.intro", "Intro", true, 2)}
          <ListEditor items={c.party?.members} onChange={list("party.members")} addLabel="Add person" blank={{ name: "", role: "Bridesmaid", bio: "" }}
            fields={[["name", "Name"], ["role", "Role"], ["bio", "About them", "multiline"], ["photo", "Photo", "photo"]]} />
        </>
      )}
      {page === "registry" && (
        <>
          {text("registry.intro", "Intro", true)}
          <p className="muted small">Gifts and funds are managed on the <Link to={`/app/${wid}/registry`}>Registry</Link> page.</p>
        </>
      )}
      {page === "photos" && (
        <>
          {text("photos.intro", "Intro", true, 2)}
          <p className="muted small">Upload and approve photos on the <Link to={`/app/${wid}/photos`}>Photos</Link> page.</p>
        </>
      )}
      {page === "faq" && (
        <ListEditor items={c.faq?.items} onChange={list("faq.items")} addLabel="Add question" blank={{ q: "", a: "" }}
          fields={[["q", "Question"], ["a", "Answer", "multiline"]]} />
      )}
      {page === "rsvp" && (
        <>
          {text("rsvp.intro", "Intro", true, 3)}
          <p className="muted small">Meal options, questions and the reply-by date are on the <Link to={`/app/${wid}/rsvp`}>RSVPs</Link> page.</p>
        </>
      )}
    </div>
  );
}
