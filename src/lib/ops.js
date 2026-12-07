// Field sentinels shared by both backends. Plain objects, so they survive
// being passed around and are easy to assert on in tests.
export const arrayUnion = (...values) => ({ __op: "arrayUnion", values });
export const arrayRemove = (...values) => ({ __op: "arrayRemove", values });
export const deleteField = () => ({ __op: "delete" });
export const increment = (by) => ({ __op: "increment", by });
export const isOp = (v) => !!v && typeof v === "object" && typeof v.__op === "string";
