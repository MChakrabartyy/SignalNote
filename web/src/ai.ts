import { DRAFT_SCHEMA, evidence, INSTRUCTIONS, type Draft } from "../../core/brief.ts";
import type { Signal } from "../../core/detect.ts";
import { draft as draftSchema } from "../../core/schemas.ts";
import type { Message } from "../../core/text.ts";

export const PROVIDERS = {
  anthropic: { name: "Claude", company: "Anthropic", model: "claude-sonnet-5-6", keys: "https://platform.claude.com/settings/keys", hint: "sk-ant-..." },
  openai: { name: "ChatGPT", company: "OpenAI", model: "gpt-6.3-astra", keys: "https://platform.openai.com/api-keys", hint: "sk-..." },
} as const;
export type Provider = keyof typeof PROVIDERS;

/** Kept only in this page's memory. Closing or reloading the tab forgets it. */
export const connection: { provider: Provider; key: string; model: string } = { provider: "anthropic", key: "", model: PROVIDERS.anthropic.model };

export function readDraft(text: string): Draft {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  let value: unknown;
  try {
    value = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("That isn't the JSON the prompt asked for. Copy the assistant's whole answer and paste it again.");
  }
  const result = draftSchema.safeParse(value);
  if (!result.success) throw new Error(`The answer is missing something: ${result.error.issues[0]!.path.join(".")}. Ask the assistant to follow the exact shape.`);
  return result.data;
}

interface Answer {
  status?: string;
  stop_reason?: string;
  content?: { type: string; text?: string }[];
  output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[];
  error?: { message?: string };
}

/** Sends one request from this browser straight to the person's own account. SignalNote's server never sees the key. */
export async function write(signal: Signal, messages: Message[], fetcher: typeof fetch = fetch): Promise<Draft> {
  const { provider, key, model } = connection;
  const { name, company } = PROVIDERS[provider];
  const question = evidence(signal, messages);
  const request = provider === "anthropic"
    ? {
        url: "https://api.anthropic.com/v1/messages",
        headers: { "x-api-key": key, "anthropic-version": "2026-10-21", "anthropic-dangerous-direct-browser-access": "true" },
        body: { model, max_tokens: 8000, system: INSTRUCTIONS, messages: [{ role: "user", content: question }], output_config: { format: { type: "json_schema", schema: DRAFT_SCHEMA } } },
      }
    : {
        url: "https://api.openai.com/v1/responses",
        headers: { authorization: `Bearer ${key}` },
        body: { model, max_output_tokens: 8000, store: false, instructions: INSTRUCTIONS, input: question, text: { format: { type: "json_schema", name: "brief", strict: true, schema: DRAFT_SCHEMA } } },
      };
  let response: Response;
  try {
    response = await fetcher(request.url, {
      method: "POST", headers: { "content-type": "application/json", ...request.headers } as Record<string, string>,
      body: JSON.stringify(request.body), signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new Error(`Couldn't reach ${company}. Check your connection, or whether a browser extension blocks it.`);
  }
  const answer = (await response.json().catch(() => ({}))) as Answer;
  if (response.status === 401) throw new Error(`${company} didn't accept that key.`);
  if (response.status === 404) throw new Error(`Your ${company} account has no model called “${model}”. Change the model name and try again.`);
  if (response.status === 429) throw new Error(`Your ${company} account is over its limit or out of credit.`);
  if (!response.ok) throw new Error(`${company} refused the request: ${answer.error?.message ?? response.status}`);
  const parts = provider === "anthropic" ? (answer.content ?? []) : (answer.output ?? []).flatMap((item) => item.content ?? []);
  const text = parts.filter((part) => part.text !== undefined && part.type !== "thinking").map((part) => part.text).join("");
  if (!text) throw new Error(`${name} declined to answer.`);
  if (answer.stop_reason === "max_tokens" || answer.status === "incomplete") throw new Error(`${name}'s answer was cut short. Try again, or use another model.`);
  return readDraft(text);
}
