import { describe, expect, it, vi } from "vitest";
import { localBackend } from "../src/lib/backend.js";
import { arrayRemove, arrayUnion, deleteField, increment } from "../src/lib/ops.js";

describe("local backend", () => {
  it("sets, gets, merges and updates dotted paths", async () => {
    const be = localBackend();
    await be.setDoc("w/1", { a: 1, nested: { x: 1, y: 2 } });
    await be.setDoc("w/1", { nested: { y: 3 } }, { merge: true });
    expect(await be.getDoc("w/1")).toEqual({ id: "1", a: 1, nested: { x: 1, y: 3 } });
    await be.updateDoc("w/1", { "nested.z": 9, "roles.u1": "owner", a: deleteField() });
    expect(await be.getDoc("w/1")).toEqual({ id: "1", nested: { x: 1, y: 3, z: 9 }, roles: { u1: "owner" } });
  });

  it("applies array and increment sentinels", async () => {
    const be = localBackend();
    await be.setDoc("w/1", { list: ["a"], n: 1 });
    await be.updateDoc("w/1", { list: arrayUnion("a", "b"), n: increment(2) });
    await be.updateDoc("w/1", { list: arrayRemove("a") });
    expect(await be.getDoc("w/1")).toMatchObject({ list: ["b"], n: 3 });
  });

  it("refuses to update a missing doc, like Firestore", async () => {
    await expect(localBackend().updateDoc("w/none", { a: 1 })).rejects.toThrow(/No document/);
  });

  it("lists only direct children, filtered and sorted", async () => {
    const be = localBackend();
    await be.setDoc("w/1/g/a", { n: 2, tags: ["x"] });
    await be.setDoc("w/1/g/b", { n: 1, tags: ["y"] });
    await be.setDoc("w/1/g/a/deep/z", { n: 0 });
    await be.setDoc("w/2/g/c", { n: 0 });
    expect((await be.listColl("w/1/g", { orderBy: "n" })).map((r) => r.id)).toEqual(["b", "a"]);
    expect((await be.listColl("w/1/g", { where: [["tags", "array-contains", "x"]] })).map((r) => r.id)).toEqual(["a"]);
  });

  it("notifies doc and collection watchers, and batches atomically", async () => {
    const be = localBackend();
    const docCb = vi.fn();
    const collCb = vi.fn();
    be.watchDoc("w/1", docCb);
    be.watchColl("w/1/g", collCb);
    await be.batch([
      { type: "set", path: "w/1", data: { a: 1 } },
      { type: "set", path: "w/1/g/x", data: { b: 2 } },
    ]);
    expect(docCb).toHaveBeenLastCalledWith({ id: "1", a: 1 });
    expect(collCb).toHaveBeenLastCalledWith([{ id: "x", b: 2 }]);
  });

  it("persists across instances sharing storage", async () => {
    const a = localBackend();
    await a.setDoc("w/1", { a: 1 });
    expect(await localBackend().getDoc("w/1")).toEqual({ id: "1", a: 1 });
  });

  it("never overwrites another tab's writes with a stale copy", async () => {
    const plannerTab = localBackend();
    const guestTab = localBackend();
    await plannerTab.setDoc("w/1", { a: 1 });
    await guestTab.setDoc("sites/1/invites/t", { responses: { g: "yes" } });
    await plannerTab.setDoc("w/1/tables/x", { seats: 8 });
    const fresh = localBackend();
    expect(await fresh.getDoc("sites/1/invites/t")).toMatchObject({ responses: { g: "yes" } });
    expect(await fresh.getDoc("w/1/tables/x")).toMatchObject({ seats: 8 });
  });

  it("pushes other tabs' writes to this tab's watchers", async () => {
    const a = localBackend();
    const b = localBackend();
    const cb = vi.fn();
    a.watchDoc("w/1", cb);
    await b.setDoc("w/1", { from: "b" });
    window.dispatchEvent(new StorageEvent("storage", { key: "openvows:db" }));
    expect(cb).toHaveBeenLastCalledWith({ id: "1", from: "b" });
  });
});
