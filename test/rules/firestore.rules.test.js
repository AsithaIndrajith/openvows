// Firestore security-rule tests. Run with the emulator (needs Java 11+):
//   npm run test:rules
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { arrayUnion, deleteField, doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, increment, addDoc, deleteDoc } from "firebase/firestore";

const WID = "w1";
const CODE = "invite-code-123456";
let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "openvows-rules-test",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
afterAll(() => env?.cleanup());

const as = (uid) => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `weddings/${WID}`), {
      ownerUid: "alice", members: ["alice", "ed", "vic"], roles: { alice: "owner", ed: "editor", vic: "viewer" },
      memberInfo: { alice: {}, ed: {}, vic: {} }, inviteCode: CODE, slug: "ava-and-sam",
    });
    await setDoc(doc(db, `weddings/${WID}/guests/g1`), { firstName: "Tom", email: "tom@x.com" });
    await setDoc(doc(db, `sites/${WID}`), {
      published: true, rsvp: { allowOpenRsvp: true }, content: { photos: { allowGuestUploads: true, requireApproval: true } },
    });
    await setDoc(doc(db, `sites/${WID}/invites/tok`), { partyId: "p1", plusOneAllowed: false, members: [] });
    await setDoc(doc(db, `sites/${WID}/lookup/key`), { token: "tok" });
    await setDoc(doc(db, `sites/${WID}/registry/gift`), { kind: "gift", qty: 1, claimed: 0, claims: [] });
    await setDoc(doc(db, `sites/${WID}/photos/ok`), { approved: true });
    await setDoc(doc(db, `slugs/ava-and-sam`), { wid: WID });
  });
});

describe("weddings", () => {
  it("members read, strangers don't", async () => {
    await assertSucceeds(getDoc(doc(as("vic"), `weddings/${WID}`)));
    await assertFails(getDoc(doc(as("eve"), `weddings/${WID}`)));
    await assertFails(getDoc(doc(as(null), `weddings/${WID}`)));
  });

  it("lists only my weddings", async () => {
    await assertSucceeds(getDocs(query(collection(as("ed"), "weddings"), where("members", "array-contains", "ed"))));
    await assertFails(getDocs(collection(as("ed"), "weddings")));
  });

  it("create must make me the sole owner", async () => {
    const base = { ownerUid: "zoe", members: ["zoe"], roles: { zoe: "owner" }, memberInfo: { zoe: {} }, inviteCode: "abcdefghijklmnop" };
    await assertSucceeds(setDoc(doc(as("zoe"), "weddings/new"), base));
    await assertFails(setDoc(doc(as("zoe"), "weddings/new2"), { ...base, members: ["zoe", "eve"] }));
    await assertFails(setDoc(doc(as("zoe"), "weddings/new3"), { ...base, roles: { zoe: "owner", eve: "editor" } }));
  });

  it("editors edit details but not people or the invite code", async () => {
    const ed = as("ed");
    await assertSucceeds(updateDoc(doc(ed, `weddings/${WID}`), { budgetTotal: 100 }));
    await assertFails(updateDoc(doc(ed, `weddings/${WID}`), { "roles.vic": "editor" }));
    await assertFails(updateDoc(doc(ed, `weddings/${WID}`), { inviteCode: "x" }));
    await assertFails(updateDoc(doc(as("vic"), `weddings/${WID}`), { budgetTotal: 1 }));
  });

  it("joining needs the current code and only adds yourself as editor", async () => {
    const eve = as("eve");
    const join = (extra = {}) => updateDoc(doc(eve, `weddings/${WID}`), {
      members: arrayUnion("eve"), "roles.eve": "editor", "memberInfo.eve": { name: "Eve" }, joinCode: CODE, ...extra,
    });
    await assertFails(join({ joinCode: "wrong" }));
    await assertFails(join({ "roles.eve": "owner" }));
    await assertFails(join({ members: arrayUnion("eve", "mallory") }));
    await assertFails(join({ budgetTotal: 0 }));
    await assertSucceeds(join());
  });

  it("a member can leave; the owner can remove people; editors can't", async () => {
    await assertFails(updateDoc(doc(as("ed"), `weddings/${WID}`), { members: ["alice", "ed"], "roles.vic": deleteField() }));
    await assertSucceeds(updateDoc(doc(as("vic"), `weddings/${WID}`), { members: ["alice", "ed"], "roles.vic": deleteField(), "memberInfo.vic": deleteField() }));
    await assertSucceeds(updateDoc(doc(as("alice"), `weddings/${WID}`), { members: ["alice"], "roles.ed": deleteField() }));
  });

  it("only the owner deletes", async () => {
    await assertFails(deleteDoc(doc(as("ed"), `weddings/${WID}`)));
    await assertSucceeds(deleteDoc(doc(as("alice"), `weddings/${WID}`)));
  });

  it("private subcollections: members read, editors write", async () => {
    await assertSucceeds(getDoc(doc(as("vic"), `weddings/${WID}/guests/g1`)));
    await assertFails(getDoc(doc(as(null), `weddings/${WID}/guests/g1`)));
    await assertFails(setDoc(doc(as("vic"), `weddings/${WID}/guests/g2`), { firstName: "X" }));
    await assertSucceeds(setDoc(doc(as("ed"), `weddings/${WID}/guests/g2`), { firstName: "X" }));
  });

  it("anyone can send an open RSVP but not read them", async () => {
    const anon = as(null);
    await assertSucceeds(addDoc(collection(anon, `weddings/${WID}/rsvps`), { name: "Nina", attending: true, status: "new", createdAt: 1 }));
    await assertFails(addDoc(collection(anon, `weddings/${WID}/rsvps`), { name: "Nina", status: "new", evil: true }));
    await assertFails(getDocs(collection(anon, `weddings/${WID}/rsvps`)));
  });
});

describe("public site", () => {
  it("published sites are public; drafts are not", async () => {
    await assertSucceeds(getDoc(doc(as(null), `sites/${WID}`)));
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), `sites/${WID}`), { published: false }));
    await assertFails(getDoc(doc(as(null), `sites/${WID}`)));
    await assertSucceeds(getDoc(doc(as("vic"), `sites/${WID}`)));
  });

  it("invites can be fetched by token but never listed", async () => {
    await assertSucceeds(getDoc(doc(as(null), `sites/${WID}/invites/tok`)));
    await assertFails(getDocs(collection(as(null), `sites/${WID}/invites`)));
    await assertFails(getDocs(collection(as(null), `sites/${WID}/lookup`)));
    await assertSucceeds(getDoc(doc(as(null), `sites/${WID}/lookup/key`)));
  });

  it("guests may only write RSVP fields on an invite", async () => {
    const anon = as(null);
    await assertSucceeds(updateDoc(doc(anon, `sites/${WID}/invites/tok`), { responses: { g1: { events: { e: "yes" } } }, note: "hi", respondedAt: 1 }));
    await assertFails(updateDoc(doc(anon, `sites/${WID}/invites/tok`), { eventIds: ["all"] }));
    await assertFails(updateDoc(doc(anon, `sites/${WID}/invites/tok`), { plusOne: { name: "Sneaky" } }));
  });

  it("guests can claim a gift, but only by appending one claim", async () => {
    const anon = as(null);
    await assertSucceeds(updateDoc(doc(anon, `sites/${WID}/registry/gift`), { claims: arrayUnion({ id: "c1", name: "Tom" }), claimed: increment(1) }));
    await assertFails(updateDoc(doc(anon, `sites/${WID}/registry/gift`), { claims: [], claimed: 0 }));
    await assertFails(updateDoc(doc(anon, `sites/${WID}/registry/gift`), { name: "Hacked" }));
  });

  it("guest photos must await approval and stay small", async () => {
    const anon = as(null);
    const photo = { dataUrl: "data:image/jpeg;base64,AAA", width: 1, height: 1, caption: "", byGuest: true, guestName: "T", approved: false, createdAt: 1 };
    await assertSucceeds(addDoc(collection(anon, `sites/${WID}/photos`), photo));
    await assertFails(addDoc(collection(anon, `sites/${WID}/photos`), { ...photo, approved: true }));
    await assertSucceeds(getDocs(query(collection(anon, `sites/${WID}/photos`), where("approved", "==", true))));
    await assertFails(getDocs(collection(anon, `sites/${WID}/photos`)));
  });

  it("slugs: anyone reads, only editors of that wedding claim one", async () => {
    await assertSucceeds(getDoc(doc(as(null), "slugs/ava-and-sam")));
    await assertSucceeds(setDoc(doc(as("ed"), "slugs/new-slug"), { wid: WID }));
    await assertFails(setDoc(doc(as("eve"), "slugs/other"), { wid: WID }));
    await assertFails(setDoc(doc(as("ed"), "slugs/ava-and-sam"), { wid: "elsewhere" }));
  });
});
