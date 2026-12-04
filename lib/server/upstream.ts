import { config } from "@/lib/config";

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface UpstreamInput {
  model: string;
  messages: ChatMessage[];
  maxTokens: number;
  temperature: number;
}

export interface UpstreamOutput {
  content: string;
  promptTokens: number;
  completionTokens: number;
  finishReason: string;
  engine: "ollama" | "mock";
  upstreamModel: string;
}

export class UpstreamError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(message: string, code = "upstream_error", statusCode = 502) {
    super(message);
    this.name = "UpstreamError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface Upstream {
  complete(input: UpstreamInput): Promise<UpstreamOutput>;
}

/** Cheap token estimate used for admission control and offline providers. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimatePromptTokens(messages: ChatMessage[]): number {
  const text = messages.map((message) => `${message.role}: ${message.content}`).join("\n");
  return Math.max(1, estimateTokens(text));
}

/**
 * Ollama's native /api/chat returns real token counts (`prompt_eval_count`,
 * `eval_count`) so metering is based on upstream truth, not an estimate.
 */
export const ollamaUpstream: Upstream = {
  async complete(input) {
    const url = `${config.ollamaBaseUrl}/api/chat`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: input.model,
          messages: input.messages,
          stream: false,
          keep_alive: "30m",
          options: {
            temperature: input.temperature,
            num_predict: input.maxTokens,
          },
        }),
        signal: AbortSignal.timeout(config.llmTimeoutMs),
      });
    } catch (error) {
      const message =
        error instanceof Error && error.name === "TimeoutError"
          ? `Local model timed out after ${Math.round(config.llmTimeoutMs / 1000)}s.`
          : `Could not reach the local model at ${config.ollamaBaseUrl}.`;
      throw new UpstreamError(message, "upstream_unreachable");
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new UpstreamError(
        `Model provider returned HTTP ${response.status}. ${text.slice(0, 300)}`.trim(),
        "upstream_error",
        502,
      );
    }

    const data = (await response.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
      done_reason?: string;
      model?: string;
    };

    const content = data.message?.content ?? "";
    if (!content) {
      throw new UpstreamError("Model returned an empty completion.", "empty_completion");
    }

    return {
      content,
      promptTokens: data.prompt_eval_count ?? estimatePromptTokens(input.messages),
      completionTokens: data.eval_count ?? estimateTokens(content),
      finishReason: data.done_reason === "length" ? "length" : "stop",
      engine: "ollama",
      upstreamModel: data.model ?? input.model,
    };
  },
};

/** Deterministic provider for tests, CI and fully offline demos. */
export function createMockUpstream(): Upstream {
  return {
    async complete(input) {
      const lastUser = [...input.messages].reverse().find((message) => message.role === "user");
      const prompt = lastUser?.content ?? "";
      const lower = prompt.toLowerCase();
      let content: string;
      if (lower.includes("json")) {
        content = '{"ok":true,"service":"tokenledger","mode":"mock"}';
      } else if (lower.includes("summar")) {
        content =
          "TokenLedger meters every model call, enforces plan quotas before generation, and bills overage at the plan rate.";
      } else {
        content =
          `TokenLedger mock completion. You asked: "${prompt.slice(0, 140)}". ` +
          "Metering, quota checks and idempotency all ran for real.";
      }
      return {
        content,
        promptTokens: estimatePromptTokens(input.messages),
        completionTokens: estimateTokens(content),
        finishReason: "stop",
        engine: "mock",
        upstreamModel: input.model,
      };
    },
  };
}

export function defaultUpstream(): Upstream {
  return config.llmMode === "mock" ? createMockUpstream() : ollamaUpstream;
}
