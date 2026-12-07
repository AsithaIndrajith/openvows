import { describe, expect, it } from "vitest";
import { autoSeat, freeSeat, guestStatus, rsvpSummary, seatPositions, tableSize } from "../src/lib/stats.js";

const events = [{ id: "cer" }, { id: "rec" }];
const parties = [
  { id: "p1", eventIds: ["cer", "rec"] },
  { id: "p2", eventIds: ["rec"] },
  { id: "p3", eventIds: ["cer", "rec"], plusOneAllowed: true },
];
const guests = [
  { id: "a", partyId: "p1" },
  { id: "b", partyId: "p1" },
  { id: "c", partyId: "p2" },
  { id: "d", partyId: "p3" },
];
const invites = [
  { partyId: "p1", responses: { a: { events: { cer: "yes", rec: "yes" }, meal: "Fish" }, b: { events: { cer: "no", rec: "no" } } } },
  { partyId: "p2", responses: {} },
  { partyId: "p3", responses: { d: { events: { cer: "yes", rec: "no" }, meal: "Chicken" } }, plusOne: { name: "Zed", events: { cer: "yes" }, meal: "Veg" } },
];

describe("RSVP status", () => {
  it("is attending with any yes, declined with all no, else pending", () => {
    expect(guestStatus(guests[0], parties[0], invites[0])).toBe("attending");
    expect(guestStatus(guests[1], parties[0], invites[0])).toBe("declined");
    expect(guestStatus(guests[2], parties[1], invites[1])).toBe("pending");
  });

  it("partly-answered with no yes is still pending", () => {
    expect(guestStatus({ id: "x" }, { eventIds: ["cer", "rec"] }, { responses: { x: { events: { cer: "no" } } } })).toBe("pending");
  });

  it("summarises totals, per-event counts, meals and plus-ones", () => {
    const s = rsvpSummary({ guests, parties, invites, events });
    expect(s).toMatchObject({ total: 5, attending: 3, declined: 1, pending: 1, plusOnes: 1 });
    expect(s.byEvent.cer).toMatchObject({ invited: 4, yes: 3, no: 1, pending: 0 });
    expect(s.byEvent.rec).toMatchObject({ invited: 4, yes: 1, no: 2, pending: 1 });
    expect(s.meals).toEqual({ Fish: 1, Chicken: 1, Veg: 1 });
  });
});

describe("seating", () => {
  it("places one seat per chair for every shape", () => {
    for (const shape of ["round", "rect", "long", "square"]) {
      for (const seats of [1, 4, 7, 10, 13]) {
        const t = { shape, seats };
        const pts = seatPositions(t);
        expect(pts).toHaveLength(seats);
        const { w, h } = tableSize(t);
        for (const p of pts) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(w);
          expect(p.y).toBeLessThanOrEqual(h);
        }
      }
    }
  });

  it("finds the first empty seat", () => {
    const t = { id: "t", seats: 3 };
    expect(freeSeat(t, [{ tableId: "t", seat: 0 }, { tableId: "t", seat: 2 }])).toBe(1);
    expect(freeSeat(t, [0, 1, 2].map((seat) => ({ tableId: "t", seat })))).toBe(-1);
  });

  it("keeps households together and skips declined guests", () => {
    const tables = [{ id: "t1", seats: 3 }, { id: "t2", seats: 4 }];
    const gs = [
      { id: "g1", partyId: "A" }, { id: "g2", partyId: "A" }, { id: "g3", partyId: "A" }, { id: "g4", partyId: "A" },
      { id: "g5", partyId: "B" }, { id: "g6", partyId: "B" },
      { id: "g7", partyId: "C" }, { id: "nope", partyId: "D" },
    ];
    const moves = autoSeat({ guests: gs, tables, skip: (g) => g.id === "nope" });
    const at = Object.fromEntries(moves.map((m) => [m.guestId, m.tableId]));
    expect(["g1", "g2", "g3", "g4"].every((id) => at[id] === "t2")).toBe(true);
    expect(at.g5).toBe(at.g6);
    expect(at.nope).toBeUndefined();
    expect(moves).toHaveLength(7);
    const seatsT1 = moves.filter((m) => m.tableId === "t1").map((m) => m.seat);
    expect(new Set(seatsT1).size).toBe(seatsT1.length);
  });

  it("never double-books an already-taken seat", () => {
    const tables = [{ id: "t1", seats: 2 }];
    const gs = [{ id: "s", partyId: "S", tableId: "t1", seat: 0 }, { id: "n1", partyId: "N" }, { id: "n2", partyId: "M" }];
    const moves = autoSeat({ guests: gs, tables });
    expect(moves).toEqual([{ guestId: "n1", tableId: "t1", seat: 1 }]);
  });
});
