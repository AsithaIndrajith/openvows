import { useMemo, useState } from "react";
import { Badge, Button, Field, PageHead, Spinner, Tabs } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { guestStatus, invitesByParty } from "../../lib/stats.js";
import { formatDate, fullName, isEmail } from "../../lib/util.js";
import { useGuestData, usePlannerData } from "./data.js";
import { rsvpLink } from "./Guests.jsx";

const TEMPLATES = {
  reminder: {
    label: "RSVP reminder",
    subject: "Please RSVP for {couple}'s wedding",
    body: "Hi {household},\n\nWe'd love to know if you can make it! Please RSVP by {deadline}:\n{rsvpLink}\n\nWith love,\n{couple}",
  },
  announce: {
    label: "Website announcement",
    subject: "Our wedding website is live!",
    body: "Hi {household},\n\nWe're getting married on {date}! Everything you need (schedule, travel and registry) is on our website:\n{website}\n\nPlease RSVP here:\n{rsvpLink}\n\nLove,\n{couple}",
  },
  update: {
    label: "Update / information",
    subject: "A wedding update from {couple}",
    body: "Hi {household},\n\n\n\nSee all the details at {website}\n\n{couple}",
  },
  thanks: {
    label: "Thank you",
    subject: "Thank you!",
    body: "Dear {household},\n\nThank you so much for celebrating with us. It meant the world to us.\n\nWith love,\n{couple}",
  },
};

export function fillTemplate(text, vars) {
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
}

export default function Messages() {
  const { backend, run, toast } = useApp();
  const { wid, wedding, site, events, editable } = usePlanner();
  const { guests, parties, invites, loading } = useGuestData();
  const [log] = usePlannerData("messages", { orderBy: ["createdAt", "desc"] });
  const [tpl, setTpl] = useState("reminder");
  const [subject, setSubject] = useState(TEMPLATES.reminder.subject);
  const [body, setBody] = useState(TEMPLATES.reminder.body);
  const [audience, setAudience] = useState("pending");
  const [tab, setTab] = useState("compose");

  const inv = invitesByParty(invites);
  const partyById = Object.fromEntries(parties.map((p) => [p.id, p]));
  const allTags = [...new Set(guests.flatMap((g) => g.tags || []))];

  const households = useMemo(() => {
    const keep = (g) => {
      const st = guestStatus(g, partyById[g.partyId], inv[g.partyId]);
      if (audience === "all") return true;
      if (["attending", "pending", "declined"].includes(audience)) return st === audience;
      if (audience.startsWith("tag:")) return (g.tags || []).includes(audience.slice(4));
      if (audience.startsWith("event:")) return (partyById[g.partyId]?.eventIds || []).includes(audience.slice(6));
      return true;
    };
    return parties
      .map((p) => {
        const members = guests.filter((g) => g.partyId === p.id && keep(g));
        return { party: p, members, emails: members.map((g) => g.email).filter(isEmail) };
      })
      .filter((h) => h.members.length);
  }, [guests, parties, audience, partyById, inv]);

  if (loading) return <Spinner />;

  const couple = `${wedding.coupleNames?.a} & ${wedding.coupleNames?.b}`;
  const website = `${window.location.origin}/w/${wedding.slug}`;
  const varsFor = (h) => ({
    couple,
    household: h ? h.party.name : "friends",
    date: formatDate(wedding.date) || "our big day",
    deadline: site.rsvp?.deadline ? formatDate(site.rsvp.deadline) : "as soon as you can",
    website,
    rsvpLink: h ? rsvpLink(wedding.slug, h.party.token) : `${website}/rsvp`,
  });
  const allEmails = [...new Set(households.flatMap((h) => h.emails))];
  const noEmail = households.filter((h) => !h.emails.length);
  const personal = /\{(household|rsvpLink)\}/.test(subject + body);

  const logSend = (count, method) =>
    run(() => backend.addDoc(`weddings/${wid}/messages`, { subject, audience, count, method, createdAt: Date.now() }));

  const mailto = (to, bcc, vars) => {
    const params = new URLSearchParams();
    if (bcc) params.set("bcc", bcc);
    params.set("subject", fillTemplate(subject, vars));
    params.set("body", fillTemplate(body, vars));
    return `mailto:${to || ""}?${params.toString().replace(/\+/g, "%20")}`;
  };

  const pick = (k) => {
    setTpl(k);
    setSubject(TEMPLATES[k].subject);
    setBody(TEMPLATES[k].body);
  };

  return (
    <div className="page">
      <PageHead title="Messages" sub="Send updates through your own email, with personalised RSVP links included." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: "compose", label: "Compose" }, { value: "log", label: "Sent", count: log.length || null }]} />

      {tab === "compose" && (
        <div className="grid-2 gap-lg">
          <div className="card form-card">
            <Field label="Template">
              <select value={tpl} onChange={(e) => pick(e.target.value)}>
                {Object.entries(TEMPLATES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </Field>
            <Field label="To">
              <select value={audience} onChange={(e) => setAudience(e.target.value)}>
                <option value="all">Everyone</option>
                <option value="pending">Haven't replied</option>
                <option value="attending">Attending</option>
                <option value="declined">Declined</option>
                {events.map((e) => <option key={e.id} value={`event:${e.id}`}>Invited to {e.name}</option>)}
                {allTags.map((t) => <option key={t} value={`tag:${t}`}>Tagged “{t}”</option>)}
              </select>
            </Field>
            <Field label="Subject"><input value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
            <Field label="Message" hint="Placeholders: {household} {rsvpLink} {couple} {date} {deadline} {website}">
              <textarea rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
            </Field>
          </div>

          <div className="card">
            <h3>{households.length} households · {allEmails.length} email addresses</h3>
            {noEmail.length > 0 && <p className="muted small">{noEmail.length} households have no email: {noEmail.map((h) => h.party.name).join(", ")}</p>}
            {personal ? (
              <>
                <p className="muted small">This message is personalised, so each household gets its own email.</p>
                <ul className="send-list">
                  {households.filter((h) => h.emails.length).map((h) => (
                    <li key={h.party.id}>
                      <span>{h.party.name} <span className="muted small">{h.emails.join(", ")}</span></span>
                      <a className="btn btn-ghost btn-sm" href={mailto(h.emails.join(","), "", varsFor(h))} onClick={() => editable && logSend(1, "personal")}>Email</a>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="page-actions">
                <a className="btn btn-primary" href={mailto("", allEmails.join(","), varsFor(null))} onClick={() => editable && logSend(allEmails.length, "bcc")}>Open in email app (BCC)</a>
                <Button variant="ghost" icon="copy" onClick={() => { navigator.clipboard?.writeText(allEmails.join(", ")); toast("Emails copied", "success"); }}>Copy addresses</Button>
              </div>
            )}
            <h4 className="mt">Preview</h4>
            <div className="preview-mail">
              <strong>{fillTemplate(subject, varsFor(households[0]))}</strong>
              <pre>{fillTemplate(body, varsFor(households[0]))}</pre>
            </div>
          </div>
        </div>
      )}

      {tab === "log" && (
        <table className="table card">
          <thead><tr><th>Subject</th><th>Audience</th><th>Recipients</th><th>When</th></tr></thead>
          <tbody>
            {log.map((m) => (
              <tr key={m.id}><td>{m.subject}</td><td><Badge>{m.audience}</Badge></td><td>{m.count}</td><td className="muted small">{new Date(m.createdAt).toLocaleString()}</td></tr>
            ))}
            {!log.length && <tr><td colSpan={4} className="muted">Nothing sent yet.</td></tr>}
          </tbody>
        </table>
      )}
    </div>
  );
}
