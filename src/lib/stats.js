// stats.js: RSVP tallies and seating geometry. Pure functions, unit-tested.

import { fullName } from "./util.js";

/** Index invites by partyId for quick joins against the guest list. */
export function invitesByParty(invites) {
  const out = {};
  for (const inv of invites) if (inv.partyId) out[inv.partyId] = inv;
  return out;
}

/**
 * One guest's RSVP status across the events their party is invited to.
 * attending: said yes to at least one; declined: said no to everything;
 * pending: hasn't answered at least one event and said yes to none.
 */
export function guestStatus(guest, party, invite) {
  const eventIds = party?.eventIds || [];
  const answers = invite?.responses?.[guest.id]?.events || {};
  const vals = eventIds.map((e) => answers[e]);
  if (!eventIds.length) {
    const any = Object.values(answers);
    if (any.includes("yes")) return "attending";
    if (any.length && any.every((v) => v === "no")) return "declined";
    return "pending";
  }
  if (vals.includes("yes")) return "attending";
  if (vals.length && vals.every((v) => v === "no")) return "declined";
  return "pending";
}

export function eventStatus(guest, eventId, invite) {
  return invite?.responses?.[guest.id]?.events?.[eventId] || "pending";
}

/**
 * Summaries for the dashboard and RSVP page.
 * Returns { total, attending, declined, pending, plusOnes, byEvent: {id: {invited, yes, no, pending, meals}}, meals }
 */
export function rsvpSummary({ guests, parties, invites, events }) {
  const partyById = Object.fromEntries(parties.map((p) => [p.id, p]));
  const inv = invitesByParty(invites);
  const out = { total: guests.length, attending: 0, declined: 0, pending: 0, plusOnes: 0, byEvent: {}, meals: {} };
  for (const e of events) out.byEvent[e.id] = { invited: 0, yes: 0, no: 0, pending: 0, meals: {} };

  for (const g of guests) {
    const party = partyById[g.partyId];
    const invite = inv[g.partyId];
    out[guestStatus(g, party, invite)]++;
    const resp = invite?.responses?.[g.id];
    const invitedTo = party?.eventIds?.length ? party.eventIds : events.map((e) => e.id);
    for (const eid of invitedTo) {
      const b = out.byEvent[eid];
      if (!b) continue;
      b.invited++;
      const v = resp?.events?.[eid];
      if (v === "yes") {
        b.yes++;
        if (resp.meal) b.meals[resp.meal] = (b.meals[resp.meal] || 0) + 1;
      } else if (v === "no") b.no++;
      else b.pending++;
    }
    if (resp?.meal && Object.values(resp.events || {}).includes("yes")) out.meals[resp.meal] = (out.meals[resp.meal] || 0) + 1;
  }

  for (const invite of invites) {
    const p1 = invite.plusOne;
    if (p1?.name && Object.values(p1.events || {}).includes("yes")) {
      out.plusOnes++;
      out.attending++;
      out.total++;
      for (const [eid, v] of Object.entries(p1.events || {})) {
        const b = out.byEvent[eid];
        if (!b) continue;
        b.invited++;
        if (v === "yes") {
          b.yes++;
          if (p1.meal) b.meals[p1.meal] = (b.meals[p1.meal] || 0) + 1;
        }
      }
      if (p1.meal) out.meals[p1.meal] = (out.meals[p1.meal] || 0) + 1;
    }
  }
  return out;
}

// ── seating ───────────────────────────────────────────────────────────────────

export const TABLE_SHAPES = {
  round: { label: "Round", defaultSeats: 8 },
  rect: { label: "Rectangle", defaultSeats: 8 },
  long: { label: "Banquet", defaultSeats: 12 },
  square: { label: "Square", defaultSeats: 4 },
};

/** Size of a table's footprint (px) on the floor plan, seats included. */
export function tableSize(table) {
  const n = Math.max(1, table.seats || 1);
  if (table.shape === "round") {
    const r = Math.max(42, n * 7.5);
    return { w: r * 2 + 56, h: r * 2 + 56, r };
  }
  if (table.shape === "square") {
    const side = Math.max(80, Math.ceil(n / 4) * 46);
    return { w: side + 56, h: side + 56, tw: side, th: side };
  }
  if (table.shape === "long") {
    const tw = Math.max(120, Math.ceil(n / 2) * 44);
    return { w: tw + 56, h: 70 + 56, tw, th: 70 };
  }
  const tw = Math.max(110, Math.ceil(Math.max(n - 2, 2) / 2) * 44);
  return { w: tw + 56 + 40, h: 90 + 56, tw, th: 90 };
}

/** Seat centre points relative to the table footprint's top-left corner. */
export function seatPositions(table) {
  const n = Math.max(0, table.seats || 0);
  const size = tableSize(table);
  const cx = size.w / 2;
  const cy = size.h / 2;
  const pts = [];
  if (table.shape === "round") {
    const rr = size.r + 18;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
    }
    return pts;
  }
  if (table.shape === "square") {
    const per = Math.ceil(n / 4);
    const half = size.tw / 2;
    const sides = [
      (t) => ({ x: cx - half + t * size.tw, y: cy - half - 18 }),
      (t) => ({ x: cx + half + 18, y: cy - half + t * size.tw }),
      (t) => ({ x: cx + half - t * size.tw, y: cy + half + 18 }),
      (t) => ({ x: cx - half - 18, y: cy + half - t * size.tw }),
    ];
    for (let i = 0; i < n; i++) {
      const side = Math.floor(i / per);
      const k = i % per;
      pts.push(sides[side % 4]((k + 0.5) / per));
    }
    return pts;
  }
  const ends = table.shape === "rect" && n >= 4 ? 2 : 0;
  const sideSeats = n - ends;
  const top = Math.ceil(sideSeats / 2);
  const bottom = sideSeats - top;
  const left = cx - size.tw / 2;
  for (let i = 0; i < top; i++) pts.push({ x: left + ((i + 0.5) / top) * size.tw, y: cy - size.th / 2 - 18 });
  if (ends) pts.push({ x: cx + size.tw / 2 + 18, y: cy });
  for (let i = bottom - 1; i >= 0; i--) pts.push({ x: left + ((i + 0.5) / bottom) * size.tw, y: cy + size.th / 2 + 18 });
  if (ends) pts.push({ x: cx - size.tw / 2 - 18, y: cy });
  return pts;
}

/** First empty seat index at a table, or -1 if it's full. */
export function freeSeat(table, guests) {
  const taken = new Set(guests.filter((g) => g.tableId === table.id && g.seat != null).map((g) => g.seat));
  for (let i = 0; i < (table.seats || 0); i++) if (!taken.has(i)) return i;
  return -1;
}

/**
 * Seat everyone who isn't seated yet, keeping households together: biggest
 * parties first, each into the first table with room for the whole party.
 * Parties that fit nowhere whole are split across tables with free seats.
 * Declined guests are skipped. Returns [{ guestId, tableId, seat }].
 */
export function autoSeat({ guests, tables, skip = () => false }) {
  const seats = new Map(
    tables.map((t) => [
      t.id,
      new Set(guests.filter((g) => g.tableId === t.id && g.seat != null).map((g) => g.seat)),
    ])
  );
  const free = (t) => (t.seats || 0) - seats.get(t.id).size;
  const take = (t) => {
    const used = seats.get(t.id);
    for (let i = 0; i < t.seats; i++)
      if (!used.has(i)) {
        used.add(i);
        return i;
      }
    return -1;
  };
  const unseated = guests.filter((g) => !g.tableId && !skip(g));
  const parties = Object.values(
    unseated.reduce((acc, g) => {
      (acc[g.partyId || g.id] ||= []).push(g);
      return acc;
    }, {})
  ).sort((a, b) => b.length - a.length);

  const moves = [];
  for (const party of parties) {
    let table = tables.find((t) => free(t) >= party.length);
    if (table) {
      for (const g of party) moves.push({ guestId: g.id, tableId: table.id, seat: take(table) });
      continue;
    }
    for (const g of party) {
      table = tables.find((t) => free(t) > 0);
      if (!table) break;
      moves.push({ guestId: g.id, tableId: table.id, seat: take(table) });
    }
  }
  return moves;
}

export function seatingRows(guests, tables) {
  const tableName = Object.fromEntries(tables.map((t) => [t.id, t.name]));
  return guests
    .filter((g) => g.tableId)
    .map((g) => ({ name: fullName(g), table: tableName[g.tableId] || "", seat: (g.seat ?? 0) + 1 }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
