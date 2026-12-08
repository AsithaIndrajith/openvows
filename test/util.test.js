import { describe, expect, it } from "vitest";
import { daysUntil, guestsFromCSV, nameLookupKey, normalizeName, parseCSV, slugify, toCSV, SLUG_RE, fullName, initials } from "../src/lib/util.js";

describe("CSV", () => {
  it("round-trips quotes, commas and newlines", () => {
    const rows = [["a", 'He said "hi"', "x,y"], ["multi\nline", "", "z"]];
    expect(parseCSV(toCSV(rows))).toEqual(rows);
  });

  it("handles CRLF and skips blank lines", () => {
    expect(parseCSV("a,b\r\n\r\nc,d\r\n")).toEqual([["a", "b"], ["c", "d"]]);
  });

  it("maps common header names to guests and groups by party", () => {
    const csv = "First Name,Last Name,E-mail,Household,Tags,Child\nAna,García,ana@x.com,Garcia Family,family;spain,no\nLeo,García,,Garcia Family,,yes\n";
    const g = guestsFromCSV(csv);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ firstName: "Ana", lastName: "García", email: "ana@x.com", party: "Garcia Family", tags: ["family", "spain"], isChild: false });
    expect(g[1].isChild).toBe(true);
  });

  it("splits a single name column", () => {
    expect(guestsFromCSV("Name\nMary Jane Watson")[0]).toMatchObject({ firstName: "Mary", lastName: "Jane Watson" });
  });

  it("treats a headerless file as names", () => {
    expect(guestsFromCSV("Tom Hardy\nAmy Pond").map(fullName)).toEqual(["Tom Hardy", "Amy Pond"]);
  });
});

describe("names & slugs", () => {
  it("normalises accents, case and punctuation", () => {
    expect(normalizeName("  José-María  O'Neil ")).toBe("jose maria o neil");
  });

  it("makes valid slugs", () => {
    expect(slugify("Ava & Sam's Wedding!")).toBe("ava-sam-s-wedding");
    expect(SLUG_RE.test("ava-and-sam")).toBe(true);
    expect(SLUG_RE.test("-bad")).toBe(false);
    expect(SLUG_RE.test("ab")).toBe(false);
  });

  it("looks up names regardless of case and accents, but per wedding", () => {
    expect(nameLookupKey("w1", "JOSÉ", "garcía")).toBe(nameLookupKey("w1", "jose", "Garcia"));
    expect(nameLookupKey("w1", "jose", "garcia")).not.toBe(nameLookupKey("w2", "jose", "garcia"));
    expect(nameLookupKey("w1", "jose", "garcia")).not.toBe(nameLookupKey("w1", "josé", "garcias"));
  });
});

describe("dates", () => {
  it("counts days in local time", () => {
    expect(daysUntil("2027-01-10", new Date(2027, 0, 1, 23, 59))).toBe(9);
    expect(daysUntil("2027-01-01", new Date(2027, 0, 1, 8))).toBe(0);
    expect(daysUntil("", new Date())).toBe(null);
  });
});

it("initials skip titles and bracketed notes", () => {
  expect(initials("Tom Hart")).toBe("TH");
  expect(initials("Mr. Sandakelum (Bride)")).toBe("S");
  expect(initials("Kanishka (Bride)")).toBe("K");
  expect(initials("Mrs. Prema Dassanayake's Husband (Bride)")).toBe("PD");
  expect(initials("Mr. Harshana Sir (Bride)")).toBe("H");
  expect(initials("Shehani & Asitha")).toBe("SA");
  expect(initials("Mr.")).toBe("M");
  expect(initials("")).toBe("");
});
