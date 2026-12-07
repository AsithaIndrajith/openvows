import { useNavigate } from "react-router-dom";
import { Avatar, Badge, Button, PageHead } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { joinLink, removeMember, rotateInviteCode, setMemberRole, transferOwnership } from "../../lib/api.js";
import { ROLES } from "../../lib/defaults.js";

export default function Team() {
  const { backend, run, toast, user, mode } = useApp();
  const { wid, wedding, isOwner, editable } = usePlanner();
  const nav = useNavigate();
  const link = joinLink(window.location.origin, wid, wedding.inviteCode);
  const members = (wedding.members || []).map((uid) => ({ uid, role: wedding.roles?.[uid] || "viewer", ...(wedding.memberInfo?.[uid] || {}) }));

  const share = async () => {
    const text = `Help us plan our wedding on OpenVows: ${link}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join our wedding planning", text, url: link });
        return;
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    await navigator.clipboard?.writeText(link);
    toast("Invite link copied", "success");
  };

  return (
    <div className="page">
      <PageHead title="Collaborators" sub="Plan together with your partner, family or wedding planner." />

      {editable && (
        <section className="card invite-card">
          <h2>Invite someone</h2>
          <p className="muted">
            Anyone who opens this link and signs in with Google joins as an <strong>editor</strong>. Owners can change their role
            afterwards. {mode === "local" && <em>Collaborators need Firebase configured — in local mode the link only works in this browser.</em>}
          </p>
          <div className="invite-link">
            <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
            <Button icon="copy" onClick={() => { navigator.clipboard?.writeText(link); toast("Invite link copied", "success"); }}>Copy</Button>
            <Button variant="ghost" icon="send" onClick={share}>Share</Button>
          </div>
          {isOwner && (
            <Button variant="link" small onClick={() => window.confirm("Make a new link? The current one will stop working for anyone who hasn't joined yet.") && run(() => rotateInviteCode(backend, wid), "New invite link created")}>
              Reset link
            </Button>
          )}
        </section>
      )}

      <section className="card">
        <h2>People ({members.length})</h2>
        <ul className="member-list">
          {members.map((m) => (
            <li key={m.uid}>
              <Avatar name={m.name} photo={m.photo} size={40} />
              <div className="member-info">
                <strong>{m.name || "Someone"} {m.uid === user.uid && <span className="muted">(you)</span>}</strong>
                <span className="muted small">{m.email}</span>
              </div>
              {isOwner && m.uid !== user.uid ? (
                <div className="row-actions">
                  <select aria-label={`Role for ${m.name}`} value={m.role} onChange={(e) => run(() => setMemberRole(backend, wid, m.uid, e.target.value), "Role updated")}>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <Button small variant="ghost" onClick={() => window.confirm(`Make ${m.name} the owner? You'll become an editor.`) && run(() => transferOwnership(backend, wid, user.uid, m.uid), "Ownership transferred")}>Make owner</Button>
                  <Button small variant="danger" onClick={() => window.confirm(`Remove ${m.name} from this wedding?`) && run(() => removeMember(backend, wid, m.uid), "Removed")}>Remove</Button>
                </div>
              ) : (
                <Badge tone={m.role === "owner" ? "accent" : "neutral"}>{ROLES[m.role]}</Badge>
              )}
            </li>
          ))}
        </ul>
        {!isOwner && (
          <Button variant="danger" small onClick={async () => {
            if (!window.confirm("Leave this wedding? You'll need a new invite link to come back.")) return;
            const ok = await run(async () => {
              await removeMember(backend, wid, user.uid);
              return true;
            });
            if (ok) nav("/app");
          }}>Leave this wedding</Button>
        )}
      </section>

      <section className="card">
        <h3>What each role can do</h3>
        <ul className="plain-list small">
          <li><strong>Owner</strong> — everything, including inviting, removing people and deleting the wedding.</li>
          <li><strong>Editor</strong> — edit guests, website, seating, registry, budget and all planning tools.</li>
          <li><strong>Viewer</strong> — see everything, change nothing. Good for parents who just want a peek.</li>
        </ul>
      </section>
    </div>
  );
}
