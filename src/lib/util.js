// util.js: pure helpers with no app state. Everything here is unit-tested.

// ── names, slugs, hashing ─────────────────────────────────────────────────────

export function normalizeName(s = "") {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function slugify(s = "") {
  return normalizeName(s).replace(/ /g, "-").replace(/-+/g, "-").slice(0, 40).replace(/^-|-$/g, "");
}

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/**
 * cyrb53: a fast 53-bit string hash. Used to turn "first last" into a lookup key
 * so a guest can find their invitation by name without the guest list ever
 * being listable. Two passes with different seeds give 106 bits of key.
 */
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function hashKey(...parts) {
  const s = parts.join("|");
  return cyrb53(s, 1) + cyrb53(s, 7);
}

export const nameLookupKey = (wid, first, last) =>
  hashKey(wid, normalizeName(`${first} ${last}`));

export const passwordHash = (wid, password) => hashKey("pw", wid, password);

export const fullName = (g) => [g?.firstName, g?.lastName].filter(Boolean).join(" ").trim() || "Unnamed guest";

const TITLES = new Set(["mr", "mrs", "ms", "miss", "mx", "dr", "prof", "rev", "sir", "madam"]);

/** Up to two initials, skipping titles (Mr., Mrs., Dr.) and bracketed notes like "(Bride)". */
export function initials(name = "") {
  const words = name
    .replace(/\([^)]*\)/g, " ")
    .split(/[\s&]+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  const named = words.filter((w) => !TITLES.has(w.toLowerCase()));
  return (named.length ? named : words)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

// ── dates & money ─────────────────────────────────────────────────────────────

/** Parse "YYYY-MM-DD" as a local date (not UTC midnight). */
export function parseDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function formatDate(s, opts = { weekday: "long", year: "numeric", month: "long", day: "numeric" }) {
  const d = parseDate(s);
  return d ? d.toLocaleDateString(undefined, opts) : "";
}

export function formatTime(t) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const d = new Date(2000, 0, 1, h, m);
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function daysUntil(s, today = new Date()) {
  const d = parseDate(s);
  if (!d) return null;
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((d - t) / 86400000);
}

export function money(n, currency = "USD") {
  const v = Number(n) || 0;
  try {
    return v.toLocaleString(undefined, { style: "currency", currency, maximumFractionDigits: v % 1 ? 2 : 0 });
  } catch {
    return `${currency} ${v.toFixed(2)}`;
  }
}

// ── CSV ───────────────────────────────────────────────────────────────────────

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function toCSV(rows) {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = c == null ? "" : String(c);
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(",")
    )
    .join("\n");
}

const HEADER_ALIASES = {
  firstName: ["first name", "first", "firstname", "given name"],
  lastName: ["last name", "last", "lastname", "surname", "family name"],
  name: ["name", "full name", "guest", "guest name"],
  email: ["email", "e-mail", "email address"],
  phone: ["phone", "mobile", "phone number", "cell"],
  address: ["address", "mailing address", "street address"],
  party: ["party", "household", "group", "family", "party name"],
  side: ["side"],
  tags: ["tags", "tag", "labels"],
  isChild: ["child", "is child", "kid"],
  notes: ["notes", "note", "comments"],
};

/**
 * Turn CSV rows into guest drafts. Accepts either first/last columns or a single
 * name column, and an optional party column used to group households.
 */
export function guestsFromCSV(text) {
  const rows = parseCSV(text);
  if (!rows.length) return [];
  const header = rows[0].map((h) => normalizeName(h));
  const col = {};
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = header.findIndex((h) => aliases.some((a) => normalizeName(a) === h));
    if (idx >= 0) col[key] = idx;
  }
  const hasHeader = Object.keys(col).length > 0;
  if (!hasHeader) col.name = 0;
  const body = hasHeader ? rows.slice(1) : rows;
  return body
    .map((r) => {
      const get = (k) => (col[k] != null ? (r[col[k]] || "").trim() : "");
      let firstName = get("firstName");
      let lastName = get("lastName");
      if (!firstName && !lastName && get("name")) {
        const parts = get("name").split(/\s+/);
        firstName = parts.shift() || "";
        lastName = parts.join(" ");
      }
      const side = get("side").toLowerCase();
      return {
        firstName,
        lastName,
        email: get("email"),
        phone: get("phone"),
        address: get("address"),
        party: get("party"),
        side: ["a", "b", "both"].includes(side) ? side : "both",
        tags: get("tags") ? get("tags").split(/[;|]/).map((t) => t.trim()).filter(Boolean) : [],
        isChild: /^(y|yes|true|1)$/i.test(get("isChild")),
        notes: get("notes"),
      };
    })
    .filter((g) => g.firstName || g.lastName);
}

export function download(filename, content, type = "text/csv") {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── images ────────────────────────────────────────────────────────────────────

/**
 * Resize and re-encode an image file to a JPEG data URL that fits comfortably
 * in one Firestore document (1 MiB limit). This is what lets photos work on
 * the free plan without Cloud Storage.
 */
export async function compressImage(file, { maxSide = 1600, maxBytes = 700_000 } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That file doesn't look like an image."));
      i.src = url;
    });
    let side = maxSide;
    let quality = 0.82;
    for (let attempt = 0; attempt < 8; attempt++) {
      const scale = Math.min(1, side / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.length <= maxBytes) return { dataUrl: data, width: canvas.width, height: canvas.height };
      if (quality > 0.55) quality -= 0.12;
      else side = Math.round(side * 0.75);
    }
    throw new Error("That image is too large even after compressing it.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ── misc ──────────────────────────────────────────────────────────────────────

export const by = (key) => (a, b) => {
  const x = typeof key === "function" ? key(a) : a[key];
  const y = typeof key === "function" ? key(b) : b[key];
  return String(x ?? "").localeCompare(String(y ?? ""), undefined, { numeric: true, sensitivity: "base" });
};

export function groupBy(list, fn) {
  const out = {};
  for (const item of list) (out[fn(item)] ||= []).push(item);
  return out;
}

export function randomToken(len = 10) {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(len);
  (globalThis.crypto || window.crypto).getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s || "");

export function mapsLink(address) {
  return address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : "";
}
