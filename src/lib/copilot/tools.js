// tools.js: everything the copilot can do, as tool definitions + executors.
//
// Each tool: { name, description, parameters (JSON Schema), write, confirm,
// label(args), run(args, ctx) }. ctx = { be, wid, user, origin }.
//
// Executors reuse the same api.js functions the UI calls, so a change made by
// the copilot is indistinguishable from one made by hand. They validate their
// input and throw readable errors, which go back to the model so it can fix
// its call. Read tools return compact data with ids; write tools return a
// short `message` the chat panel shows as a receipt.

import { newId } from "../backend.js";
import {
  addParty, addGuestToParty, changeSlug, deleteEvent, deleteGuest, deleteParty, joinLink, saveEvent,
  setSitePassword, submitRsvp, updateBasics, updateGuest, updateParty,
} from "../api.js";
import { EVENT_TYPES, FONT_CHOICES, PAGE_DEFS, THEMES, VENDOR_CATEGORIES } from "../defaults.js";
import { autoSeat, guestStatus, invitesByParty, rsvpSummary, TABLE_SHAPES } from "../stats.js";
import { fullName, normalizeName } from "../util.js";

// ── schema helpers ────────────────────────────────────────────────────────────

const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const num = (description, extra = {}) => ({ type: "number", description, ...extra });
const int = (description, extra = {}) => ({ type: "integer", description, ...extra });
const bool = (description) => ({ type: "boolean", description });
const arr = (items, description) => ({ type: "array", items, description });
const obj = (properties, required = [], description) => ({
  type: "object", properties, required, additionalProperties: false, ...(description ? { description } : {}),
});

const DATE = str("Date as YYYY-MM-DD");
const TIME = str("24-hour time as HH:MM, or empty string to clear");

// ── data helpers ──────────────────────────────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function checkDate(v, field = "date") {
  if (v == null || v === "") return;
  if (!DATE_RE.test(v)) throw new Error(`${field} must be YYYY-MM-DD, got "${v}"`);
}
function checkTime(v, field) {
  if (v == null || v === "") return;
  if (!TIME_RE.test(v)) throw new Error(`${field} must be HH:MM (24-hour), got "${v}"`);
}

/** Copy only the listed keys that are actually present (not undefined). */
function pick(src, keys) {
  const out = {};
  for (const k of keys) if (src[k] !== undefined) out[k] = src[k];
  return out;
}

async function load(ctx) {
  const { be, wid } = ctx;
  const [wedding, site] = await Promise.all([be.getDoc(`weddings/${wid}`), be.getDoc(`sites/${wid}`)]);
  return { wedding, site };
}

async function guestData(ctx) {
  const { be, wid } = ctx;
  const [guests, parties, invites, tables] = await Promise.all([
    be.listColl(`weddings/${wid}/guests`),
    be.listColl(`weddings/${wid}/parties`),
    be.listColl(`sites/${wid}/invites`),
    be.listColl(`weddings/${wid}/tables`),
  ]);
  return { guests, parties, invites, tables };
}

async function findDoc(ctx, coll, id, what) {
  const d = await ctx.be.getDoc(`${coll}/${id}`);
  if (!d) throw new Error(`No ${what} with id ${id}. Look it up first with the matching list tool.`);
  return d;
}

function resolveEventIds(site, ids) {
  if (ids == null) return undefined;
  const known = new Set((site.events || []).map((e) => e.id));
  const bad = ids.filter((id) => !known.has(id));
  if (bad.length) throw new Error(`Unknown event id(s): ${bad.join(", ")}. Use get_wedding_overview for event ids.`);
  return ids;
}

const SIDES = ["a", "b", "both"];
const GUEST_FIELDS = ["firstName", "lastName", "email", "phone", "address", "side", "tags", "isChild", "notes"];

function cleanGuest(g) {
  const out = pick(g, GUEST_FIELDS);
  if (out.side && !SIDES.includes(out.side)) throw new Error(`side must be one of a, b, both`);
  for (const k of ["firstName", "lastName", "email", "phone", "address", "notes"]) if (typeof out[k] === "string") out[k] = out[k].trim();
  return out;
}

// ── schemas shared by several tools ───────────────────────────────────────────

const guestProps = {
  firstName: str("First name"),
  lastName: str("Last name"),
  email: str("Email address"),
  phone: str("Phone number"),
  address: str("Mailing address"),
  side: str("Whose guest: 'a' = partner A, 'b' = partner B, 'both'", { enum: SIDES }),
  tags: arr(str("tag"), "Tags such as family, college, work"),
  isChild: bool("True if the guest is a child"),
  notes: str("Private notes"),
};

const eventProps = {
  name: str("Event name, e.g. Ceremony"),
  type: str("Event type", { enum: EVENT_TYPES }),
  date: DATE,
  start: TIME,
  end: TIME,
  venue: str("Venue name"),
  address: str("Street address"),
  dressCode: str("Dress code"),
  notes: str("Notes shown to guests"),
  visibility: str("'all' = shown on website & everyone invited; 'invited' = only households you add", { enum: ["all", "invited"] }),
};

const LISTS = {
  faq: { path: "faq.items", fields: { q: str("Question"), a: str("Answer") }, label: "Q&A item" },
  timeline: { path: "story.timeline", fields: { when: str("When (free text)"), title: str("Title"), text: str("What happened") }, label: "story moment" },
  hotels: { path: "travel.hotels", fields: { name: str("Hotel name"), address: str("Address"), url: str("Booking link"), code: str("Group code / rate"), notes: str("Notes") }, label: "hotel" },
  party: { path: "party.members", fields: { name: str("Name"), role: str("Role, e.g. Maid of Honour"), bio: str("Short bio") }, label: "wedding party member" },
  registry_links: { path: "registry.links", fields: { name: str("Store name"), url: str("Registry URL") }, label: "registry link" },
};

const CONTENT_FIELDS = {
  homeHeadline: "home.headline",
  homeMessage: "home.message",
  showCountdown: "home.showCountdown",
  storyBody: "story.body",
  travelBody: "travel.body",
  travelAirports: "travel.airports",
  partyIntro: "party.intro",
  registryIntro: "registry.intro",
  photosIntro: "photos.intro",
  allowGuestPhotoUploads: "photos.allowGuestUploads",
  requirePhotoApproval: "photos.requireApproval",
  rsvpIntro: "rsvp.intro",
};

function fontByName(name) {
  if (!name) return undefined;
  const hit = FONT_CHOICES.find((f) => f.toLowerCase().includes(name.toLowerCase().replace(/['"]/g, "")));
  if (!hit) throw new Error(`Unknown font "${name}". Choose from: ${FONT_CHOICES.map((f) => f.split(",")[0].replace(/'/g, "")).join(", ")}`);
  return hit;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
function color(v, field) {
  if (v == null) return undefined;
  if (!HEX.test(v)) throw new Error(`${field} must be a hex colour like #5a6857`);
  return v.toLowerCase();
}

// Simple per-collection CRUD for tasks / budget / vendors / registry / tables.
function crudTools({ key, coll, noun, plural, fields, required, defaults, describe, listMap, site = false }) {
  const path = (ctx) => (site ? `sites/${ctx.wid}/${coll}` : `weddings/${ctx.wid}/${coll}`);
  const idKey = `${key.replace(/_(\w)/g, (_, c) => c.toUpperCase())}Id`; // budget_line → budgetLineId, as list_* returns
  return [
    {
      name: `add_${plural}`,
      description: `Add one or more ${plural.replace(/_/g, " ")}. ${describe}`,
      write: true,
      parameters: obj({ items: arr(obj(fields, required), `${noun}s to add`) }, ["items"]),
      label: (a) => `Add ${a.items?.length || 0} ${plural.replace(/_/g, " ")}`,
      async run({ items }, ctx) {
        if (!items?.length) throw new Error("items is empty");
        const existing = await ctx.be.listColl(path(ctx));
        const ids = [];
        const ops = items.map((it, i) => {
          for (const r of required) if (it[r] == null || it[r] === "") throw new Error(`Each ${noun} needs ${r}`);
          const id = newId();
          ids.push(id);
          return { type: "set", path: `${path(ctx)}/${id}`, data: { ...defaults(it, existing.length + i), ...pick(it, Object.keys(fields)), createdAt: Date.now() + i } };
        });
        await ctx.be.batch(ops);
        return { ok: true, ids, message: `Added ${items.length} ${items.length === 1 ? noun : plural.replace(/_/g, " ")}: ${items.map((i) => i.name || i.title || i.item).join(", ")}` };
      },
    },
    {
      name: `update_${key}`,
      description: `Change fields on an existing ${noun}. Only pass the fields to change.`,
      write: true,
      parameters: obj({ [idKey]: str(`${noun} id from list_${plural}`), ...fields }, [idKey]),
      async run(args, ctx) {
        const d = await findDoc(ctx, path(ctx), args[idKey], noun);
        const patch = pick(args, Object.keys(fields));
        if (!Object.keys(patch).length) throw new Error("Nothing to change");
        await ctx.be.updateDoc(`${path(ctx)}/${d.id}`, patch);
        return { ok: true, message: `Updated ${noun} “${d.name || d.title || d.item}”` };
      },
    },
    {
      name: `delete_${key}`,
      description: `Delete a ${noun}. The user is asked to confirm.`,
      write: true,
      confirm: true,
      parameters: obj({ [idKey]: str(`${noun} id`) }, [idKey]),
      label: async (a, ctx) => {
        const d = await ctx.be.getDoc(`${path(ctx)}/${a[idKey]}`);
        return `Delete ${noun} “${d?.name || d?.title || d?.item || a[idKey]}”`;
      },
      async run(args, ctx) {
        const d = await findDoc(ctx, path(ctx), args[idKey], noun);
        await ctx.be.deleteDoc(`${path(ctx)}/${d.id}`);
        return { ok: true, message: `Deleted ${noun} “${d.name || d.title || d.item}”` };
      },
    },
    {
      name: `list_${plural}`,
      description: `List all ${plural.replace(/_/g, " ")} with their ids.`,
      write: false,
      parameters: obj({}),
      async run(_, ctx) {
        const rows = await ctx.be.listColl(path(ctx));
        return { [plural]: rows.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt ?? 0) - (b.createdAt ?? 0)).map(listMap) };
      },
    },
  ];
}

// ── the tools ─────────────────────────────────────────────────────────────────

export const TOOLS = [
  // overview & basics
  {
    name: "get_wedding_overview",
    description: "Wedding basics, events (with ids), website settings, RSVP settings and headline counts. Call this first when you need ids or current values.",
    write: false,
    parameters: obj({}),
    async run(_, ctx) {
      const { wedding, site } = await load(ctx);
      const gd = await guestData(ctx);
      const sum = rsvpSummary({ ...gd, events: site.events || [] });
      return {
        couple: { partnerA: wedding.coupleNames?.a, partnerB: wedding.coupleNames?.b },
        date: wedding.date, location: wedding.location, currency: wedding.currency, budgetTotal: wedding.budgetTotal,
        websiteAddress: `${ctx.origin}/w/${wedding.slug}`, published: !!site.published, passwordSet: !!site.passwordHash,
        theme: site.theme, style: site.style || {},
        pages: (site.pages || []).map((p) => ({ key: p.key, title: p.title, enabled: p.enabled })),
        events: (site.events || []).map((e) => pick(e, ["id", "name", "type", "date", "start", "end", "venue", "address", "dressCode", "visibility", "notes"])),
        rsvpSettings: site.rsvp,
        counts: {
          guests: gd.guests.length, households: gd.parties.length, attending: sum.attending, pending: sum.pending, declined: sum.declined,
          tables: gd.tables.length, seated: gd.guests.filter((g) => g.tableId).length,
        },
        yourRole: wedding.roles?.[ctx.user.uid],
      };
    },
  },
  {
    name: "update_wedding_details",
    description: "Change the couple's names, wedding date, location, currency or total budget. Also updates the website.",
    write: true,
    parameters: obj({
      partnerA: str("Partner A first name"), partnerB: str("Partner B first name"), date: DATE,
      location: str("City / venue location"), currency: str("3-letter currency code, e.g. USD, LKR"), budgetTotal: num("Total budget"),
    }),
    async run(a, ctx) {
      checkDate(a.date);
      if (a.currency && !/^[A-Za-z]{3}$/.test(a.currency)) throw new Error("currency must be a 3-letter code");
      const { wedding } = await load(ctx);
      const changeNames = a.partnerA != null || a.partnerB != null;
      await updateBasics(ctx.be, ctx.wid, {
        nameA: changeNames ? a.partnerA ?? wedding.coupleNames?.a : undefined,
        nameB: changeNames ? a.partnerB ?? wedding.coupleNames?.b : undefined,
        date: a.date, location: a.location, currency: a.currency?.toUpperCase(), budgetTotal: a.budgetTotal,
      });
      return { ok: true, message: "Updated wedding details" };
    },
  },

  // guests
  {
    name: "list_guests",
    description: "List households and their guests with ids, contact details, tags, table and RSVP answers per event. Optional filters.",
    write: false,
    parameters: obj({
      search: str("Match part of a name, email or household name"),
      status: str("Only guests with this RSVP status", { enum: ["attending", "pending", "declined"] }),
      tag: str("Only guests with this tag"),
    }),
    async run({ search, status, tag }, ctx) {
      const { guests, parties, invites, tables } = await guestData(ctx);
      const inv = invitesByParty(invites);
      const tableName = Object.fromEntries(tables.map((t) => [t.id, t.name]));
      const needle = search ? normalizeName(search) : "";
      const households = parties.map((p) => {
        const invite = inv[p.id];
        const members = guests
          .filter((g) => g.partyId === p.id)
          .filter((g) => !needle || normalizeName(`${fullName(g)} ${g.email} ${p.name}`).includes(needle))
          .filter((g) => !tag || (g.tags || []).includes(tag))
          .filter((g) => !status || guestStatus(g, p, invite) === status)
          .map((g) => ({
            guestId: g.id, name: fullName(g), ...pick(g, ["email", "phone", "address", "side", "tags", "isChild", "notes"]),
            table: tableName[g.tableId] || null, seat: g.tableId ? (g.seat ?? 0) + 1 : null,
            rsvp: guestStatus(g, p, invite), answers: invite?.responses?.[g.id] || null,
          }));
        return {
          householdId: p.id, name: p.name, invitedToEventIds: p.eventIds || [], plusOneAllowed: !!p.plusOneAllowed,
          plusOne: invite?.plusOne || null, note: invite?.note || null, members,
        };
      }).filter((h) => h.members.length);
      return { households, totalGuests: guests.length };
    },
  },
  {
    name: "add_households",
    description: "Add guests to the guest list, grouped into households (a single guest is a household of one). People who live together or are invited together go in the same household. If eventIds is omitted the household is invited to every event that isn't invite-only.",
    write: true,
    parameters: obj({
      households: arr(obj({
        name: str("Household name, e.g. 'The Harts'. Omit to use the first guest's name."),
        guests: arr(obj(guestProps, ["firstName"]), "People in this household"),
        eventIds: arr(str("event id"), "Events this household is invited to"),
        plusOneAllowed: bool("Whether they may bring a plus-one"),
      }, ["guests"]), "Households to add"),
    }, ["households"]),
    label: (a) => `Add ${a.households?.length || 0} household(s)`,
    async run({ households }, ctx) {
      if (!households?.length) throw new Error("households is empty");
      const { site } = await load(ctx);
      const defaultEvents = (site.events || []).filter((e) => e.visibility !== "invited").map((e) => e.id);
      const added = [];
      for (const h of households) {
        if (!h.guests?.length) throw new Error("Each household needs at least one guest");
        const guests = h.guests.map(cleanGuest);
        if (guests.some((g) => !g.firstName)) throw new Error("Every guest needs a first name");
        const partyId = await addParty(ctx.be, ctx.wid, {
          name: h.name?.trim() || "", guests,
          eventIds: resolveEventIds(site, h.eventIds) ?? defaultEvents,
          plusOneAllowed: !!h.plusOneAllowed,
        });
        added.push({ householdId: partyId, guests: guests.map(fullName) });
      }
      const n = added.reduce((s, h) => s + h.guests.length, 0);
      return { ok: true, added, message: `Added ${n} guest${n === 1 ? "" : "s"}: ${added.flatMap((h) => h.guests).join(", ")}` };
    },
  },
  {
    name: "add_guest_to_household",
    description: "Add one more person to an existing household.",
    write: true,
    parameters: obj({ householdId: str("Household id from list_guests"), guest: obj(guestProps, ["firstName"]) }, ["householdId", "guest"]),
    async run({ householdId, guest }, ctx) {
      const p = await findDoc(ctx, `weddings/${ctx.wid}/parties`, householdId, "household");
      const g = cleanGuest(guest);
      await addGuestToParty(ctx.be, ctx.wid, p.id, g);
      return { ok: true, message: `Added ${fullName(g)} to ${p.name}` };
    },
  },
  {
    name: "update_guest",
    description: "Change a guest's details, or move them to another household (householdId). Only pass fields to change.",
    write: true,
    parameters: obj({ guestId: str("Guest id from list_guests"), ...guestProps, householdId: str("Move to this household id") }, ["guestId"]),
    async run(a, ctx) {
      const g = await findDoc(ctx, `weddings/${ctx.wid}/guests`, a.guestId, "guest");
      const patch = cleanGuest(a);
      if (a.householdId) {
        await findDoc(ctx, `weddings/${ctx.wid}/parties`, a.householdId, "household");
        patch.partyId = a.householdId;
      }
      if (!Object.keys(patch).length) throw new Error("Nothing to change");
      await updateGuest(ctx.be, ctx.wid, g.id, patch, g.partyId);
      return { ok: true, message: `Updated ${fullName({ ...g, ...patch })}` };
    },
  },
  {
    name: "delete_guests",
    description: "Remove guests from the guest list. Empty households are removed too. The user is asked to confirm.",
    write: true,
    confirm: true,
    parameters: obj({ guestIds: arr(str("guest id"), "Guests to remove") }, ["guestIds"]),
    label: async (a, ctx) => {
      const gs = await Promise.all((a.guestIds || []).map((id) => ctx.be.getDoc(`weddings/${ctx.wid}/guests/${id}`)));
      return `Remove ${gs.map((g, i) => (g ? fullName(g) : a.guestIds[i])).join(", ")} from the guest list`;
    },
    async run({ guestIds }, ctx) {
      const names = [];
      for (const id of guestIds) {
        const g = await findDoc(ctx, `weddings/${ctx.wid}/guests`, id, "guest");
        await deleteGuest(ctx.be, ctx.wid, g);
        names.push(fullName(g));
      }
      return { ok: true, message: `Removed ${names.join(", ")}` };
    },
  },
  {
    name: "update_household",
    description: "Rename a household, change which events it's invited to, or allow/disallow a plus-one.",
    write: true,
    parameters: obj({
      householdId: str("Household id from list_guests"), name: str("New household name"),
      eventIds: arr(str("event id"), "The full list of events this household is invited to"),
      plusOneAllowed: bool("Allow a plus-one"),
    }, ["householdId"]),
    async run(a, ctx) {
      const p = await findDoc(ctx, `weddings/${ctx.wid}/parties`, a.householdId, "household");
      const { site } = await load(ctx);
      const patch = pick(a, ["name", "plusOneAllowed"]);
      if (a.eventIds) patch.eventIds = resolveEventIds(site, a.eventIds);
      if (!Object.keys(patch).length) throw new Error("Nothing to change");
      await updateParty(ctx.be, ctx.wid, p.id, patch);
      return { ok: true, message: `Updated household ${patch.name || p.name}` };
    },
  },
  {
    name: "delete_household",
    description: "Delete a household and everyone in it. The user is asked to confirm.",
    write: true,
    confirm: true,
    parameters: obj({ householdId: str("Household id") }, ["householdId"]),
    label: async (a, ctx) => {
      const p = await ctx.be.getDoc(`weddings/${ctx.wid}/parties/${a.householdId}`);
      const gs = (await ctx.be.listColl(`weddings/${ctx.wid}/guests`)).filter((g) => g.partyId === a.householdId);
      return `Delete household “${p?.name || a.householdId}” and everyone in it (${gs.map(fullName).join(", ") || "no guests"})`;
    },
    async run({ householdId }, ctx) {
      const p = await findDoc(ctx, `weddings/${ctx.wid}/parties`, householdId, "household");
      await deleteParty(ctx.be, ctx.wid, p.id);
      return { ok: true, message: `Deleted household ${p.name}` };
    },
  },

  // RSVPs
  {
    name: "set_rsvp",
    description: "Record a guest's RSVP on their behalf (e.g. they replied by phone): attending yes/no per event, meal choice, dietary needs. Answers for events not mentioned are kept.",
    write: true,
    parameters: obj({
      guestId: str("Guest id from list_guests"),
      attendingAll: bool("Shortcut: true = yes to every event they're invited to, false = no to all"),
      events: arr(obj({ eventId: str("event id"), attending: bool("true = attending") }, ["eventId", "attending"]), "Per-event answers"),
      meal: str("Meal choice; must be one of the RSVP meal options"),
      dietary: str("Dietary needs"),
    }, ["guestId"]),
    async run(a, ctx) {
      const g = await findDoc(ctx, `weddings/${ctx.wid}/guests`, a.guestId, "guest");
      const p = await findDoc(ctx, `weddings/${ctx.wid}/parties`, g.partyId, "household");
      const { site } = await load(ctx);
      const invite = await ctx.be.getDoc(`sites/${ctx.wid}/invites/${p.token}`);
      if (!invite) throw new Error("This guest's invitation record is missing");
      const prev = invite.responses?.[g.id] || {};
      const events = { ...(prev.events || {}) };
      const invitedTo = p.eventIds?.length ? p.eventIds : (site.events || []).map((e) => e.id);
      if (a.attendingAll != null) for (const id of invitedTo) events[id] = a.attendingAll ? "yes" : "no";
      for (const e of a.events || []) {
        resolveEventIds(site, [e.eventId]);
        events[e.eventId] = e.attending ? "yes" : "no";
      }
      const next = { ...prev, events };
      if (a.meal != null) {
        const opts = site.rsvp?.mealOptions || [];
        const hit = opts.find((m) => m.toLowerCase() === a.meal.toLowerCase());
        if (a.meal && !hit) throw new Error(`Meal must be one of: ${opts.join(", ")}`);
        next.meal = hit || "";
      }
      if (a.dietary != null) next.dietary = a.dietary;
      await submitRsvp(ctx.be, ctx.wid, p.token, {
        responses: { ...(invite.responses || {}), [g.id]: next },
        plusOne: invite.plusOne || null, answers: invite.answers || {}, note: invite.note || "", contact: invite.contact || "",
      });
      const nameOf = (id) => site.events.find((e) => e.id === id)?.name || id;
      return { ok: true, message: `RSVP for ${fullName(g)}: ${Object.entries(events).map(([id, v]) => `${nameOf(id)} ${v === "yes" ? "✓" : "✗"}`).join(", ")}${next.meal ? ` · ${next.meal}` : ""}` };
    },
  },
  {
    name: "update_rsvp_settings",
    description: "Change RSVP settings: reply-by deadline, meal options, which questions to ask, custom questions, and whether people not on the list can RSVP.",
    write: true,
    parameters: obj({
      deadline: str("Reply-by date YYYY-MM-DD, or empty to clear"),
      askMeal: bool("Ask guests to choose a meal"),
      mealOptions: arr(str("meal"), "The full list of meal options"),
      askDietary: bool("Ask about dietary needs"),
      askSong: bool("Ask for a song request"),
      allowOpenRsvp: bool("Let people who aren't on the list send an RSVP"),
      addQuestions: arr(obj({ label: str("Question text"), type: str("Answer type", { enum: ["text", "yesno"] }) }, ["label"]), "Custom questions to add"),
      removeQuestionIds: arr(str("question id"), "Custom questions to remove (ids from get_wedding_overview)"),
    }),
    async run(a, ctx) {
      checkDate(a.deadline, "deadline");
      const { site } = await load(ctx);
      const rsvp = { ...(site.rsvp || {}), ...pick(a, ["deadline", "askMeal", "mealOptions", "askDietary", "askSong", "allowOpenRsvp"]) };
      let questions = rsvp.questions || [];
      if (a.removeQuestionIds?.length) questions = questions.filter((q) => !a.removeQuestionIds.includes(q.id));
      for (const q of a.addQuestions || []) questions = [...questions, { id: newId(8), label: q.label, type: q.type || "text" }];
      rsvp.questions = questions;
      await ctx.be.updateDoc(`sites/${ctx.wid}`, { rsvp, updatedAt: Date.now() });
      return { ok: true, message: "Updated RSVP settings" };
    },
  },

  // events
  {
    name: "add_event",
    description: "Add an event to the schedule (ceremony, reception, mehndi, brunch…). Leave unknown fields out rather than guessing.",
    write: true,
    parameters: obj(eventProps, ["name"]),
    async run(a, ctx) {
      checkDate(a.date);
      checkTime(a.start, "start");
      checkTime(a.end, "end");
      const { wedding } = await load(ctx);
      const ev = {
        id: newId(10), name: a.name.trim(), type: a.type || (EVENT_TYPES.includes(a.name) ? a.name : "Other"),
        date: a.date || wedding.date || "", start: a.start || "", end: a.end || "", venue: a.venue || "", address: a.address || "",
        dressCode: a.dressCode || "", notes: a.notes || "", visibility: a.visibility || "all",
      };
      await saveEvent(ctx.be, ctx.wid, ev);
      return { ok: true, eventId: ev.id, message: `Added event ${ev.name}` };
    },
  },
  {
    name: "update_event",
    description: "Change an existing event. Only pass fields to change.",
    write: true,
    parameters: obj({ eventId: str("Event id from get_wedding_overview"), ...eventProps }, ["eventId"]),
    async run(a, ctx) {
      checkDate(a.date);
      checkTime(a.start, "start");
      checkTime(a.end, "end");
      const { site } = await load(ctx);
      const ev = (site.events || []).find((e) => e.id === a.eventId);
      if (!ev) throw new Error(`No event with id ${a.eventId}`);
      const patch = pick(a, Object.keys(eventProps));
      await saveEvent(ctx.be, ctx.wid, { ...ev, ...patch });
      return { ok: true, message: `Updated ${patch.name || ev.name}` };
    },
  },
  {
    name: "delete_event",
    description: "Delete an event from the schedule. The user is asked to confirm.",
    write: true,
    confirm: true,
    parameters: obj({ eventId: str("Event id") }, ["eventId"]),
    label: async (a, ctx) => {
      const { site } = await load(ctx);
      const ev = (site.events || []).find((e) => e.id === a.eventId);
      return `Delete the event “${ev?.name || a.eventId}”${ev?.date ? ` on ${ev.date}` : ""}`;
    },
    async run({ eventId }, ctx) {
      const { site } = await load(ctx);
      const ev = (site.events || []).find((e) => e.id === eventId);
      if (!ev) throw new Error(`No event with id ${eventId}`);
      await deleteEvent(ctx.be, ctx.wid, eventId);
      return { ok: true, message: `Deleted event ${ev.name}` };
    },
  },

  // website
  {
    name: "get_website_content",
    description: "The website's text content and lists (Q&A, story timeline, hotels, wedding party, registry links), with item ids.",
    write: false,
    parameters: obj({}),
    async run(_, ctx) {
      const { site } = await load(ctx);
      const c = site.content || {};
      const out = {};
      for (const [k, path] of Object.entries(CONTENT_FIELDS)) out[k] = path.split(".").reduce((o, x) => o?.[x], c);
      for (const [k, def] of Object.entries(LISTS)) {
        out[k] = (def.path.split(".").reduce((o, x) => o?.[x], c) || []).map((it) => ({ id: it.id, ...pick(it, Object.keys(def.fields)) }));
      }
      return out;
    },
  },
  {
    name: "update_website",
    description: `Change the website's look, pages and text. Themes: ${Object.keys(THEMES).join(", ")}. Page keys: ${PAGE_DEFS.map((p) => p.key).join(", ")} ('home' can't be turned off). Only pass what should change.`,
    write: true,
    parameters: obj({
      theme: str("Theme", { enum: Object.keys(THEMES) }),
      accentColor: str("Hex colour like #5a6857"),
      backgroundColor: str("Hex colour"),
      textColor: str("Hex colour"),
      headingFont: str("Font name, e.g. Playfair Display"),
      bodyFont: str("Font name, e.g. Lora"),
      resetStyle: bool("Drop custom colours/fonts and use the theme's defaults"),
      pages: arr(obj({ key: str("Page key", { enum: PAGE_DEFS.map((p) => p.key) }), enabled: bool("Show the page"), title: str("Menu title") }, ["key"]), "Pages to change"),
      pageOrder: arr(str("page key"), "New order of page keys; 'home' stays first"),
      ...Object.fromEntries(Object.keys(CONTENT_FIELDS).map((k) => [k, k.startsWith("show") || k.startsWith("allow") || k.startsWith("require") ? bool(k) : str(k)])),
    }),
    async run(a, ctx) {
      const { site } = await load(ctx);
      const patch = {};
      const changed = [];
      if (a.theme) {
        if (!THEMES[a.theme]) throw new Error(`Unknown theme ${a.theme}`);
        patch.theme = a.theme;
        changed.push(`theme → ${THEMES[a.theme].name}`);
      }
      const style = a.resetStyle || a.theme ? {} : { ...(site.style || {}) };
      const setStyle = (k, v) => {
        if (v !== undefined) {
          style[k] = v;
          changed.push(k);
        }
      };
      setStyle("accent", color(a.accentColor, "accentColor"));
      setStyle("bg", color(a.backgroundColor, "backgroundColor"));
      setStyle("text", color(a.textColor, "textColor"));
      setStyle("heading", fontByName(a.headingFont));
      setStyle("body", fontByName(a.bodyFont));
      if (a.resetStyle || a.theme || Object.keys(style).length !== Object.keys(site.style || {}).length || changed.length) patch.style = style;

      let pages = [...(site.pages || [])];
      for (const p of a.pages || []) {
        const i = pages.findIndex((x) => x.key === p.key);
        if (i < 0) throw new Error(`Unknown page ${p.key}`);
        if (p.key === "home" && p.enabled === false) throw new Error("The welcome page can't be turned off");
        pages[i] = { ...pages[i], ...pick(p, ["enabled", "title"]) };
        changed.push(`page ${p.key}`);
      }
      if (a.pageOrder?.length) {
        const order = ["home", ...a.pageOrder.filter((k) => k !== "home")];
        pages = [...order.map((k) => pages.find((p) => p.key === k)).filter(Boolean), ...pages.filter((p) => !order.includes(p.key))];
        changed.push("page order");
      }
      if (a.pages?.length || a.pageOrder?.length) patch.pages = pages;

      for (const [k, path] of Object.entries(CONTENT_FIELDS)) {
        if (a[k] !== undefined) {
          patch[`content.${path}`] = a[k];
          changed.push(k);
        }
      }
      if (!Object.keys(patch).length) throw new Error("Nothing to change");
      await ctx.be.updateDoc(`sites/${ctx.wid}`, { ...patch, updatedAt: Date.now() });
      return { ok: true, message: `Updated website: ${changed.join(", ")}` };
    },
  },
  {
    name: "edit_website_list",
    description: "Add, change or remove items in one of the website's lists: faq (q, a), timeline (when, title, text), hotels (name, address, url, code, notes), party (name, role, bio), registry_links (name, url). Get item ids from get_website_content.",
    write: true,
    parameters: obj({
      list: str("Which list", { enum: Object.keys(LISTS) }),
      add: arr({ type: "object", description: "New item with that list's fields" }, "Items to add (appended)"),
      update: arr({ type: "object", description: "Item with id plus fields to change" }, "Items to change"),
      removeIds: arr(str("item id"), "Items to remove"),
      replaceAll: arr({ type: "object", description: "Item" }, "Replace the whole list with these items"),
    }, ["list"]),
    async run(a, ctx) {
      const def = LISTS[a.list];
      if (!def) throw new Error(`list must be one of ${Object.keys(LISTS).join(", ")}`);
      const { site } = await load(ctx);
      const fields = Object.keys(def.fields);
      const clean = (it) => ({ id: newId(8), ...Object.fromEntries(fields.map((f) => [f, String(it?.[f] ?? "")])) });
      let items = a.replaceAll ? a.replaceAll.map(clean) : [...(def.path.split(".").reduce((o, x) => o?.[x], site.content || {}) || [])];
      for (const u of a.update || []) {
        const i = items.findIndex((x) => x.id === u.id);
        if (i < 0) throw new Error(`No ${def.label} with id ${u.id}`);
        items[i] = { ...items[i], ...pick(u, fields) };
      }
      if (a.removeIds?.length) {
        const missing = a.removeIds.filter((id) => !items.some((x) => x.id === id));
        if (missing.length) throw new Error(`No ${def.label} with id ${missing.join(", ")}`);
        items = items.filter((x) => !a.removeIds.includes(x.id));
      }
      for (const it of a.add || []) items.push(clean(it));
      await ctx.be.updateDoc(`sites/${ctx.wid}`, { [`content.${def.path}`]: items, updatedAt: Date.now() });
      const parts = [a.add?.length && `added ${a.add.length}`, a.update?.length && `changed ${a.update.length}`, a.removeIds?.length && `removed ${a.removeIds.length}`, a.replaceAll && `replaced with ${a.replaceAll.length}`].filter(Boolean);
      return { ok: true, message: `${def.label[0].toUpperCase() + def.label.slice(1)}s: ${parts.join(", ")}` };
    },
  },
  {
    name: "publish_website",
    description: "Publish (make public) or unpublish the website.",
    write: true,
    parameters: obj({ published: bool("true to publish, false to hide") }, ["published"]),
    async run({ published }, ctx) {
      await ctx.be.updateDoc(`sites/${ctx.wid}`, { published: !!published, updatedAt: Date.now() });
      return { ok: true, message: published ? "Website published" : "Website unpublished" };
    },
  },
  {
    name: "set_website_password",
    description: "Set a password guests must enter to see the website, or pass an empty string to remove it.",
    write: true,
    parameters: obj({ password: str("The password, or empty string to remove") }, ["password"]),
    async run({ password }, ctx) {
      await setSitePassword(ctx.be, ctx.wid, password || "");
      return { ok: true, message: password ? "Website password set" : "Website password removed" };
    },
  },
  {
    name: "change_website_address",
    description: "Change the website address (the part after /w/). Lowercase letters, numbers and dashes.",
    write: true,
    parameters: obj({ address: str("New address, e.g. shehani-and-asitha-2026") }, ["address"]),
    async run({ address }, ctx) {
      const { wedding } = await load(ctx);
      const slug = await changeSlug(ctx.be, ctx.wid, wedding.slug, address);
      return { ok: true, message: `Website is now at ${ctx.origin}/w/${slug}` };
    },
  },

  // seating
  {
    name: "list_tables",
    description: "Seating tables with ids, shape, seat count and who is seated where.",
    write: false,
    parameters: obj({}),
    async run(_, ctx) {
      const { guests, tables } = await guestData(ctx);
      return {
        tables: tables.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)).map((t) => ({
          tableId: t.id, name: t.name, shape: t.shape, seats: t.seats,
          seated: guests.filter((g) => g.tableId === t.id).sort((a, b) => a.seat - b.seat).map((g) => ({ guestId: g.id, name: fullName(g), seat: g.seat + 1 })),
        })),
        unseatedGuests: guests.filter((g) => !g.tableId).map((g) => ({ guestId: g.id, name: fullName(g) })),
      };
    },
  },
  {
    name: "add_tables",
    description: `Add seating tables. Shapes: ${Object.keys(TABLE_SHAPES).join(", ")}.`,
    write: true,
    parameters: obj({
      tables: arr(obj({ name: str("Table name, e.g. 'Table 1' or 'Head table'"), shape: str("Shape", { enum: Object.keys(TABLE_SHAPES) }), seats: int("Number of seats (1-30)") }, ["name"]), "Tables to add"),
    }, ["tables"]),
    async run({ tables }, ctx) {
      const existing = await ctx.be.listColl(`weddings/${ctx.wid}/tables`);
      const ops = tables.map((t, i) => {
        const shape = TABLE_SHAPES[t.shape] ? t.shape : "round";
        const seats = Math.max(1, Math.min(30, Number(t.seats) || TABLE_SHAPES[shape].defaultSeats));
        const n = existing.length + i;
        return { type: "set", path: `weddings/${ctx.wid}/tables/${newId()}`, data: { name: t.name, shape, seats, x: 60 + (n % 5) * 300, y: 60 + Math.floor(n / 5) * 280, createdAt: Date.now() + i } };
      });
      await ctx.be.batch(ops);
      return { ok: true, message: `Added ${tables.length} table${tables.length === 1 ? "" : "s"}: ${tables.map((t) => t.name).join(", ")}` };
    },
  },
  {
    name: "update_table",
    description: "Rename a table, change its shape or seat count. Guests in seats that no longer exist are unseated.",
    write: true,
    parameters: obj({ tableId: str("Table id"), name: str("Name"), shape: str("Shape", { enum: Object.keys(TABLE_SHAPES) }), seats: int("Seats (1-30)") }, ["tableId"]),
    async run(a, ctx) {
      const t = await findDoc(ctx, `weddings/${ctx.wid}/tables`, a.tableId, "table");
      const patch = pick(a, ["name", "shape"]);
      const ops = [];
      if (a.seats != null) {
        patch.seats = Math.max(1, Math.min(30, Number(a.seats)));
        const bumped = (await ctx.be.listColl(`weddings/${ctx.wid}/guests`)).filter((g) => g.tableId === t.id && g.seat >= patch.seats);
        for (const g of bumped) ops.push({ type: "update", path: `weddings/${ctx.wid}/guests/${g.id}`, data: { tableId: null, seat: null } });
      }
      await ctx.be.batch([{ type: "update", path: `weddings/${ctx.wid}/tables/${t.id}`, data: patch }, ...ops]);
      return { ok: true, message: `Updated ${patch.name || t.name}${ops.length ? ` (unseated ${ops.length})` : ""}` };
    },
  },
  {
    name: "delete_table",
    description: "Delete a table; its guests become unseated. The user is asked to confirm.",
    write: true,
    confirm: true,
    parameters: obj({ tableId: str("Table id") }, ["tableId"]),
    label: async (a, ctx) => {
      const t = await ctx.be.getDoc(`weddings/${ctx.wid}/tables/${a.tableId}`);
      const n = (await ctx.be.listColl(`weddings/${ctx.wid}/guests`)).filter((g) => g.tableId === a.tableId).length;
      return `Delete table “${t?.name || a.tableId}”${n ? ` (${n} guest${n === 1 ? "" : "s"} will be unseated)` : ""}`;
    },
    async run({ tableId }, ctx) {
      const t = await findDoc(ctx, `weddings/${ctx.wid}/tables`, tableId, "table");
      const seated = (await ctx.be.listColl(`weddings/${ctx.wid}/guests`)).filter((g) => g.tableId === t.id);
      await ctx.be.batch([
        ...seated.map((g) => ({ type: "update", path: `weddings/${ctx.wid}/guests/${g.id}`, data: { tableId: null, seat: null } })),
        { type: "delete", path: `weddings/${ctx.wid}/tables/${t.id}` },
      ]);
      return { ok: true, message: `Deleted ${t.name}` };
    },
  },
  {
    name: "seat_guests",
    description: "Put guests at tables. Seat numbers start at 1; omit to take the next free seat. Moving a guest who is already seated is fine.",
    write: true,
    parameters: obj({
      assignments: arr(obj({ guestId: str("Guest id"), tableId: str("Table id"), seat: int("Seat number from 1 (optional)") }, ["guestId", "tableId"]), "Who goes where"),
    }, ["assignments"]),
    async run({ assignments }, ctx) {
      const { guests, tables } = await guestData(ctx);
      const byId = Object.fromEntries(guests.map((g) => [g.id, { ...g }]));
      const done = [];
      for (const as of assignments) {
        const g = byId[as.guestId];
        const t = tables.find((x) => x.id === as.tableId);
        if (!g) throw new Error(`No guest with id ${as.guestId}`);
        if (!t) throw new Error(`No table with id ${as.tableId}`);
        const taken = new Set(Object.values(byId).filter((x) => x.tableId === t.id && x.id !== g.id).map((x) => x.seat));
        let seat = as.seat != null ? as.seat - 1 : -1;
        if (seat >= 0) {
          if (seat >= t.seats) throw new Error(`${t.name} only has ${t.seats} seats`);
          if (taken.has(seat)) throw new Error(`Seat ${as.seat} at ${t.name} is taken by ${fullName(Object.values(byId).find((x) => x.tableId === t.id && x.seat === seat))}`);
        } else {
          for (let i = 0; i < t.seats; i++) if (!taken.has(i)) { seat = i; break; }
          if (seat < 0) throw new Error(`${t.name} is full`);
        }
        g.tableId = t.id;
        g.seat = seat;
        done.push(`${fullName(g)} → ${t.name}`);
      }
      await ctx.be.batch(assignments.map((as) => ({ type: "update", path: `weddings/${ctx.wid}/guests/${as.guestId}`, data: { tableId: byId[as.guestId].tableId, seat: byId[as.guestId].seat } })));
      return { ok: true, message: `Seated ${done.join(", ")}` };
    },
  },
  {
    name: "unseat_guests",
    description: "Take guests out of their seats.",
    write: true,
    parameters: obj({ guestIds: arr(str("guest id"), "Guests to unseat") }, ["guestIds"]),
    async run({ guestIds }, ctx) {
      for (const id of guestIds) await findDoc(ctx, `weddings/${ctx.wid}/guests`, id, "guest");
      await ctx.be.batch(guestIds.map((id) => ({ type: "update", path: `weddings/${ctx.wid}/guests/${id}`, data: { tableId: null, seat: null } })));
      return { ok: true, message: `Unseated ${guestIds.length} guest${guestIds.length === 1 ? "" : "s"}` };
    },
  },
  {
    name: "auto_seat",
    description: "Seat everyone who isn't seated yet, keeping households together. Skips guests who declined.",
    write: true,
    parameters: obj({}),
    async run(_, ctx) {
      const { guests, parties, invites, tables } = await guestData(ctx);
      if (!tables.length) throw new Error("There are no tables yet. Add tables first.");
      const pById = Object.fromEntries(parties.map((p) => [p.id, p]));
      const inv = invitesByParty(invites);
      const moves = autoSeat({ guests, tables, skip: (g) => guestStatus(g, pById[g.partyId], inv[g.partyId]) === "declined" });
      if (moves.length) await ctx.be.batch(moves.map((m) => ({ type: "update", path: `weddings/${ctx.wid}/guests/${m.guestId}`, data: { tableId: m.tableId, seat: m.seat } })));
      const left = guests.filter((g) => !g.tableId).length - moves.length;
      return { ok: true, message: `Seated ${moves.length} guest${moves.length === 1 ? "" : "s"}${left > 0 ? ` (${left} still need a seat or declined)` : ""}` };
    },
  },

  // checklist, budget, vendors, registry
  ...crudTools({
    key: "task", coll: "tasks", noun: "task", plural: "tasks",
    describe: "monthsBefore groups it on the checklist timeline (0 = wedding month).",
    fields: { title: str("Task"), category: str("Category"), due: DATE, monthsBefore: int("Months before the wedding (0-12)"), done: bool("Completed") },
    required: ["title"],
    defaults: (it, order) => ({ category: "Custom", due: "", monthsBefore: 0, done: false, order }),
    listMap: (t) => ({ taskId: t.id, ...pick(t, ["title", "category", "due", "monthsBefore", "done"]) }),
  }),
  ...crudTools({
    key: "budget_line", coll: "budget", noun: "budget line", plural: "budget_lines",
    describe: "Amounts are in the wedding's currency.",
    fields: { item: str("What it's for"), category: str("Category"), estimated: num("Estimated cost"), actual: num("Actual cost"), paid: num("Amount paid so far") },
    required: ["item"],
    defaults: (it, order) => ({ category: it.item, estimated: 0, actual: 0, paid: 0, order }),
    listMap: (b) => ({ budgetLineId: b.id, ...pick(b, ["item", "category", "estimated", "actual", "paid"]) }),
  }),
  ...crudTools({
    key: "vendor", coll: "vendors", noun: "vendor", plural: "vendors",
    describe: `Categories: ${VENDOR_CATEGORIES.join(", ")}. Status: Researching, Contacted, Booked, Paid in full.`,
    fields: {
      name: str("Business name"), category: str("Category", { enum: VENDOR_CATEGORIES }),
      status: str("Status", { enum: ["Researching", "Contacted", "Booked", "Paid in full"] }),
      contact: str("Contact person"), email: str("Email"), phone: str("Phone"), website: str("Website"),
      cost: num("Total cost"), deposit: num("Deposit"), notes: str("Notes"),
    },
    required: ["name"],
    defaults: () => ({ category: "Other", status: "Researching", contact: "", email: "", phone: "", website: "", cost: 0, deposit: 0, notes: "" }),
    listMap: (v) => ({ vendorId: v.id, ...pick(v, ["name", "category", "status", "contact", "email", "phone", "website", "cost", "deposit", "notes"]) }),
  }),
  ...crudTools({
    key: "registry_item", coll: "registry", noun: "registry item", plural: "registry_items", site: true,
    describe: "kind 'gift' (url, price, qty) or 'fund' (goal, payLink for sending money).",
    fields: {
      kind: str("gift or fund", { enum: ["gift", "fund"] }), name: str("Name"), description: str("Description"),
      url: str("Product link (gifts)"), price: num("Price (gifts)"), qty: int("Quantity wanted (gifts)"),
      goal: num("Goal amount (funds)"), payLink: str("Where to send money (funds)"), image: str("Image URL"),
    },
    required: ["name"],
    defaults: (it, order) => ({ kind: "gift", description: "", image: "", url: "", price: 0, qty: 1, goal: 0, payLink: "", claims: [], claimed: 0, raised: 0, order }),
    listMap: (r) => ({ registryItemId: r.id, ...pick(r, ["kind", "name", "url", "price", "qty", "claimed", "goal", "raised", "payLink"]), claims: (r.claims || []).map((c) => pick(c, ["name", "qty", "amount", "message"])) }),
  }),

  // collaborators
  {
    name: "get_collaborator_invite_link",
    description: "The link to invite someone to help plan (they join as an editor), plus who's on the team.",
    write: false,
    parameters: obj({}),
    async run(_, ctx) {
      const { wedding } = await load(ctx);
      return {
        link: joinLink(ctx.origin, ctx.wid, wedding.inviteCode),
        team: (wedding.members || []).map((uid) => ({ name: wedding.memberInfo?.[uid]?.name, email: wedding.memberInfo?.[uid]?.email, role: wedding.roles?.[uid] })),
      };
    },
  },
];

/** Tools available to someone with this role. Viewers only get read tools. */
export function toolsFor(role) {
  const canWrite = role === "owner" || role === "editor";
  return TOOLS.filter((t) => canWrite || !t.write);
}
