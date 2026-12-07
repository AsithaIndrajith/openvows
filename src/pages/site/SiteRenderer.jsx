import { useEffect, useState } from "react";
import { Button, Field, Icon, Modal, Progress } from "../../components/ui.jsx";
import { useApp } from "../../lib/context.js";
import { useColl } from "../../lib/hooks.js";
import { addPhoto, claimGift } from "../../lib/api.js";
import { THEMES } from "../../lib/defaults.js";
import { compressImage, daysUntil, formatDate, formatTime, mapsLink, money } from "../../lib/util.js";
import RsvpFlow from "./RsvpFlow.jsx";

export function themeVars(site) {
  const t = { ...(THEMES[site.theme] || THEMES.garden), ...(site.style || {}) };
  return {
    "--s-bg": t.bg,
    "--s-surface": t.surface,
    "--s-text": t.text,
    "--s-muted": t.muted,
    "--s-accent": t.accent,
    "--s-accent2": t.accent2,
    "--s-heading": t.heading,
    "--s-body": t.body,
    "--s-script": t.script,
  };
}

export default function SiteRenderer({ site, wid, page, setPage, preview, search = "" }) {
  const [menu, setMenu] = useState(false);
  const pages = (site.pages || []).filter((p) => p.enabled);
  const names = `${site.coupleNames?.a || ""} & ${site.coupleNames?.b || ""}`;
  const go = (key) => (e) => {
    e.preventDefault();
    setMenu(false);
    setPage(key);
  };
  const title = pages.find((p) => p.key === page)?.title;
  const ornament = (THEMES[site.theme] || THEMES.garden).ornament;

  return (
    <div className={`site theme-${site.theme} orn-${ornament} ${preview ? "is-preview" : ""}`} style={themeVars(site)}>
      {!site.published && !preview && <div className="site-draft">Draft — only planners can see this site until it's published.</div>}
      <header className="site-nav">
        <a href="#" className="site-monogram" onClick={go("home")}>{site.coupleNames?.a?.[0]}&amp;{site.coupleNames?.b?.[0]}</a>
        <button type="button" className="site-menu-btn" aria-label="Menu" onClick={() => setMenu(!menu)}><Icon name={menu ? "x" : "menu"} /></button>
        <nav className={menu ? "is-open" : ""}>
          {pages.map((p) => (
            <a key={p.key} href="#" className={p.key === page ? "is-active" : ""} onClick={go(p.key)} aria-current={p.key === page ? "page" : undefined}>
              {p.title}
            </a>
          ))}
        </nav>
      </header>

      {page === "home" ? (
        <Home site={site} names={names} onRsvp={pages.some((p) => p.key === "rsvp") ? go("rsvp") : null} />
      ) : (
        <section className="site-page">
          <h1 className="site-title">{title}</h1>
          <div className="site-ornament" aria-hidden="true" />
          {page === "story" && <Story site={site} />}
          {page === "schedule" && <Schedule site={site} />}
          {page === "travel" && <Travel site={site} />}
          {page === "party" && <Party site={site} />}
          {page === "registry" && <Registry site={site} wid={wid} preview={preview} />}
          {page === "photos" && <Photos site={site} wid={wid} preview={preview} />}
          {page === "faq" && <Faq site={site} />}
          {page === "rsvp" && <RsvpFlow site={site} wid={wid} preview={preview} search={search} />}
        </section>
      )}

      <footer className="site-foot">
        <span className="script">{names}</span>
        <span>{formatDate(site.date)}{site.location && ` · ${site.location}`}</span>
        <small>Made with OpenVows — free & open source</small>
      </footer>
    </div>
  );
}

function Countdown({ date }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const d = daysUntil(date);
  if (d == null || d < 0) return null;
  return <div className="site-countdown">{d === 0 ? "Today!" : <><strong>{d}</strong> {d === 1 ? "day" : "days"} to go</>}</div>;
}

function Home({ site, names, onRsvp }) {
  const home = site.content?.home || {};
  const events = (site.events || []).filter((e) => e.visibility !== "invited");
  return (
    <>
      <section className={`site-hero ${site.coverPhoto ? "has-photo" : ""}`} style={site.coverPhoto ? { backgroundImage: `url(${site.coverPhoto})` } : undefined}>
        <div className="site-hero-inner">
          <p className="site-eyebrow">{home.headline}</p>
          <h1 className="site-names">{names}</h1>
          <p className="site-when">{formatDate(site.date)}{site.location && <><br />{site.location}</>}</p>
          {home.showCountdown && <Countdown date={site.date} />}
          {onRsvp && <a href="#" className="site-btn" onClick={onRsvp}>RSVP</a>}
        </div>
      </section>
      <section className="site-page">
        <p className="site-lead">{home.message}</p>
        {events.length > 0 && (
          <div className="site-events-mini">
            {events.slice(0, 3).map((e) => (
              <div key={e.id}>
                <h3>{e.name}</h3>
                <p>{formatDate(e.date, { weekday: "long", month: "long", day: "numeric" })}{e.start && ` · ${formatTime(e.start)}`}</p>
                <p className="site-muted">{e.venue}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

const paragraphs = (text) => (text || "").split(/\n{2,}/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);

function Story({ site }) {
  const s = site.content?.story || {};
  const timeline = (s.timeline || []).filter((t) => t.title || t.text);
  return (
    <>
      <div className="site-prose">{paragraphs(s.body)}</div>
      {timeline.length > 0 && (
        <ol className="site-timeline">
          {timeline.map((t) => (
            <li key={t.id}>
              {t.photo && <img src={t.photo} alt="" />}
              <div>
                <span className="site-muted">{t.when}</span>
                <h3>{t.title}</h3>
                {paragraphs(t.text)}
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export function EventBlock({ e }) {
  return (
    <article className="site-event">
      <h2>{e.name}</h2>
      <p className="site-event-when">
        {formatDate(e.date)}<br />
        {e.start && formatTime(e.start)}{e.end && ` – ${formatTime(e.end)}`}
      </p>
      {e.venue && <p className="site-event-venue">{e.venue}</p>}
      {e.address && <p className="site-muted">{e.address} · <a href={mapsLink(e.address)} target="_blank" rel="noreferrer">Map</a></p>}
      {e.dressCode && <p><em>Attire: {e.dressCode}</em></p>}
      {e.notes && <div className="site-prose">{paragraphs(e.notes)}</div>}
    </article>
  );
}

function Schedule({ site }) {
  const events = (site.events || []).filter((e) => e.visibility !== "invited");
  if (!events.length) return <p className="site-lead">Details coming soon.</p>;
  return <div className="site-schedule">{events.map((e) => <EventBlock key={e.id} e={e} />)}</div>;
}

function Travel({ site }) {
  const t = site.content?.travel || {};
  return (
    <>
      <div className="site-prose">{paragraphs(t.body)}</div>
      {t.airports && <><h2 className="site-h2">Getting here</h2><div className="site-prose">{paragraphs(t.airports)}</div></>}
      {(t.hotels || []).length > 0 && (
        <>
          <h2 className="site-h2">Where to stay</h2>
          <div className="site-cards">
            {t.hotels.map((h) => (
              <article key={h.id} className="site-card">
                <h3>{h.name}</h3>
                {h.address && <p className="site-muted">{h.address} · <a href={mapsLink(h.address)} target="_blank" rel="noreferrer">Map</a></p>}
                {h.code && <p>Use code <strong>{h.code}</strong></p>}
                {h.notes && <p>{h.notes}</p>}
                {h.url && <a className="site-btn site-btn-sm" href={h.url} target="_blank" rel="noreferrer">Book a room</a>}
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Party({ site }) {
  const p = site.content?.party || {};
  return (
    <>
      <p className="site-lead">{p.intro}</p>
      <div className="site-party">
        {(p.members || []).map((m) => (
          <figure key={m.id}>
            {m.photo ? <img src={m.photo} alt={m.name} /> : <div className="site-party-ph">{m.name?.[0]}</div>}
            <figcaption>
              <strong>{m.name}</strong>
              <span className="site-muted">{m.role}</span>
              {m.bio && <p>{m.bio}</p>}
            </figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}

function Faq({ site }) {
  const items = (site.content?.faq?.items || []).filter((i) => i.q && i.a);
  return (
    <div className="site-faq">
      {items.map((i) => (
        <details key={i.id} open>
          <summary>{i.q}</summary>
          <div className="site-prose">{paragraphs(i.a)}</div>
        </details>
      ))}
      {!items.length && <p className="site-lead">Questions and answers coming soon.</p>}
    </div>
  );
}

function Registry({ site, wid, preview }) {
  const [items] = useColl(`sites/${wid}/registry`, { orderBy: "order" });
  const [claiming, setClaiming] = useState(null);
  const links = (site.content?.registry?.links || []).filter((l) => l.url);
  const currency = site.currency || "USD";
  return (
    <>
      <p className="site-lead">{site.content?.registry?.intro}</p>
      {links.length > 0 && (
        <div className="site-links">
          {links.map((l) => <a key={l.id || l.url} className="site-btn site-btn-outline" href={l.url} target="_blank" rel="noreferrer">{l.name || "Registry"}</a>)}
        </div>
      )}
      <div className="site-registry">
        {items.map((it) => {
          const done = it.kind !== "fund" && (it.claimed || 0) >= (it.qty || 1);
          return (
            <article key={it.id} className={`site-card site-gift ${done ? "is-done" : ""}`}>
              {it.image ? <img src={it.image} alt="" /> : <div className="site-gift-ph">{it.kind === "fund" ? "♡" : "✦"}</div>}
              <h3>{it.name}</h3>
              {it.description && <p className="site-muted">{it.description}</p>}
              {it.kind === "fund" ? (
                <>
                  {it.goal > 0 && <Progress value={it.raised || 0} max={it.goal} />}
                  {it.goal > 0 && <p className="site-muted">{money(it.raised || 0, currency)} of {money(it.goal, currency)}</p>}
                  <button type="button" className="site-btn site-btn-sm" onClick={() => setClaiming(it)}>Contribute</button>
                </>
              ) : (
                <>
                  <p>{it.price ? money(it.price, currency) : ""} {it.qty > 1 && <span className="site-muted">· {Math.max(0, it.qty - (it.claimed || 0))} of {it.qty} still needed</span>}</p>
                  {done ? <span className="site-muted">Already purchased — thank you!</span> : (
                    <button type="button" className="site-btn site-btn-sm" onClick={() => setClaiming(it)}>Give this gift</button>
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>
      {claiming && <ClaimModal item={claiming} wid={wid} currency={currency} preview={preview} onClose={() => setClaiming(null)} />}
    </>
  );
}

function ClaimModal({ item, wid, currency, preview, onClose }) {
  const { backend, run } = useApp();
  const [name, setName] = useState("");
  const [qty, setQty] = useState(1);
  const [amount, setAmount] = useState(50);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const fund = item.kind === "fund";
  const left = Math.max(1, (item.qty || 1) - (item.claimed || 0));

  const submit = async (e) => {
    e.preventDefault();
    if (preview || !name.trim()) return;
    const ok = await run(async () => {
      await claimGift(backend, wid, item, { name: name.trim(), qty, amount, message });
      return true;
    });
    if (ok) setDone(true);
  };

  return (
    <Modal title={fund ? `Contribute to ${item.name}` : item.name} onClose={onClose}>
      {done ? (
        <div className="center">
          <p>Thank you, {name}! ♡</p>
          {fund && item.payLink && <p><a className="btn btn-primary" href={item.payLink} target="_blank" rel="noreferrer">Send your gift</a></p>}
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="stack">
          {!fund && item.url && (
            <p>1. <a href={item.url} target="_blank" rel="noreferrer">Buy it from the store <Icon name="external" size={14} /></a><br />2. Let the couple know below so nobody else buys it too.</p>
          )}
          {fund && <p>Tell the couple about your gift. {item.payLink ? "You'll get a link to send it after this." : "They'll be in touch about how to send it."}</p>}
          <Field label="Your name"><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          {fund ? (
            <Field label={`Amount (${currency})`}><input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          ) : left > 1 ? (
            <Field label="How many?"><input type="number" min="1" max={left} value={qty} onChange={(e) => setQty(Math.min(left, Math.max(1, Number(e.target.value) || 1)))} /></Field>
          ) : null}
          <Field label="Message (optional)"><textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
          <Button type="submit" disabled={preview}>{preview ? "Disabled in preview" : fund ? "Continue" : "I bought this"}</Button>
        </form>
      )}
    </Modal>
  );
}

function Photos({ site, wid, preview }) {
  const { backend, run } = useApp();
  const [photos] = useColl(`sites/${wid}/photos`, { where: [["approved", "==", true]], orderBy: ["createdAt", "desc"] });
  const [open, setOpen] = useState(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const opts = site.content?.photos || {};

  const upload = async (files) => {
    if (preview) return;
    setBusy(true);
    let n = 0;
    for (const f of files) {
      const ok = await run(async () => {
        const img = await compressImage(f);
        await addPhoto(backend, wid, { ...img, byGuest: true, guestName: name.trim(), approved: !opts.requireApproval });
        return true;
      });
      if (ok) n++;
    }
    setBusy(false);
    setSent(n);
  };

  return (
    <>
      <p className="site-lead">{opts.intro}</p>
      <div className="site-gallery">
        {photos.map((p) => (
          <button key={p.id} type="button" onClick={() => setOpen(p)}><img src={p.dataUrl} alt={p.caption || ""} loading="lazy" /></button>
        ))}
      </div>
      {opts.allowGuestUploads && (
        <div className="site-card site-upload">
          <h3>Share your photos</h3>
          <input aria-label="Your name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
          <label className={`site-btn ${busy || preview ? "is-disabled" : ""}`}>
            {busy ? "Uploading…" : "Choose photos"}
            <input type="file" accept="image/*" multiple hidden disabled={busy || preview} onChange={(e) => { upload([...e.target.files]); e.target.value = ""; }} />
          </label>
          {sent > 0 && <p>Thanks! {sent} photo{sent > 1 ? "s" : ""} sent{opts.requireApproval ? " — they'll appear once the couple approves them." : "."}</p>}
        </div>
      )}
      {open && (
        <div className="lightbox" onClick={() => setOpen(null)} role="dialog" aria-label="Photo">
          <img src={open.dataUrl} alt={open.caption || ""} />
        </div>
      )}
    </>
  );
}
