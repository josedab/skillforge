// Type declarations for optional AI SDK dependencies
// These allow TypeScript to compile even when the SDKs aren't installed

declare module 'openai' {
  interface ChatCompletion {
    choices: Array<{
      message: { content: string | null };
      finish_reason: string;
    }>;
    model: string;
    usage?: {
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens: number;
    };
  }

  interface ChatCompletionCreateParams {
    model: string;
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    max_tokens?: number;
    temperature?: number;
  }

  export default class OpenAI {
    constructor(config: { apiKey: string });
    chat: {
      completions: {
        create(params: ChatCompletionCreateParams): Promise<ChatCompletion>;
      };
    };
  }
}

declare module '@anthropic-ai/sdk' {
  interface MessageResponse {
    content: Array<{ type: string; text: string }>;
    model: string;
    stop_reason: string | null;
    usage?: {
      input_tokens: number;
      output_tokens: number;
    };
  }

  interface MessageCreateParams {
    model: string;
    max_tokens: number;
    system?: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  }

  export default class Anthropic {
    constructor(config: { apiKey: string });
    messages: {
      create(params: MessageCreateParams): Promise<MessageResponse>;
    };
  }
}
