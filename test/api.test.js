import { describe, expect, it } from "vitest";
import { localBackend } from "../src/lib/backend.js";
import {
  addParty, changeSlug, claimGift, createWedding, deleteGuest, deleteWedding, findInvitation, getInvite, importGuests,
  joinWedding, listWeddings, removeMember, rotateInviteCode, setMemberRole, submitRsvp, updateGuest, transferOwnership,
} from "../src/lib/api.js";
import { guestsFromCSV } from "../src/lib/util.js";

const alice = { uid: "alice", displayName: "Alice", email: "alice@x.com" };
const bob = { uid: "bob", displayName: "Bob", email: "bob@x.com" };

async function setup() {
  const be = localBackend({ user: alice });
  const wid = await createWedding(be, alice, { nameA: "Ava", nameB: "Sam", date: "2027-06-12", location: "Lisbon", budget: 20000 });
  return { be, wid };
}

describe("weddings", () => {
  it("creates the private doc, public site, slug, checklist and budget", async () => {
    const { be, wid } = await setup();
    const w = await be.getDoc(`weddings/${wid}`);
    expect(w).toMatchObject({ ownerUid: "alice", members: ["alice"], roles: { alice: "owner" }, slug: "ava-and-sam" });
    expect(w.inviteCode).toHaveLength(16);
    expect(await be.getDoc(`slugs/ava-and-sam`)).toMatchObject({ wid });
    const site = await be.getDoc(`sites/${wid}`);
    expect(site).toMatchObject({ published: false, coupleNames: { a: "Ava", b: "Sam" }, theme: "garden" });
    const tasks = await be.listColl(`weddings/${wid}/tasks`);
    expect(tasks.length).toBeGreaterThan(20);
    expect(tasks.find((t) => t.title === "Send invitations").due).toBe("2027-04-12");
    const budget = await be.listColl(`weddings/${wid}/budget`);
    expect(budget.reduce((s, b) => s + b.estimated, 0)).toBe(20000);
    expect((await listWeddings(be, "alice")).map((x) => x.id)).toEqual([wid]);
  });

  it("gives a second wedding with the same names a different slug", async () => {
    const { be } = await setup();
    const wid2 = await createWedding(be, alice, { nameA: "Ava", nameB: "Sam" });
    expect((await be.getDoc(`weddings/${wid2}`)).slug).toBe("ava-and-sam-2");
  });

  it("changes slug, freeing the old one and refusing taken ones", async () => {
    const { be, wid } = await setup();
    const other = await createWedding(be, alice, { nameA: "Kim", nameB: "Lee" });
    expect(await changeSlug(be, wid, "ava-and-sam", "Ava & Sam 2027")).toBe("ava-sam-2027");
    expect(await be.getDoc("slugs/ava-and-sam")).toBeNull();
    expect(await be.getDoc("slugs/ava-sam-2027")).toMatchObject({ wid });
    await expect(changeSlug(be, other, "kim-and-lee", "ava-sam-2027")).rejects.toThrow(/taken/);
    await expect(changeSlug(be, wid, "ava-sam-2027", "x")).rejects.toThrow(/3–40/);
  });

  it("deletes every document belonging to a wedding", async () => {
    const { be, wid } = await setup();
    await addParty(be, wid, { guests: [{ firstName: "Tom", lastName: "Hart" }] });
    await deleteWedding(be, wid, "ava-and-sam");
    const left = Object.keys(JSON.parse(localStorage.getItem("openvows:db")));
    expect(left.filter((p) => p.includes(wid) || p.startsWith("slugs/"))).toEqual([]);
  });
});

describe("guests and invitations", () => {
  it("creates a household with a public invite and name lookups", async () => {
    const { be, wid } = await setup();
    const partyId = await addParty(be, wid, {
      name: "The Harts",
      guests: [{ firstName: "Tom", lastName: "Hart", email: "tom@x.com" }, { firstName: "Joan", lastName: "Hart", isChild: true }],
      eventIds: ["e1"],
      plusOneAllowed: true,
    });
    const party = await be.getDoc(`weddings/${wid}/parties/${partyId}`);
    const invite = await getInvite(be, wid, party.token);
    expect(invite).toMatchObject({ partyName: "The Harts", eventIds: ["e1"], plusOneAllowed: true });
    expect(invite.members.map((m) => m.firstName)).toEqual(["Tom", "Joan"]);
    // Nothing private leaks into the public invite.
    expect(JSON.stringify(invite)).not.toContain("tom@x.com");
    expect(await findInvitation(be, wid, "tom", "HART")).toBe(party.token);
    expect(await findInvitation(be, wid, "Tom", "Hartley")).toBeNull();
  });

  it("keeps lookups in sync when a guest is renamed or removed", async () => {
    const { be, wid } = await setup();
    const partyId = await addParty(be, wid, { guests: [{ firstName: "Tom", lastName: "Hart" }, { firstName: "Joan", lastName: "Hart" }] });
    const [tom, joan] = (await be.listColl(`weddings/${wid}/guests`)).sort((a, b) => a.order - b.order);
    await updateGuest(be, wid, tom.id, { firstName: "Thomas" }, partyId);
    expect(await findInvitation(be, wid, "Tom", "Hart")).toBeNull();
    expect(await findInvitation(be, wid, "Thomas", "Hart")).toBeTruthy();
    await deleteGuest(be, wid, joan);
    expect(await findInvitation(be, wid, "Joan", "Hart")).toBeNull();
    const party = await be.getDoc(`weddings/${wid}/parties/${partyId}`);
    expect((await getInvite(be, wid, party.token)).members).toHaveLength(1);
    await deleteGuest(be, wid, tom);
    expect(await be.getDoc(`weddings/${wid}/parties/${partyId}`)).toBeNull();
    expect(await getInvite(be, wid, party.token)).toBeNull();
  });

  it("keeps RSVP responses when the household is edited afterwards", async () => {
    const { be, wid } = await setup();
    const partyId = await addParty(be, wid, { guests: [{ firstName: "Tom", lastName: "Hart" }], eventIds: ["e1"] });
    const party = await be.getDoc(`weddings/${wid}/parties/${partyId}`);
    const [tom] = await be.listColl(`weddings/${wid}/guests`);
    await submitRsvp(be, wid, party.token, { responses: { [tom.id]: { events: { e1: "yes" }, meal: "Fish" } }, note: "Yay" });
    await updateGuest(be, wid, tom.id, { lastName: "Harte" }, partyId);
    const invite = await getInvite(be, wid, party.token);
    expect(invite.responses[tom.id]).toEqual({ events: { e1: "yes" }, meal: "Fish" });
    expect(invite.note).toBe("Yay");
    expect(invite.respondedAt).toBeGreaterThan(0);
  });

  it("imports a CSV into households", async () => {
    const { be, wid } = await setup();
    const drafts = guestsFromCSV("First,Last,Party\nA,One,P1\nB,One,P1\nC,Two,\nD,Three,");
    expect(await importGuests(be, wid, drafts, ["e1"])).toBe(3);
    expect(await be.listColl(`weddings/${wid}/guests`)).toHaveLength(4);
    expect(await findInvitation(be, wid, "B", "One")).toBe(await findInvitation(be, wid, "A", "One"));
  });
});

describe("registry", () => {
  it("records claims and tallies", async () => {
    const { be, wid } = await setup();
    const giftId = await be.addDoc(`sites/${wid}/registry`, { kind: "gift", name: "Pan", qty: 2, claimed: 0, claims: [] });
    const fundId = await be.addDoc(`sites/${wid}/registry`, { kind: "fund", name: "Honeymoon", goal: 1000, raised: 0, claims: [] });
    await claimGift(be, wid, { id: giftId, kind: "gift" }, { name: "Tom", qty: 1 });
    await claimGift(be, wid, { id: fundId, kind: "fund" }, { name: "Tom", amount: 75 });
    await claimGift(be, wid, { id: fundId, kind: "fund" }, { name: "Joan", amount: 25 });
    expect(await be.getDoc(`sites/${wid}/registry/${giftId}`)).toMatchObject({ claimed: 1 });
    const fund = await be.getDoc(`sites/${wid}/registry/${fundId}`);
    expect(fund.raised).toBe(100);
    expect(fund.claims.map((c) => c.name)).toEqual(["Tom", "Joan"]);
  });
});

describe("collaborators", () => {
  it("lets someone with the link join as an editor, and only with the current code", async () => {
    const { be, wid } = await setup();
    const { inviteCode } = await be.getDoc(`weddings/${wid}`);
    const asBob = localBackend({ user: bob });
    await expect(joinWedding(asBob, wid, "wrong-code", bob)).rejects.toThrow(/invalid or has expired/);
    expect(await joinWedding(asBob, wid, inviteCode, bob)).toBe("joined");
    expect(await joinWedding(asBob, wid, inviteCode, bob)).toBe("already");
    const w = await asBob.getDoc(`weddings/${wid}`);
    expect(w.members).toEqual(["alice", "bob"]);
    expect(w.roles).toEqual({ alice: "owner", bob: "editor" });
    expect(w.memberInfo.bob).toMatchObject({ name: "Bob", email: "bob@x.com" });
    expect((await listWeddings(asBob, "bob")).map((x) => x.id)).toEqual([wid]);
  });

  it("rotating the code kills old links", async () => {
    const { be, wid } = await setup();
    const { inviteCode } = await be.getDoc(`weddings/${wid}`);
    const fresh = await rotateInviteCode(be, wid);
    expect(fresh).not.toBe(inviteCode);
    await expect(joinWedding(localBackend({ user: bob }), wid, inviteCode, bob)).rejects.toThrow(/expired/);
    expect(await joinWedding(localBackend({ user: bob }), wid, fresh, bob)).toBe("joined");
  });

  it("owner can change roles, transfer ownership and remove people", async () => {
    const { be, wid } = await setup();
    const { inviteCode } = await be.getDoc(`weddings/${wid}`);
    await joinWedding(localBackend({ user: bob }), wid, inviteCode, bob);
    const owner = localBackend({ user: alice });
    await setMemberRole(owner, wid, "bob", "viewer");
    expect((await owner.getDoc(`weddings/${wid}`)).roles.bob).toBe("viewer");
    await transferOwnership(owner, wid, "alice", "bob");
    expect(await owner.getDoc(`weddings/${wid}`)).toMatchObject({ ownerUid: "bob", roles: { alice: "editor", bob: "owner" } });
    await removeMember(owner, wid, "alice");
    const w = await owner.getDoc(`weddings/${wid}`);
    expect(w.members).toEqual(["bob"]);
    expect(w.roles).toEqual({ bob: "owner" });
    expect(w.memberInfo.alice).toBeUndefined();
  });
});
