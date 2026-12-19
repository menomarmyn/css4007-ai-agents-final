/**
 * OpenAI Chat Completions adapter with tool (function) calling.
 *
 * The existing helper in core/ai.ts sends one system + one user message and asks for JSON; the chat
 * agent needs the full conversation and tool definitions, so it has its own small adapter.
 * `fetch` is injectable so tests can simulate the API without a key or network.
 */

export type ToolCall = { id: string; name: string; arguments: string };

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type ToolSpec = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type LlmTurn = { content: string; toolCalls: ToolCall[]; usage: { inTok: number; outTok: number } };

/** Anything that turns a conversation + tool specs into the model's next turn. */
export type Llm = (messages: ChatMessage[], tools: ToolSpec[]) => Promise<LlmTurn>;

export class AgentLlmError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

export type OpenAiOptions = {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  reasoningEffort?: string;
  fetchImpl?: typeof fetch;
};

export const agentModel = () => process.env.AGENT_MODEL || process.env.AI_MODEL_FAST || "gpt-6-luna";

/**
 * Reasoning models (gpt-6-luna and newer) reject function tools in Chat Completions unless
 * reasoning is turned off. AGENT_REASONING_EFFORT=omit stops sending the field (for models that do
 * not know it); any other value is passed through. Default: "none".
 */
export const agentReasoningEffort = () => process.env.AGENT_REASONING_EFFORT || "none";

/** Builds an Llm that calls OpenAI. Retries rate limits / 5xx / timeouts up to `maxRetries` times. */
export function openAiLlm(opts: OpenAiOptions = {}): Llm {
  const apiKey = opts.apiKey ?? process.env.OPENAI_API_KEY;
  const model = opts.model ?? agentModel();
  const baseUrl = opts.baseUrl ?? process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";
  const f = opts.fetchImpl ?? fetch;
  const maxRetries = opts.maxRetries ?? 1;
  const effort = opts.reasoningEffort ?? agentReasoningEffort();

  return async (messages, tools) => {
    if (!apiKey) throw new AgentLlmError("OPENAI_API_KEY не задан — агенту нужен ключ OpenAI", false);
    let lastError: AgentLlmError | null = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await callOnce(f, baseUrl, apiKey, model, effort, messages, tools, opts.timeoutMs ?? 60000);
      } catch (e) {
        lastError = e instanceof AgentLlmError ? e : new AgentLlmError(`Сбой запроса к OpenAI: ${(e as Error).message}`, true);
        if (!lastError.retryable) throw lastError;
      }
    }
    throw lastError!;
  };
}

async function callOnce(f: typeof fetch, baseUrl: string, apiKey: string, model: string, effort: string, messages: ChatMessage[], tools: ToolSpec[], timeoutMs: number): Promise<LlmTurn> {
  let res: Response;
  try {
    res = await f(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        ...(tools.length ? { tools, tool_choice: "auto" } : {}),
        ...(effort !== "omit" ? { reasoning_effort: effort } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const name = (e as Error).name;
    throw new AgentLlmError(name === "TimeoutError" || name === "AbortError" ? "OpenAI не ответил вовремя" : `Нет соединения с OpenAI: ${(e as Error).message}`, true);
  }

  type Body = {
    choices?: { message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    error?: { message?: string };
  };
  const body = (await res.json().catch(() => null)) as Body | null;

  if (!res.ok) {
    const msg = body?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 401) throw new AgentLlmError("Неверный ключ OpenAI", false);
    if (res.status === 429 && /quota|billing|credit/i.test(msg)) throw new AgentLlmError("На счёте OpenAI закончились средства", false);
    if (res.status === 429 || res.status >= 500) throw new AgentLlmError(`OpenAI временно недоступен (${res.status})`, true);
    throw new AgentLlmError(`OpenAI отклонил запрос: ${msg}`, false);
  }

  const message = body?.choices?.[0]?.message;
  if (!message) throw new AgentLlmError("OpenAI вернул ответ неожиданного формата", true);

  const toolCalls: ToolCall[] = (message.tool_calls ?? []).map((c, i) => ({
    id: c.id ?? `call_${i}`,
    name: c.function?.name ?? "",
    arguments: c.function?.arguments ?? "{}",
  }));
  return {
    content: message.content ?? "",
    toolCalls,
    usage: { inTok: body?.usage?.prompt_tokens ?? 0, outTok: body?.usage?.completion_tokens ?? 0 },
  };
}
