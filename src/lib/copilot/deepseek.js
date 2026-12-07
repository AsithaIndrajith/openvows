// deepseek.js: a thin client for DeepSeek's OpenAI-compatible chat API.
//
// Called straight from the browser (DeepSeek allows it via CORS) with the
// user's own key, so OpenVows needs no server and no shared secret.

export const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";

export const MODELS = [
  { id: "deepseek-flash", label: "DeepSeek Flash — fast & cheap (recommended)" },
  { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro — smarter, slower" },
];

// reasoning_effort: "none" turns thinking off; the others think first.
export const EFFORTS = [
  { id: "none", label: "Off — quickest" },
  { id: "low", label: "Low (recommended)" },
  { id: "high", label: "High — most careful" },
];

export const DEFAULT_SETTINGS = { model: "deepseek-flash", effort: "low" };

export class DeepSeekError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function explain(status, body) {
  const detail = body?.error?.message || "";
  if (status === 401) return "DeepSeek rejected the API key. Check it in Copilot settings.";
  if (status === 402) return "Your DeepSeek account is out of balance. Top it up at platform.deepseek.com.";
  if (status === 429) return "DeepSeek is rate-limiting requests. Wait a moment and try again.";
  if (status >= 500) return "DeepSeek is having trouble right now. Try again in a minute.";
  return `DeepSeek error ${status}${detail ? `: ${detail}` : ""}`;
}

/**
 * One chat completion. Returns the first choice's message
 * ({ content, reasoning_content, tool_calls }).
 */
export async function chatCompletion({ apiKey, model, effort, messages, tools, signal, fetchImpl = globalThis.fetch }) {
  if (!apiKey) throw new DeepSeekError("Add your DeepSeek API key in Copilot settings first.", 0);
  let res;
  try {
    res = await fetchImpl(DEEPSEEK_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: model || DEFAULT_SETTINGS.model,
        messages,
        ...(tools?.length ? { tools, tool_choice: "auto" } : {}),
        reasoning_effort: effort || DEFAULT_SETTINGS.effort,
        max_tokens: 8192,
        stream: false,
      }),
      signal,
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new DeepSeekError("Couldn't reach DeepSeek. Check your connection.", 0);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) throw new DeepSeekError(explain(res.status, body), res.status);
  const message = body?.choices?.[0]?.message;
  if (!message) throw new DeepSeekError("DeepSeek returned an empty response.", res.status);
  return { message, usage: body.usage };
}
