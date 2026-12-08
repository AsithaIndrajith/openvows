// agent.js: the tool-calling loop.
//
// Send the conversation plus tool definitions to the model; run any tools it
// asks for; send the results back; repeat until it answers in plain text.
// Tools marked `confirm` (deletions) wait for the user to approve first.

import { chatCompletion } from "./ai.js";

const MAX_STEPS = 14;
const MAX_RESULT_CHARS = 24_000;

export function toolSchemas(tools) {
  return tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters || { type: "object", properties: {} } },
  }));
}

/** Swap em dashes for plain punctuation ("Done — added" → "Done, added"). */
export function noEmDashes(text) {
  return typeof text === "string" ? text.replace(/\s*—\s*/g, ", ").replace(/^, |, $/g, "") : text;
}

/** Apply noEmDashes to every string inside a tool's arguments. */
function cleanArgs(v) {
  if (typeof v === "string") return noEmDashes(v);
  if (Array.isArray(v)) return v.map(cleanArgs);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cleanArgs(x)]));
  return v;
}

function parseArgs(raw) {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  return JSON.parse(raw);
}

/**
 * Run one user turn.
 *
 * history: earlier API messages (user / assistant / tool), without the system prompt.
 * Returns { history, reply } where history now includes this turn.
 *
 * Every assistant message is kept whole, reasoning_content included: with
 * tools in the request, reasoning models (e.g. DeepSeek) require earlier
 * reasoning to be sent back.
 */
export async function runTurn({
  config, systemPrompt, history = [], userText, tools, ctx,
  confirm = async () => true, onStep = () => {}, signal, fetchImpl,
}) {
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const schemas = toolSchemas(tools);
  const turn = [...history, { role: "user", content: userText }];

  for (let step = 0; step < MAX_STEPS; step++) {
    const { message } = await chatCompletion({
      config,
      messages: [{ role: "system", content: systemPrompt }, ...turn],
      tools: schemas, signal, fetchImpl,
    });

    const assistant = { role: "assistant", content: message.content ?? "" };
    if (message.reasoning_content) assistant.reasoning_content = message.reasoning_content;
    if (message.tool_calls?.length) assistant.tool_calls = message.tool_calls;
    turn.push(assistant);

    if (!message.tool_calls?.length) return { history: turn, reply: noEmDashes(message.content || "") };
    if (message.content) onStep({ type: "say", text: noEmDashes(message.content) });

    for (const call of message.tool_calls) {
      if (signal?.aborted) throw Object.assign(new Error("Stopped"), { name: "AbortError" });
      const tool = byName[call.function?.name];
      let args = {};
      let result;
      let status = "done";
      try {
        args = cleanArgs(parseArgs(call.function?.arguments));
      } catch {
        result = { error: "Arguments were not valid JSON. Send them again as a JSON object." };
        status = "error";
      }
      if (!result && !tool) {
        result = { error: `There is no tool called ${call.function?.name}.` };
        status = "error";
      }
      if (!result && tool.confirm) {
        let label = tool.name;
        try {
          if (tool.label) label = await tool.label(args, ctx);
        } catch {
          /* fall back to the tool name */
        }
        const ok = await confirm({ tool, args, label });
        if (!ok) {
          result = { declined: true, message: "The user said no. Don't retry; ask what they'd like instead." };
          status = "declined";
        }
      }
      if (!result) {
        onStep({ type: "start", id: call.id, name: tool.name, args });
        try {
          result = (await tool.run(args, ctx)) ?? { ok: true };
        } catch (err) {
          result = { error: err.message || String(err) };
          status = "error";
        }
      }
      onStep({ type: "tool", id: call.id, name: call.function?.name, args, result, status });
      let content = JSON.stringify(result);
      if (content.length > MAX_RESULT_CHARS) content = `${content.slice(0, MAX_RESULT_CHARS)}… (truncated; narrow the request)`;
      turn.push({ role: "tool", tool_call_id: call.id, content });
    }
  }
  const reply = "I stopped after a lot of steps without finishing. Tell me what's left and I'll carry on.";
  turn.push({ role: "assistant", content: reply });
  return { history: turn, reply };
}
