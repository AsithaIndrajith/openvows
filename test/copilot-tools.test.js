import { beforeEach, describe, expect, it } from "vitest";
import { localBackend } from "../src/lib/backend.js";
import { createWedding, findInvitation, getInvite } from "../src/lib/api.js";
import { TOOLS, toolsFor } from "../src/lib/copilot/tools.js";

const alice = { uid: "alice", displayName: "Alice", email: "alice@x.com" };
const T = Object.fromEntries(TOOLS.map((t) => [t.name, t]));
let ctx;
const run = (name, args = {}) => T[name].run(args, ctx);

beforeEach(async () => {
  const be = localBackend({ user: alice });
  const wid = await createWedding(be, alice, { nameA: "Shehani", nameB: "Asitha", date: "2026-12-11", location: "Homagama" });
  ctx = { be, wid, user: alice, origin: "https://openvows.web.app" };
});

async function withEvents() {
  const cer = (await run("add_event", { name: "Ceremony", start: "10:00", venue: "Hotel Green Court" })).eventId;
  const rec = (await run("add_event", { name: "Reception", start: "18:30" })).eventId;
  return { cer, rec };
}

describe("tool definitions", () => {
  it("every tool has a valid name, description, schema and executor", () => {
    const names = new Set();
    for (const t of TOOLS) {
      expect(t.name).toMatch(/^[a-z_]{3,64}$/);
      expect(names.has(t.name)).toBe(false);
      names.add(t.name);
      expect(t.description.length).toBeGreaterThan(10);
      expect(t.parameters.type).toBe("object");
      expect(typeof t.run).toBe("function");
      for (const r of t.parameters.required || []) expect(t.parameters.properties).toHaveProperty(r);
    }
    expect(TOOLS.length).toBeGreaterThan(35);
  });

  it("viewers only get read tools; deletions always need confirming", () => {
    expect(toolsFor("viewer").every((t) => !t.write)).toBe(true);
    expect(toolsFor("editor").length).toBe(TOOLS.length);
    for (const t of TOOLS.filter((t) => t.name.startsWith("delete_"))) expect(t.confirm).toBe(true);
  });
});

describe("events & overview", () => {
  it("adds events (defaulting to the wedding date) and reports them", async () => {
    const { cer } = await withEvents();
    const o = await run("get_wedding_overview");
    expect(o.couple).toEqual({ partnerA: "Shehani", partnerB: "Asitha" });
    expect(o.events.map((e) => [e.name, e.date, e.start])).toEqual([["Ceremony", "2026-12-11", "10:00"], ["Reception", "2026-12-11", "18:30"]]);
    await run("update_event", { eventId: cer, start: "09:45", dressCode: "Formal" });
    const ev = (await run("get_wedding_overview")).events.find((e) => e.id === cer);
    expect(ev).toMatchObject({ start: "09:45", dressCode: "Formal", venue: "Hotel Green Court" });
  });

  it("rejects malformed dates and times instead of saving them", async () => {
    await expect(run("add_event", { name: "Brunch", date: "12/12/2026" })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(run("add_event", { name: "Brunch", start: "4pm" })).rejects.toThrow(/HH:MM/);
    await expect(run("update_event", { eventId: "nope", name: "x" })).rejects.toThrow(/No event/);
  });

  it("deleting an event takes it off every invitation", async () => {
    const { cer, rec } = await withEvents();
    const { added } = await run("add_households", { households: [{ guests: [{ firstName: "Tom", lastName: "Hart" }] }] });
    await run("delete_event", { eventId: cer });
    const party = await ctx.be.getDoc(`weddings/${ctx.wid}/parties/${added[0].householdId}`);
    expect(party.eventIds).toEqual([rec]);
    expect((await getInvite(ctx.be, ctx.wid, party.token)).eventIds).toEqual([rec]);
  });

  it("updates wedding details on both the planner and the website", async () => {
    await run("update_wedding_details", { date: "2026-12-12", currency: "lkr", budgetTotal: 3000000 });
    const w = await ctx.be.getDoc(`weddings/${ctx.wid}`);
    const s = await ctx.be.getDoc(`sites/${ctx.wid}`);
    expect(w).toMatchObject({ date: "2026-12-12", currency: "LKR", budgetTotal: 3000000, coupleNames: { a: "Shehani", b: "Asitha" } });
    expect(s.date).toBe("2026-12-12");
  });
});

describe("guests", () => {
  it("adds households invited to all public events, findable by name on the RSVP page", async () => {
    const { cer, rec } = await withEvents();
    const res = await run("add_households", {
      households: [
        { name: "The Pereras", guests: [{ firstName: "Nimal", lastName: "Perera", side: "b", tags: ["family"] }, { firstName: "Dilini", lastName: "Perera" }], plusOneAllowed: true },
        { guests: [{ firstName: "Kasun", lastName: "Silva", email: " kasun@x.com " }], eventIds: [rec] },
      ],
    });
    expect(res.message).toBe("Added 3 guests: Nimal Perera, Dilini Perera, Kasun Silva");
    const { households } = await run("list_guests");
    const pereras = households.find((h) => h.name === "The Pereras");
    expect(pereras.invitedToEventIds.sort()).toEqual([cer, rec].sort());
    expect(pereras.plusOneAllowed).toBe(true);
    expect(pereras.members[0]).toMatchObject({ name: "Nimal Perera", side: "b", tags: ["family"], rsvp: "pending" });
    const kasun = households.find((h) => h.name === "Kasun Silva");
    expect(kasun.invitedToEventIds).toEqual([rec]);
    expect(kasun.members[0].email).toBe("kasun@x.com");
    expect(await findInvitation(ctx.be, ctx.wid, "dilini", "PERERA")).toBeTruthy();
  });

  it("refuses unknown event ids and guests without a first name", async () => {
    await expect(run("add_households", { households: [{ guests: [{ firstName: "A" }], eventIds: ["made-up"] }] })).rejects.toThrow(/Unknown event/);
    await expect(run("add_households", { households: [{ guests: [{ lastName: "Nobody" }] }] })).rejects.toThrow(/first name/);
  });

  it("searches, updates, moves and deletes guests", async () => {
    await run("add_households", { households: [
      { name: "Harts", guests: [{ firstName: "Tom", lastName: "Hart" }, { firstName: "Joan", lastName: "Hart" }] },
      { name: "Lees", guests: [{ firstName: "Uma", lastName: "Lee" }] },
    ] });
    const tom = (await run("list_guests", { search: "tom" })).households[0].members[0];
    expect(tom.name).toBe("Tom Hart");
    const lees = (await run("list_guests", { search: "lee" })).households[0];
    await run("update_guest", { guestId: tom.guestId, email: "tom@hart.com", householdId: lees.householdId });
    const after = await run("list_guests", { search: "tom" });
    expect(after.households[0].name).toBe("Lees");
    expect(after.households[0].members[0].email).toBe("tom@hart.com");
    await run("delete_guests", { guestIds: [tom.guestId] });
    expect((await run("list_guests")).totalGuests).toBe(2);
    await expect(run("update_guest", { guestId: tom.guestId, email: "x" })).rejects.toThrow(/No guest/);
  });

  it("records an RSVP for a guest and keeps other answers", async () => {
    const { cer, rec } = await withEvents();
    await run("add_households", { households: [{ guests: [{ firstName: "Tom", lastName: "Hart" }, { firstName: "Joan", lastName: "Hart" }] }] });
    const [tom, joan] = (await run("list_guests")).households[0].members;
    await run("set_rsvp", { guestId: tom.guestId, attendingAll: true, meal: "fish" });
    await run("set_rsvp", { guestId: joan.guestId, events: [{ eventId: rec, attending: false }] });
    await run("set_rsvp", { guestId: tom.guestId, events: [{ eventId: rec, attending: false }] });
    const members = (await run("list_guests")).households[0].members;
    expect(members[0].answers).toEqual({ events: { [cer]: "yes", [rec]: "no" }, meal: "Fish" });
    expect(members[0].rsvp).toBe("attending");
    expect(members[1].answers.events).toEqual({ [rec]: "no" });
    expect(members[1].rsvp).toBe("pending");
    expect((await run("get_wedding_overview")).counts).toMatchObject({ attending: 1, pending: 1 });
    await expect(run("set_rsvp", { guestId: tom.guestId, meal: "Pizza" })).rejects.toThrow(/Meal must be one of/);
  });

  it("updates households' events and plus-one", async () => {
    const { rec } = await withEvents();
    const { added } = await run("add_households", { households: [{ guests: [{ firstName: "Uma" }] }] });
    await run("update_household", { householdId: added[0].householdId, name: "Uma & guest", eventIds: [rec], plusOneAllowed: true });
    const h = (await run("list_guests")).households[0];
    expect(h).toMatchObject({ name: "Uma & guest", invitedToEventIds: [rec], plusOneAllowed: true });
  });
});

describe("website", () => {
  it("changes theme, colours, fonts, pages and text", async () => {
    await run("update_website", {
      theme: "midnight", accentColor: "#D4B06A", headingFont: "playfair", homeHeadline: "Join us!", showCountdown: false,
      pages: [{ key: "registry", enabled: false }, { key: "faq", title: "FAQs" }], pageOrder: ["rsvp", "schedule"],
    });
    const s = await ctx.be.getDoc(`sites/${ctx.wid}`);
    expect(s.theme).toBe("midnight");
    expect(s.style).toEqual({ accent: "#d4b06a", heading: "'Playfair Display', serif" });
    expect(s.content.home).toMatchObject({ headline: "Join us!", showCountdown: false });
    expect(s.pages.map((p) => p.key).slice(0, 3)).toEqual(["home", "rsvp", "schedule"]);
    expect(s.pages.find((p) => p.key === "registry").enabled).toBe(false);
    expect(s.pages.find((p) => p.key === "faq").title).toBe("FAQs");
    expect(s.pages).toHaveLength(9);
  });

  it("refuses bad colours, fonts and turning off the welcome page", async () => {
    await expect(run("update_website", { accentColor: "green" })).rejects.toThrow(/hex/);
    await expect(run("update_website", { bodyFont: "Comic Sans" })).rejects.toThrow(/Unknown font/);
    await expect(run("update_website", { pages: [{ key: "home", enabled: false }] })).rejects.toThrow(/can't be turned off/);
    await expect(run("update_website", {})).rejects.toThrow(/Nothing/);
  });

  it("edits the Q&A list by id", async () => {
    const before = (await run("get_website_content")).faq;
    expect(before).toHaveLength(3);
    await run("edit_website_list", { list: "faq", add: [{ q: "Is there parking?", a: "Yes, free on site." }], update: [{ id: before[0].id, a: "Formal attire." }], removeIds: [before[2].id] });
    const faq = (await run("get_website_content")).faq;
    expect(faq.map((f) => f.q)).toEqual([before[0].q, before[1].q, "Is there parking?"]);
    expect(faq[0].a).toBe("Formal attire.");
    await expect(run("edit_website_list", { list: "faq", removeIds: ["nope"] })).rejects.toThrow(/No Q&A item/);
    await run("edit_website_list", { list: "hotels", replaceAll: [{ name: "Cinnamon Lakeside", url: "https://example.com" }] });
    expect((await run("get_website_content")).hotels).toEqual([expect.objectContaining({ name: "Cinnamon Lakeside", url: "https://example.com", code: "" })]);
  });

  it("publishes, sets a password and changes the address", async () => {
    await run("publish_website", { published: true });
    await run("set_website_password", { password: "dec11" });
    const r = await run("change_website_address", { address: "Shehani & Asitha 2026" });
    expect(r.message).toContain("/w/shehani-asitha-2026");
    const s = await ctx.be.getDoc(`sites/${ctx.wid}`);
    expect(s.published).toBe(true);
    expect(s.passwordHash).toBeTruthy();
    expect(await ctx.be.getDoc("slugs/shehani-asitha-2026")).toMatchObject({ wid: ctx.wid });
  });

  it("updates RSVP settings and custom questions", async () => {
    await run("update_rsvp_settings", { deadline: "2026-11-30", mealOptions: ["Rice & curry", "Vegetarian"], addQuestions: [{ label: "Need transport?", type: "yesno" }] });
    const o = await run("get_wedding_overview");
    expect(o.rsvpSettings).toMatchObject({ deadline: "2026-11-30", mealOptions: ["Rice & curry", "Vegetarian"], askMeal: true });
    const q = o.rsvpSettings.questions[0];
    expect(q).toMatchObject({ label: "Need transport?", type: "yesno" });
    await run("update_rsvp_settings", { removeQuestionIds: [q.id] });
    expect((await run("get_wedding_overview")).rsvpSettings.questions).toEqual([]);
  });
});

describe("seating", () => {
  it("adds tables, auto-seats households together, then moves people", async () => {
    await run("add_households", { households: [
      { guests: [{ firstName: "A" }, { firstName: "B" }, { firstName: "C" }] },
      { guests: [{ firstName: "D" }, { firstName: "E" }] },
    ] });
    await run("add_tables", { tables: [{ name: "Table 1", seats: 4 }, { name: "Head table", shape: "long", seats: 2 }] });
    const r = await run("auto_seat");
    expect(r.message).toMatch(/Seated 5 guests/);
    let { tables, unseatedGuests } = await run("list_tables");
    expect(unseatedGuests).toEqual([]);
    expect(tables[0].seated.map((s) => s.name)).toEqual(["A", "B", "C"]);
    expect(tables[1].seated.map((s) => s.name)).toEqual(["D", "E"]);

    const a = tables[0].seated[0].guestId;
    await expect(run("seat_guests", { assignments: [{ guestId: a, tableId: tables[1].tableId }] })).rejects.toThrow(/is full/);
    await expect(run("seat_guests", { assignments: [{ guestId: a, tableId: tables[0].tableId, seat: 2 }] })).rejects.toThrow(/taken by B/);
    await run("seat_guests", { assignments: [{ guestId: a, tableId: tables[0].tableId, seat: 4 }] });
    ({ tables } = await run("list_tables"));
    expect(tables[0].seated.find((s) => s.name === "A").seat).toBe(4);

    await run("update_table", { tableId: tables[0].tableId, seats: 3 });
    ({ tables, unseatedGuests } = await run("list_tables"));
    expect(unseatedGuests.map((g) => g.name)).toEqual(["A"]);
    await run("delete_table", { tableId: tables[1].tableId });
    expect((await run("list_tables")).unseatedGuests.map((g) => g.name).sort()).toEqual(["A", "D", "E"]);
  });
});

describe("checklist, budget, vendors, registry", () => {
  it("finds and completes a checklist task", async () => {
    const { tasks } = await run("list_tasks");
    const florist = tasks.find((t) => t.title === "Book florist");
    await run("update_task", { taskId: florist.taskId, done: true });
    expect((await run("list_tasks")).tasks.find((t) => t.taskId === florist.taskId).done).toBe(true);
    await run("add_tasks", { items: [{ title: "Order the poruwa", monthsBefore: 2 }] });
    expect((await run("list_tasks")).tasks.at(-1)).toMatchObject({ title: "Order the poruwa", monthsBefore: 2, done: false, category: "Custom" });
  });

  it("adds and updates budget lines and vendors", async () => {
    await run("add_budget_lines", { items: [{ item: "Poruwa ceremony", estimated: 150000 }] });
    const line = (await run("list_budget_lines")).budget_lines.find((b) => b.item === "Poruwa ceremony");
    expect(line).toMatchObject({ category: "Poruwa ceremony", estimated: 150000, actual: 0 });
    await run("update_budget_line", { budgetLineId: line.budgetLineId, actual: 140000, paid: 50000 });
    expect((await run("list_budget_lines")).budget_lines.find((b) => b.budgetLineId === line.budgetLineId)).toMatchObject({ actual: 140000, paid: 50000 });

    await run("add_vendors", { items: [{ name: "Golden Hour Photo", category: "Photographer", status: "Booked", cost: 250000 }] });
    const v = (await run("list_vendors")).vendors[0];
    expect(v).toMatchObject({ name: "Golden Hour Photo", status: "Booked", cost: 250000, deposit: 0 });
    expect(await T.delete_vendor.label({ vendorId: v.vendorId }, ctx)).toBe("Delete vendor “Golden Hour Photo”");
    await run("delete_vendor", { vendorId: v.vendorId });
    expect((await run("list_vendors")).vendors).toEqual([]);
  });

  it("adds registry gifts and funds the guest site can show", async () => {
    await run("add_registry_items", { items: [{ name: "Rice cooker", price: 25000, qty: 1 }, { kind: "fund", name: "Honeymoon in the Maldives", goal: 500000 }] });
    const items = (await run("list_registry_items")).registry_items;
    expect(items).toEqual([
      expect.objectContaining({ kind: "gift", name: "Rice cooker", price: 25000, qty: 1, claimed: 0 }),
      expect.objectContaining({ kind: "fund", name: "Honeymoon in the Maldives", goal: 500000, raised: 0 }),
    ]);
    const raw = await ctx.be.listColl(`sites/${ctx.wid}/registry`);
    expect(raw.every((r) => Array.isArray(r.claims))).toBe(true);
  });

  it("gives the collaborator invite link", async () => {
    const r = await run("get_collaborator_invite_link");
    const w = await ctx.be.getDoc(`weddings/${ctx.wid}`);
    expect(r.link).toBe(`https://openvows.web.app/join/${ctx.wid}/${w.inviteCode}`);
    expect(r.team).toEqual([{ name: "Alice", email: "alice@x.com", role: "owner" }]);
  });
});
