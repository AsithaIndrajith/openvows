// api.js: wedding operations on top of the generic backend.
//
// Firestore layout (see PLAN.md and firestore.rules):
//   weddings/{wid}                  private planning doc: members, roles, inviteCode
//   weddings/{wid}/{guests,parties,tables,tasks,budget,vendors,messages,rsvps,cards}
//   sites/{wid}                     the public website (readable once published)
//   sites/{wid}/registry|photos     public lists
//   sites/{wid}/invites/{token}     per-household RSVP doc; get-only for the public
//   sites/{wid}/lookup/{hash}       hashed "first last" → token; get-only
//   slugs/{slug}                    → { wid }

import { newId } from "./backend.js";
import { arrayRemove, arrayUnion, deleteField, increment } from "./ops.js";
import { defaultSite, CHECKLIST_TEMPLATE, BUDGET_TEMPLATE } from "./defaults.js";
import { fullName, nameLookupKey, passwordHash, randomToken, slugify, SLUG_RE, parseDate } from "./util.js";

export const PRIVATE_COLLECTIONS = ["guests", "parties", "tables", "tasks", "budget", "vendors", "messages", "rsvps", "cards"];
export const SITE_COLLECTIONS = ["registry", "photos", "invites", "lookup"];

const now = () => Date.now();
const memberInfoOf = (user) => ({
  name: user.displayName || user.email || "Someone",
  email: user.email || "",
  photo: user.photoURL || "",
});

export const canEdit = (wedding, uid) => ["owner", "editor"].includes(wedding?.roles?.[uid]);
export const isOwner = (wedding, uid) => wedding?.roles?.[uid] === "owner";

// ── weddings ──────────────────────────────────────────────────────────────────

export async function findFreeSlug(be, base) {
  let root = slugify(base) || "our-wedding";
  if (root.length < 3) root = `${root}-wedding`;
  for (let i = 0; i < 30; i++) {
    const candidate = i === 0 ? root : `${root.slice(0, 34)}-${i + 1}`;
    if (!(await be.getDoc(`slugs/${candidate}`))) return candidate;
  }
  return `${root.slice(0, 30)}-${randomToken(6)}`;
}

function taskDue(dateStr, monthsBefore) {
  const d = parseDate(dateStr);
  if (!d) return "";
  const due = new Date(d.getFullYear(), d.getMonth() - monthsBefore, d.getDate());
  return `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
}

export async function createWedding(be, user, { nameA, nameB, date = "", location = "", budget = 0, currency = "USD" }) {
  if (!user) throw new Error("Sign in first.");
  const wid = newId();
  const slug = await findFreeSlug(be, `${nameA} and ${nameB}`);
  const uid = user.uid;

  // The wedding doc goes first on its own: the rules for everything below it
  // look the wedding up to check you are its owner.
  await be.setDoc(`weddings/${wid}`, {
    ownerUid: uid,
    members: [uid],
    roles: { [uid]: "owner" },
    memberInfo: { [uid]: memberInfoOf(user) },
    inviteCode: randomToken(16),
    coupleNames: { a: nameA, b: nameB },
    date,
    location,
    slug,
    currency,
    budgetTotal: Number(budget) || 0,
    createdAt: now(),
    updatedAt: now(),
  });

  const ops = [
    { type: "set", path: `sites/${wid}`, data: defaultSite({ wid, nameA, nameB, date, location, currency }) },
    { type: "set", path: `slugs/${slug}`, data: { wid } },
  ];
  CHECKLIST_TEMPLATE.forEach(([months, title, category], i) =>
    ops.push({
      type: "set",
      path: `weddings/${wid}/tasks/${newId()}`,
      data: { title, category, monthsBefore: months, due: taskDue(date, months), done: false, order: i, createdAt: now() },
    })
  );
  BUDGET_TEMPLATE.forEach(([category, share], i) =>
    ops.push({
      type: "set",
      path: `weddings/${wid}/budget/${newId()}`,
      data: { category, item: category, estimated: Math.round((Number(budget) || 0) * share), actual: 0, paid: 0, order: i, createdAt: now() },
    })
  );
  await be.batch(ops);
  return wid;
}

export function listWeddings(be, uid) {
  return be.listColl("weddings", { where: [["members", "array-contains", uid]], orderBy: ["updatedAt", "desc"] });
}

export async function updateBasics(be, wid, { nameA, nameB, date, location, currency, budgetTotal }) {
  const patch = { updatedAt: now() };
  const sitePatch = { updatedAt: now() };
  if (nameA != null || nameB != null) {
    patch.coupleNames = sitePatch.coupleNames = { a: nameA ?? "", b: nameB ?? "" };
  }
  if (date != null) patch.date = sitePatch.date = date;
  if (location != null) patch.location = sitePatch.location = location;
  if (currency != null) patch.currency = sitePatch.currency = currency;
  if (budgetTotal != null) patch.budgetTotal = Number(budgetTotal) || 0;
  await be.batch([
    { type: "update", path: `weddings/${wid}`, data: patch },
    { type: "update", path: `sites/${wid}`, data: sitePatch },
  ]);
}

export async function changeSlug(be, wid, oldSlug, wanted) {
  const slug = slugify(wanted);
  if (!SLUG_RE.test(slug)) throw new Error("Use 3–40 letters, numbers or dashes.");
  if (slug === oldSlug) return slug;
  const taken = await be.getDoc(`slugs/${slug}`);
  if (taken && taken.wid !== wid) throw new Error("That web address is taken. Try another.");
  await be.batch([
    { type: "set", path: `slugs/${slug}`, data: { wid } },
    ...(oldSlug ? [{ type: "delete", path: `slugs/${oldSlug}` }] : []),
    { type: "update", path: `weddings/${wid}`, data: { slug, updatedAt: now() } },
  ]);
  return slug;
}

export async function setSitePassword(be, wid, password) {
  await be.updateDoc(`sites/${wid}`, { passwordHash: password ? passwordHash(wid, password) : null, updatedAt: now() });
}

export async function deleteWedding(be, wid, slug) {
  for (const coll of PRIVATE_COLLECTIONS) {
    const rows = await be.listColl(`weddings/${wid}/${coll}`);
    if (rows.length) await be.batch(rows.map((r) => ({ type: "delete", path: `weddings/${wid}/${coll}/${r.id}` })));
  }
  for (const coll of SITE_COLLECTIONS) {
    const rows = await be.listColl(`sites/${wid}/${coll}`);
    if (rows.length) await be.batch(rows.map((r) => ({ type: "delete", path: `sites/${wid}/${coll}/${r.id}` })));
  }
  await be.batch([
    ...(slug ? [{ type: "delete", path: `slugs/${slug}` }] : []),
    { type: "delete", path: `sites/${wid}` },
  ]);
  await be.deleteDoc(`weddings/${wid}`);
}

// ── collaborators ─────────────────────────────────────────────────────────────

export const joinLink = (origin, wid, code) => `${origin}/join/${wid}/${code}`;

/**
 * Add the signed-in user to a wedding they were sent a link for. The rules let
 * a non-member make exactly this write, and only when `joinCode` matches the
 * wedding's current inviteCode (so rotating the code kills old links).
 */
export async function joinWedding(be, wid, code, user) {
  if (!user) throw new Error("Sign in first.");
  // Members can read the doc; everyone else is refused, which is expected.
  const existing = await be.getDoc(`weddings/${wid}`).catch(() => null);
  if (existing?.members?.includes(user.uid)) return "already";
  if (be.mode === "local") {
    if (!existing) throw new Error("That wedding doesn't exist (or was deleted).");
    if (existing.inviteCode !== code) throw new Error("This invite link is invalid or has expired. Ask for a new one.");
  }
  try {
    await be.updateDoc(`weddings/${wid}`, {
      members: arrayUnion(user.uid),
      [`roles.${user.uid}`]: "editor",
      [`memberInfo.${user.uid}`]: memberInfoOf(user),
      joinCode: code,
    });
  } catch (err) {
    // Already a member: the join write is refused because it would downgrade
    // the role. Being able to read the doc tells us that is what happened.
    const w = await be.getDoc(`weddings/${wid}`).catch(() => null);
    if (w?.members?.includes(user.uid)) return "already";
    if (err.code === "permission-denied") throw new Error("This invite link is invalid or has expired. Ask for a new one.");
    throw err;
  }
  return "joined";
}

export async function rotateInviteCode(be, wid) {
  const code = randomToken(16);
  await be.updateDoc(`weddings/${wid}`, { inviteCode: code, updatedAt: now() });
  return code;
}

export async function setMemberRole(be, wid, uid, role) {
  await be.updateDoc(`weddings/${wid}`, { [`roles.${uid}`]: role, updatedAt: now() });
}

export async function removeMember(be, wid, uid) {
  await be.updateDoc(`weddings/${wid}`, {
    members: arrayRemove(uid),
    [`roles.${uid}`]: deleteField(),
    [`memberInfo.${uid}`]: deleteField(),
    updatedAt: now(),
  });
}

export async function transferOwnership(be, wid, fromUid, toUid) {
  await be.updateDoc(`weddings/${wid}`, {
    ownerUid: toUid,
    [`roles.${toUid}`]: "owner",
    [`roles.${fromUid}`]: "editor",
    updatedAt: now(),
  });
}

// ── guests, parties, invites ──────────────────────────────────────────────────

/**
 * Create a household and its guests in one go. Every guest belongs to a party
 * (a single guest is a party of one), and each party gets an RSVP token.
 */
export async function addParty(be, wid, { name, guests, eventIds = [], plusOneAllowed = false, tags = [] }) {
  const partyId = newId();
  const token = newId(18);
  const ops = [
    {
      type: "set",
      path: `weddings/${wid}/parties/${partyId}`,
      data: {
        name: name || fullName(guests[0]),
        token,
        eventIds,
        plusOneAllowed,
        lookupKeys: [],
        createdAt: now(),
      },
    },
  ];
  guests.forEach((g, i) =>
    ops.push({
      type: "set",
      path: `weddings/${wid}/guests/${newId()}`,
      data: {
        firstName: g.firstName || "",
        lastName: g.lastName || "",
        email: g.email || "",
        phone: g.phone || "",
        address: g.address || "",
        side: g.side || "both",
        tags: g.tags?.length ? g.tags : tags,
        isChild: !!g.isChild,
        notes: g.notes || "",
        partyId,
        order: i,
        tableId: null,
        seat: null,
        createdAt: now() + i,
      },
    })
  );
  await be.batch(ops);
  await syncInvite(be, wid, partyId);
  return partyId;
}

/** CSV import: group drafts by their party column, else one party each. */
export async function importGuests(be, wid, drafts, eventIds = []) {
  const groups = new Map();
  for (const d of drafts) {
    const key = d.party ? `p:${d.party.toLowerCase()}` : `g:${groups.size}:${Math.random()}`;
    if (!groups.has(key)) groups.set(key, { name: d.party || "", guests: [] });
    groups.get(key).guests.push(d);
  }
  for (const g of groups.values()) await addParty(be, wid, { ...g, eventIds });
  return groups.size;
}

export async function updateGuest(be, wid, guestId, patch, partyId) {
  await be.updateDoc(`weddings/${wid}/guests/${guestId}`, { ...patch, updatedAt: now() });
  const nameChanged = "firstName" in patch || "lastName" in patch || "partyId" in patch;
  if (nameChanged && partyId) await syncInvite(be, wid, partyId);
  if (patch.partyId && partyId && patch.partyId !== partyId) await syncInvite(be, wid, patch.partyId);
}

export async function addGuestToParty(be, wid, partyId, g) {
  await be.setDoc(`weddings/${wid}/guests/${newId()}`, {
    firstName: g.firstName || "", lastName: g.lastName || "", email: g.email || "", phone: g.phone || "",
    address: g.address || "", side: g.side || "both", tags: g.tags || [], isChild: !!g.isChild, notes: g.notes || "",
    partyId, tableId: null, seat: null, order: 99, createdAt: now(),
  });
  await syncInvite(be, wid, partyId);
}

export async function deleteGuest(be, wid, guest) {
  await be.deleteDoc(`weddings/${wid}/guests/${guest.id}`);
  const rest = await be.listColl(`weddings/${wid}/guests`, { where: [["partyId", "==", guest.partyId]] });
  if (!rest.length) await deleteParty(be, wid, guest.partyId);
  else await syncInvite(be, wid, guest.partyId);
}

export async function updateParty(be, wid, partyId, patch) {
  await be.updateDoc(`weddings/${wid}/parties/${partyId}`, { ...patch, updatedAt: now() });
  await syncInvite(be, wid, partyId);
}

export async function deleteParty(be, wid, partyId) {
  const party = await be.getDoc(`weddings/${wid}/parties/${partyId}`);
  const guests = await be.listColl(`weddings/${wid}/guests`, { where: [["partyId", "==", partyId]] });
  const ops = guests.map((g) => ({ type: "delete", path: `weddings/${wid}/guests/${g.id}` }));
  if (party) {
    ops.push({ type: "delete", path: `weddings/${wid}/parties/${partyId}` });
    ops.push({ type: "delete", path: `sites/${wid}/invites/${party.token}` });
    for (const k of party.lookupKeys || []) ops.push({ type: "delete", path: `sites/${wid}/lookup/${k}` });
  }
  await be.batch(ops);
}

/**
 * Mirror a party into its public invite doc and name-lookup docs. Only what a
 * guest needs to RSVP goes public: first/last names, which events, plus-one.
 * Responses already on the invite are left alone.
 */
export async function syncInvite(be, wid, partyId) {
  const party = await be.getDoc(`weddings/${wid}/parties/${partyId}`);
  if (!party) return;
  const guests = (await be.listColl(`weddings/${wid}/guests`, { where: [["partyId", "==", partyId]] })).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt ?? 0) - (b.createdAt ?? 0)
  );
  const keys = [...new Set(guests.filter((g) => g.firstName || g.lastName).map((g) => nameLookupKey(wid, g.firstName, g.lastName)))];
  const stale = (party.lookupKeys || []).filter((k) => !keys.includes(k));
  await be.batch([
    {
      type: "set",
      merge: true,
      path: `sites/${wid}/invites/${party.token}`,
      data: {
        wid,
        partyId,
        partyName: party.name,
        members: guests.map((g) => ({ guestId: g.id, firstName: g.firstName, lastName: g.lastName, isChild: !!g.isChild })),
        eventIds: party.eventIds || [],
        plusOneAllowed: !!party.plusOneAllowed,
        updatedAt: now(),
      },
    },
    ...keys.map((k) => ({ type: "set", path: `sites/${wid}/lookup/${k}`, data: { token: party.token } })),
    ...stale.map((k) => ({ type: "delete", path: `sites/${wid}/lookup/${k}` })),
    { type: "update", path: `weddings/${wid}/parties/${partyId}`, data: { lookupKeys: keys } },
  ]);
}

// ── public site: lookups & RSVP ───────────────────────────────────────────────

export async function siteBySlug(be, slug) {
  const s = await be.getDoc(`slugs/${slug}`);
  return s?.wid || null;
}

export async function findInvitation(be, wid, first, last) {
  const hit = await be.getDoc(`sites/${wid}/lookup/${nameLookupKey(wid, first, last)}`);
  return hit?.token || null;
}

export const getInvite = (be, wid, token) => be.getDoc(`sites/${wid}/invites/${token}`);

/**
 * responses: { [guestId]: { events: { [eventId]: "yes" | "no" }, meal, dietary } }
 * plusOne: { name, events, meal } | null
 */
export async function submitRsvp(be, wid, token, { responses, plusOne = null, answers = {}, note = "", contact = "" }) {
  await be.updateDoc(`sites/${wid}/invites/${token}`, {
    responses,
    plusOne,
    answers,
    note,
    contact,
    respondedAt: now(),
  });
}

/** For guests who aren't on the list (or the couple turned on open RSVPs). */
export async function submitOpenRsvp(be, wid, data) {
  return be.addDoc(`weddings/${wid}/rsvps`, { ...data, status: "new", createdAt: now() });
}

// ── registry & photos ─────────────────────────────────────────────────────────

export async function claimGift(be, wid, item, { name, qty = 1, amount = 0, message = "" }) {
  const claim = { id: newId(8), name: name || "A guest", qty: Number(qty) || 0, amount: Number(amount) || 0, message, at: now() };
  const patch = { claims: arrayUnion(claim) };
  if (item.kind === "fund") patch.raised = increment(claim.amount);
  else patch.claimed = increment(claim.qty);
  await be.updateDoc(`sites/${wid}/registry/${item.id}`, patch);
  return claim;
}

export async function addPhoto(be, wid, { dataUrl, width, height, caption = "", byGuest = false, guestName = "", approved = true }) {
  return be.addDoc(`sites/${wid}/photos`, {
    dataUrl, width, height, caption, byGuest, guestName, approved, createdAt: now(),
  });
}

// ── events ────────────────────────────────────────────────────────────────────

const sortEvents = (list) => [...list].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));

/**
 * Add or replace an event on the public site. A new event that everyone can
 * see is offered to every household already on the list (trim per household
 * on the guest list); invite-only events start with nobody invited.
 */
export async function saveEvent(be, wid, ev) {
  const site = await be.getDoc(`sites/${wid}`);
  const events = site?.events || [];
  const exists = events.some((e) => e.id === ev.id);
  const next = exists ? events.map((e) => (e.id === ev.id ? { ...e, ...ev } : e)) : [...events, ev];
  await be.updateDoc(`sites/${wid}`, { events: sortEvents(next), updatedAt: now() });
  if (!exists && ev.visibility !== "invited") {
    for (const p of await be.listColl(`weddings/${wid}/parties`)) {
      await be.updateDoc(`weddings/${wid}/parties/${p.id}`, { eventIds: [...new Set([...(p.eventIds || []), ev.id])] });
      await syncInvite(be, wid, p.id);
    }
  }
  return ev.id;
}

/** Remove an event, and take it off every household's invitation. */
export async function deleteEvent(be, wid, eventId) {
  const site = await be.getDoc(`sites/${wid}`);
  await be.updateDoc(`sites/${wid}`, { events: (site?.events || []).filter((e) => e.id !== eventId), updatedAt: now() });
  for (const p of await be.listColl(`weddings/${wid}/parties`)) {
    if (!(p.eventIds || []).includes(eventId)) continue;
    await be.updateDoc(`weddings/${wid}/parties/${p.id}`, { eventIds: p.eventIds.filter((id) => id !== eventId) });
    await syncInvite(be, wid, p.id);
  }
}
