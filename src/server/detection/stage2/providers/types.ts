export interface LLMRequest {
  prompt: string;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  responseSchema?: unknown;
  thinkingBudget?: number;
}

export interface LLMResponse {
  text: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  latencyMs: number;
  model: string;
}

export interface LLMProvider {
  id: string;
  model?: string;
  call(req: LLMRequest, apiKey: string): Promise<LLMResponse>;
  estimateCostUsd(promptTokens: number, completionTokens: number): number;
}
