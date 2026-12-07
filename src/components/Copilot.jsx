import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Button, Field, Icon, IconButton } from "./ui.jsx";
import { useApp, usePlanner } from "../lib/context.js";
import { useDoc } from "../lib/hooks.js";
import { runTurn } from "../lib/copilot/agent.js";
import { DEFAULT_SETTINGS, EFFORTS, MODELS } from "../lib/copilot/deepseek.js";
import { systemPrompt } from "../lib/copilot/prompt.js";
import { toolsFor } from "../lib/copilot/tools.js";

const READ_LABELS = {
  get_wedding_overview: "Checked the wedding details",
  list_guests: "Looked through the guest list",
  get_website_content: "Read the website content",
  list_tables: "Checked the seating chart",
  list_tasks: "Checked the checklist",
  list_budget_lines: "Checked the budget",
  list_vendors: "Checked vendors",
  list_registry_items: "Checked the registry",
  get_collaborator_invite_link: "Got the invite link",
};

const SUGGESTIONS = [
  "Add Tom and Joan Hart and their son Leo to the guest list",
  "Set the wedding to start at 4pm and add a reception at 7pm in the ballroom",
  "Switch the website to the Midnight theme and publish it",
  "Who hasn't replied yet?",
  "Add 10 round tables of 8 and seat everyone",
  "Mark 'Book florist' as done",
];

const storageKey = (wid, uid) => `ov:copilot:${wid}:${uid}`;

function loadChat(wid, uid) {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey(wid, uid))) || { history: [], items: [] };
  } catch {
    return { history: [], items: [] };
  }
}

/** Tiny, safe markdown: **bold**, `code`, line breaks and "- " bullets. */
function Rich({ text }) {
  const inline = (s, key) =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong>
      : part.startsWith("`") && part.endsWith("`") ? <code key={`${key}-${i}`}>{part.slice(1, -1)}</code>
      : <Fragment key={`${key}-${i}`}>{part}</Fragment>
    );
  const lines = String(text || "").split("\n");
  const out = [];
  let list = [];
  const flush = () => {
    if (list.length) out.push(<ul key={`ul-${out.length}`}>{list}</ul>);
    list = [];
  };
  lines.forEach((line, i) => {
    const m = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    if (m) list.push(<li key={i}>{inline(m[1], i)}</li>);
    else {
      flush();
      if (line.trim()) out.push(<p key={i}>{inline(line.replace(/^#+\s*/, ""), i)}</p>);
    }
  });
  flush();
  return <>{out}</>;
}

export default function Copilot() {
  const { backend, user } = useApp();
  const { wid, wedding, site, role } = usePlanner();
  const [open, setOpen] = useState(false);
  const [settingsDoc, settingsLoading] = useDoc(`userSettings/${user.uid}`);
  const settings = { ...DEFAULT_SETTINGS, ...(settingsDoc || {}) };
  const hasKey = !!settings.deepseekKey;
  const [showSettings, setShowSettings] = useState(false);
  const [chat, setChat] = useState(() => loadChat(wid, user.uid));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null); // { label, resolve }
  const abortRef = useRef(null);
  const endRef = useRef(null);
  const tools = useMemo(() => toolsFor(role), [role]);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey(wid, user.uid), JSON.stringify(chat));
    } catch {
      /* storage full: the chat just won't survive a reload */
    }
  }, [chat, wid, user.uid]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [chat.items, pending, busy]);

  const addItem = (item) => setChat((c) => ({ ...c, items: [...c.items, item] }));
  const patchItem = (id, patch) => setChat((c) => ({ ...c, items: c.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));

  const send = async (text) => {
    const userText = (text ?? input).trim();
    if (!userText || busy) return;
    if (!hasKey) {
      setShowSettings(true);
      return;
    }
    setInput("");
    setBusy(true);
    addItem({ id: `u${Date.now()}`, kind: "user", text: userText });
    const controller = new AbortController();
    abortRef.current = controller;
    const did = [];
    const prior = chat.history;
    try {
      const { history, reply } = await runTurn({
        settings: { apiKey: settings.deepseekKey, model: settings.model, effort: settings.effort },
        systemPrompt: systemPrompt({ user, wedding, site, role }),
        history: prior,
        userText,
        tools,
        ctx: { be: backend, wid, user, origin: window.location.origin },
        signal: controller.signal,
        confirm: ({ label }) => new Promise((resolve) => setPending({ label, resolve })),
        onStep: (s) => {
          if (s.type === "say") addItem({ id: `s${Date.now()}${Math.random()}`, kind: "assistant", text: s.text });
          else if (s.type === "start") addItem({ id: s.id, kind: "action", name: s.name, status: "running" });
          else if (s.type === "tool") {
            const label = s.result?.message || s.result?.error || READ_LABELS[s.name] || s.name.replace(/_/g, " ");
            if (s.status === "done" && s.result?.message) did.push(s.result.message);
            setChat((c) => {
              const exists = c.items.some((it) => it.id === s.id);
              const item = { id: s.id, kind: "action", name: s.name, status: s.status, label };
              return { ...c, items: exists ? c.items.map((it) => (it.id === s.id ? item : it)) : [...c.items, item] };
            });
          }
        },
      });
      setChat((c) => ({ history: history.slice(-80), items: [...c.items, { id: `a${Date.now()}`, kind: "assistant", text: reply }] }));
    } catch (err) {
      const stopped = err.name === "AbortError";
      addItem({ id: `e${Date.now()}`, kind: stopped ? "note" : "error", text: stopped ? "Stopped." : err.message });
      // Keep the conversation valid for the next request: record the turn
      // and whatever had already been done, without dangling tool calls.
      setChat((c) => ({
        ...c,
        history: [
          ...prior,
          { role: "user", content: userText },
          { role: "assistant", content: `(This request was ${stopped ? "stopped by the user" : `interrupted by an error: ${err.message}`}.${did.length ? ` Already done: ${did.join("; ")}.` : " Nothing was changed."})` },
        ],
      }));
    } finally {
      setBusy(false);
      setPending(null);
      abortRef.current = null;
    }
  };

  const answer = (ok) => {
    pending?.resolve(ok);
    setPending(null);
  };

  const stop = () => {
    pending?.resolve(false);
    abortRef.current?.abort();
  };

  if (!open) {
    return (
      <button type="button" className="copilot-fab" onClick={() => setOpen(true)} aria-label="Open copilot">
        <Icon name="wand" size={20} /> <span>Copilot</span>
      </button>
    );
  }

  return (
    <section className="copilot" aria-label="Copilot">
      <header className="copilot-head">
        <strong><Icon name="wand" size={16} /> Copilot</strong>
        <span className="row-actions">
          {chat.items.length > 0 && !busy && <IconButton icon="plus" label="New chat" onClick={() => setChat({ history: [], items: [] })} />}
          <IconButton icon="gear" label="Copilot settings" onClick={() => setShowSettings((s) => !s)} />
          <IconButton icon="x" label="Close copilot" onClick={() => setOpen(false)} />
        </span>
      </header>

      {showSettings || (!hasKey && !settingsLoading) ? (
        <CopilotSettings settings={settings} onDone={() => setShowSettings(false)} />
      ) : (
        <>
          <div className="copilot-body">
            {!chat.items.length && (
              <div className="copilot-empty">
                <p>Tell me what to do and I'll do it in the app for you — guests, RSVPs, events, website, seating, registry, checklist, budget and vendors.</p>
                {role === "viewer" && <p className="muted small">You have view-only access, so I can look things up but not change them.</p>}
                <div className="copilot-suggestions">
                  {SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => send(s)}>{s}</button>)}
                </div>
              </div>
            )}
            {chat.items.map((it) =>
              it.kind === "user" ? <div key={it.id} className="cp-msg cp-user">{it.text}</div>
              : it.kind === "assistant" ? <div key={it.id} className="cp-msg cp-bot"><Rich text={it.text} /></div>
              : it.kind === "action" ? (
                <div key={it.id} className={`cp-action cp-${it.status}`} title={it.name}>
                  <Icon name={it.status === "done" ? "check" : it.status === "running" ? "clock" : "x"} size={14} />
                  <span>{it.status === "running" ? "Working…" : it.status === "declined" ? `Cancelled: ${it.label}` : it.label}</span>
                </div>
              )
              : <div key={it.id} className={it.kind === "error" ? "cp-error" : "cp-note"} role={it.kind === "error" ? "alert" : undefined}>{it.text}</div>
            )}
            {pending && (
              <div className="cp-confirm" role="alertdialog" aria-label="Confirm action">
                <p><strong>Allow this?</strong> {pending.label}</p>
                <div className="row-actions">
                  <Button small variant="danger" onClick={() => answer(true)}>Yes, do it</Button>
                  <Button small variant="ghost" onClick={() => answer(false)}>No</Button>
                </div>
              </div>
            )}
            {busy && !pending && <div className="cp-typing" aria-label="Copilot is working"><span /><span /><span /></div>}
            <div ref={endRef} />
          </div>
          <form className="copilot-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <textarea
              rows={2}
              value={input}
              placeholder="e.g. Add my cousin Nimal Perera and his wife Dilini, invite them to everything"
              aria-label="Message the copilot"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            {busy ? <Button variant="ghost" onClick={stop}>Stop</Button> : <Button type="submit" icon="send" disabled={!input.trim()} aria-label="Send" />}
          </form>
        </>
      )}
    </section>
  );
}

function CopilotSettings({ settings, onDone }) {
  const { backend, user, run } = useApp();
  const [key, setKey] = useState(settings.deepseekKey || "");
  const [model, setModel] = useState(settings.model);
  const [effort, setEffort] = useState(settings.effort);

  const save = async (e) => {
    e.preventDefault();
    const ok = await run(async () => {
      await backend.setDoc(`userSettings/${user.uid}`, { deepseekKey: key.trim(), model, effort, updatedAt: Date.now() });
      return true;
    }, "Copilot settings saved");
    if (ok && key.trim()) onDone();
  };

  return (
    <form className="copilot-settings" onSubmit={save}>
      <h3>Connect DeepSeek</h3>
      <p className="small">
        The copilot uses your own DeepSeek API key. Get one at{" "}
        <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer">platform.deepseek.com</a>.
      </p>
      <Field label="API key">
        <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-…" autoComplete="off" />
      </Field>
      <Field label="Model">
        <select value={model} onChange={(e) => setModel(e.target.value)}>
          {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </Field>
      <Field label="Thinking">
        <select value={effort} onChange={(e) => setEffort(e.target.value)}>
          {EFFORTS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </Field>
      <p className="hint">
        Your key is saved to your account and only you can read it. Requests go straight from your browser to DeepSeek; collaborators
        use their own keys.
      </p>
      <div className="row-actions">
        <Button type="submit">Save</Button>
        {settings.deepseekKey && <Button variant="ghost" onClick={onDone}>Back to chat</Button>}
      </div>
    </form>
  );
}
