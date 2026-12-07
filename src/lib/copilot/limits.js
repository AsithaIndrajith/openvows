// limits.js: per-browser usage limits for the copilot.
//
// These stop runaway use from the app (a stuck loop, someone hammering the
// button). They're no defence against someone who copies the API key out of
// the bundle; for that, keep a small balance on the AI account.

export const MAX_INPUT_CHARS = 2000;
export const PER_MINUTE = 8;

const key = (uid) => `ov:copilot-usage:${uid}`;
const today = () => new Date().toISOString().slice(0, 10);

function read(storage, uid) {
  try {
    const v = JSON.parse(storage.getItem(key(uid)));
    return v && Array.isArray(v.recent) ? v : { day: today(), count: 0, recent: [] };
  } catch {
    return { day: today(), count: 0, recent: [] };
  }
}

/** Whether another message may be sent now. Returns null if fine, else a reason. */
export function checkLimit({ uid, dailyLimit, storage = globalThis.localStorage, now = Date.now() }) {
  const u = read(storage, uid);
  if (dailyLimit > 0 && u.day === today() && u.count >= dailyLimit) {
    return `You've reached today's limit of ${dailyLimit} copilot messages. It resets tomorrow.`;
  }
  if (u.recent.filter((t) => now - t < 60_000).length >= PER_MINUTE) {
    return "That's a lot of messages in a minute. Give it a moment and try again.";
  }
  return null;
}

/** Count a sent message. */
export function recordUse({ uid, storage = globalThis.localStorage, now = Date.now() }) {
  const u = read(storage, uid);
  const day = today();
  const next = { day, count: (u.day === day ? u.count : 0) + 1, recent: [...u.recent.filter((t) => now - t < 60_000), now] };
  try {
    storage.setItem(key(uid), JSON.stringify(next));
  } catch {
    /* storage full or blocked: limits just won't persist */
  }
}
