import { beforeEach, describe, expect, it } from "vitest";
import { localBackend } from "../src/lib/backend.js";
import { createWedding } from "../src/lib/api.js";
import { runTurn } from "../src/lib/copilot/agent.js";
import { DEEPSEEK_URL } from "../src/lib/copilot/deepseek.js";
import { systemPrompt } from "../src/lib/copilot/prompt.js";
import { TOOLS, toolsFor } from "../src/lib/copilot/tools.js";

const alice = { uid: "alice", displayName: "Alice" };
let ctx;

beforeEach(async () => {
  const be = localBackend({ user: alice });
  const wid = await createWedding(be, alice, { nameA: "Shehani", nameB: "Asitha", date: "2026-12-11" });
  ctx = { be, wid, user: alice, origin: "https://x" };
});

/** A fake DeepSeek that replays scripted replies and records requests. */
function fakeDeepSeek(replies) {
  const requests = [];
  const fetchImpl = async (url, init) => {
    expect(url).toBe(DEEPSEEK_URL);
    expect(init.headers.Authorization).toBe("Bearer sk-test");
    requests.push(JSON.parse(init.body));
    const next = replies.shift();
    if (typeof next === "function") return next();
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: next }] }) };
  };
  return { fetchImpl, requests };
}

const call = (id, name, args) => ({ id, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } });
const settings = { apiKey: "sk-test", model: "deepseek-flash", effort: "low" };

describe("copilot agent loop", () => {
  it("runs tool calls, feeds results back and keeps reasoning_content", async () => {
    const { fetchImpl, requests } = fakeDeepSeek([
      { content: "", reasoning_content: "need to add a guest", tool_calls: [call("c1", "add_households", { households: [{ guests: [{ firstName: "Tom", lastName: "Hart" }] }] })] },
      { content: "Added Tom Hart.", reasoning_content: "done" },
    ]);
    const steps = [];
    const { reply, history } = await runTurn({
      settings, systemPrompt: "sys", userText: "add Tom Hart", tools: TOOLS, ctx, fetchImpl, onStep: (s) => steps.push(s),
    });
    expect(reply).toBe("Added Tom Hart.");
    expect((await ctx.be.listColl(`weddings/${ctx.wid}/guests`)).map((g) => g.firstName)).toEqual(["Tom"]);

    // First request: system + user, all tools, the chosen model & effort.
    expect(requests[0]).toMatchObject({ model: "deepseek-flash", reasoning_effort: "low", tool_choice: "auto", stream: false });
    expect(requests[0].messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(requests[0].tools).toHaveLength(TOOLS.length);
    expect(requests[0].tools[0]).toMatchObject({ type: "function", function: { name: "get_wedding_overview" } });

    // Second request echoes the assistant message (with reasoning) and the tool result.
    const [, , asst, tool] = requests[1].messages;
    expect(asst).toMatchObject({ role: "assistant", reasoning_content: "need to add a guest", tool_calls: [expect.objectContaining({ id: "c1" })] });
    expect(tool.role).toBe("tool");
    expect(tool.tool_call_id).toBe("c1");
    expect(JSON.parse(tool.content)).toMatchObject({ ok: true, message: "Added 1 guest: Tom Hart" });

    expect(steps.filter((s) => s.type === "tool")).toEqual([expect.objectContaining({ name: "add_households", status: "done" })]);
    expect(history.map((m) => m.role)).toEqual(["user", "assistant", "tool", "assistant"]);
    expect(history.at(-1).reasoning_content).toBe("done");
  });

  it("returns tool errors and bad JSON to the model so it can correct itself", async () => {
    const { fetchImpl, requests } = fakeDeepSeek([
      { content: "", tool_calls: [call("c1", "add_event", { name: "Brunch", start: "11am" }), call("c2", "add_event", "{oops"), call("c3", "no_such_tool", {})] },
      { content: "", tool_calls: [call("c4", "add_event", { name: "Brunch", start: "11:00" })] },
      { content: "Added Brunch at 11:00." },
    ]);
    const { reply } = await runTurn({ settings, systemPrompt: "s", userText: "add brunch at 11am", tools: TOOLS, ctx, fetchImpl });
    expect(reply).toBe("Added Brunch at 11:00.");
    const results = requests[1].messages.filter((m) => m.role === "tool").map((m) => JSON.parse(m.content).error);
    expect(results[0]).toMatch(/HH:MM/);
    expect(results[1]).toMatch(/not valid JSON/);
    expect(results[2]).toMatch(/no tool called no_such_tool/);
    const site = await ctx.be.getDoc(`sites/${ctx.wid}`);
    expect(site.events.map((e) => [e.name, e.start])).toEqual([["Brunch", "11:00"]]);
  });

  it("asks before deleting, and does nothing when the user says no", async () => {
    const eventId = (await TOOLS.find((t) => t.name === "add_event").run({ name: "Ceremony" }, ctx)).eventId;
    const asked = [];
    const { fetchImpl, requests } = fakeDeepSeek([
      { content: "", tool_calls: [call("c1", "delete_event", { eventId })] },
      { content: "OK, I left it." },
    ]);
    await runTurn({
      settings, systemPrompt: "s", userText: "delete the ceremony", tools: TOOLS, ctx, fetchImpl,
      confirm: async (c) => (asked.push(c.label), false),
    });
    expect(asked).toEqual(["Delete the event “Ceremony” on 2026-12-11"]);
    expect((await ctx.be.getDoc(`sites/${ctx.wid}`)).events).toHaveLength(1);
    expect(JSON.parse(requests[1].messages.at(-1).content)).toMatchObject({ declined: true });

    const again = fakeDeepSeek([{ content: "", tool_calls: [call("c2", "delete_event", { eventId })] }, { content: "Deleted." }]);
    await runTurn({ settings, systemPrompt: "s", userText: "yes delete it", tools: TOOLS, ctx, fetchImpl: again.fetchImpl, confirm: async () => true });
    expect((await ctx.be.getDoc(`sites/${ctx.wid}`)).events).toHaveLength(0);
  });

  it("carries earlier turns into the next request", async () => {
    const first = fakeDeepSeek([{ content: "Hi!", reasoning_content: "greet" }]);
    const t1 = await runTurn({ settings, systemPrompt: "s", userText: "hello", tools: TOOLS, ctx, fetchImpl: first.fetchImpl });
    const second = fakeDeepSeek([{ content: "Sure." }]);
    await runTurn({ settings, systemPrompt: "s", history: t1.history, userText: "thanks", tools: TOOLS, ctx, fetchImpl: second.fetchImpl });
    expect(second.requests[0].messages).toEqual([
      { role: "system", content: "s" },
      { role: "user", content: "hello" },
      { role: "assistant", content: "Hi!", reasoning_content: "greet" },
      { role: "user", content: "thanks" },
    ]);
  });

  it("explains API failures in plain words", async () => {
    const res = (status) => () => ({ ok: false, status, json: async () => ({ error: { message: "x" } }) });
    for (const [status, re] of [[401, /rejected the API key/], [402, /out of balance/], [429, /rate-limiting/], [503, /having trouble/]]) {
      const { fetchImpl } = fakeDeepSeek([res(status)]);
      await expect(runTurn({ settings, systemPrompt: "s", userText: "hi", tools: TOOLS, ctx, fetchImpl })).rejects.toThrow(re);
    }
    await expect(runTurn({ settings: { ...settings, apiKey: "" }, systemPrompt: "s", userText: "hi", tools: TOOLS, ctx })).rejects.toThrow(/Add your DeepSeek API key/);
  });

  it("gives viewers no write tools and tells the model so", async () => {
    const { fetchImpl, requests } = fakeDeepSeek([{ content: "I can only look." }]);
    await runTurn({ settings, systemPrompt: systemPrompt({ user: alice, wedding: {}, site: {}, role: "viewer" }), userText: "add a guest", tools: toolsFor("viewer"), ctx, fetchImpl });
    const names = requests[0].tools.map((t) => t.function.name);
    expect(names).toContain("list_guests");
    expect(names).not.toContain("add_households");
    expect(requests[0].messages[0].content).toMatch(/can only view/);
  });
});
