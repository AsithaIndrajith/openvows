// ai.js: a thin client for an OpenAI-compatible chat completions API with
// tool calling. Which service, model and key come from config.js (env vars set
// by whoever deploys OpenVows).

import { aiConfig } from "../config.js";

export class AiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function explain(status, body) {
  const detail = body?.error?.message || "";
  if (status === 401 || status === 403) return "The copilot isn't set up correctly (its API key was rejected). Let the site admin know.";
  if (status === 402) return "The copilot's AI account is out of credit. Let the site admin know.";
  if (status === 429) return "The copilot is busy right now. Wait a moment and try again.";
  if (status >= 500) return "The copilot's AI service is having trouble. Try again in a minute.";
  return `The copilot hit an error (${status})${detail ? `: ${detail}` : ""}`;
}

/**
 * One chat completion. Returns { message, usage } where message is the first
 * choice's message ({ content, reasoning_content, tool_calls }).
 */
export async function chatCompletion({ config = aiConfig, messages, tools, signal, fetchImpl = globalThis.fetch }) {
  if (!config.apiKey) throw new AiError("The copilot isn't set up on this site.", 0);
  let res;
  try {
    res = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        messages,
        ...(tools?.length ? { tools, tool_choice: "auto" } : {}),
        ...(config.effort ? { reasoning_effort: config.effort } : {}),
        max_tokens: 8192,
        stream: false,
      }),
      signal,
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new AiError("Couldn't reach the copilot. Check your connection.", 0);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) throw new AiError(explain(res.status, body), res.status);
  const message = body?.choices?.[0]?.message;
  if (!message) throw new AiError("The copilot got an empty reply. Try again.", res.status);
  return { message, usage: body.usage };
}
