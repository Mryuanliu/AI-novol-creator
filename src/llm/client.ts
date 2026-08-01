// src/llm/client.ts
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

export abstract class BaseLLMClient {
  abstract chat(options: ChatOptions): Promise<string>;
  abstract chatStream(options: ChatOptions): AsyncGenerator<string, void, unknown>;
}

export class OpenAIClient extends BaseLLMClient {
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model: string = 'gpt-4') {
    super();
    this.client = new OpenAI({ apiKey });
    this.model = model;
  }

  async chat(options: ChatOptions): Promise<string> {
    const messages: ChatMessage[] = [];

    if (options.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt });
    }
    messages.push({ role: 'user', content: options.userPrompt });

    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 4000
      });

      return response.choices[0].message.content || '';
    } catch (error) {
      throw new Error(`OpenAI API调用失败: ${error instanceof Error ? error.message : '未知错误'}`);
    }
  }

  async *chatStream(options: ChatOptions): AsyncGenerator<string, void, unknown> {
    const messages: ChatMessage[] = [];

    if (options.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt });
    }
    messages.push({ role: 'user', content: options.userPrompt });

    try {
      const stream = await this.client.chat.completions.create({
        model: this.model,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 4000,
        stream: true
      });

      for await (const chunk of stream) {
        const content = chunk.choices[0]?.delta?.content;
        if (content) {
          yield content;
        }
      }
    } catch (error) {
      throw new Error(`OpenAI流式API调用失败: ${error instanceof Error ? error.message : '未知错误'}`);
    }
  }
}

export class ClaudeClient extends BaseLLMClient {
  private client: Anthropic;
  private model: string;

  constructor(apiKey: string, model: string = 'claude-3-opus-20240229') {
    super();
    this.client = new Anthropic({ apiKey });
    this.model = model;
  }

  async chat(options: ChatOptions): Promise<string> {
    const messages: { role: 'user' | 'assistant'; content: string }[] = [];
    messages.push({ role: 'user', content: options.userPrompt });

    try {
      const response = await this.client.messages.create({
        model: this.model,
        system: options.systemPrompt,
        messages: messages,
        max_tokens: options.maxTokens ?? 4000,
        temperature: options.temperature ?? 0.7
      });

      const content = response.content[0];
      return content.type === 'text' ? content.text : '';
    } catch (error) {
      throw new Error(`Claude API调用失败: ${error instanceof Error ? error.message : '未知错误'}`);
    }
  }

  async *chatStream(options: ChatOptions): AsyncGenerator<string, void, unknown> {
    const messages: { role: 'user' | 'assistant'; content: string }[] = [];
    messages.push({ role: 'user', content: options.userPrompt });

    try {
      const stream = await this.client.messages.create({
        model: this.model,
        system: options.systemPrompt,
        messages: messages,
        max_tokens: options.maxTokens ?? 4000,
        temperature: options.temperature ?? 0.7,
        stream: true
      });

      for await (const chunk of stream) {
        if (chunk.type === 'content_block_delta') {
          if (chunk.delta.type === 'text_delta') {
            yield chunk.delta.text;
          }
        }
      }
    } catch (error) {
      throw new Error(`Claude流式API调用失败: ${error instanceof Error ? error.message : '未知错误'}`);
    }
  }
}

export class DeepSeekClient extends BaseLLMClient {
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model: string = 'deepseek-chat', baseURL: string = 'https://api.deepseek.com') {
    super();
    this.client = new OpenAI({
      apiKey,
      baseURL
    });
    this.model = model;
  }

  async chat(options: ChatOptions): Promise<string> {
    const messages: ChatMessage[] = [];

    if (options.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt });
    }
    messages.push({ role: 'user', content: options.userPrompt });

    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 4000
      });

      return response.choices[0].message.content || '';
    } catch (error) {
      throw new Error(`DeepSeek API调用失败: ${error instanceof Error ? error.message : '未知错误'}`);
    }
  }

  async *chatStream(options: ChatOptions): AsyncGenerator<string, void, unknown> {
    const messages: ChatMessage[] = [];

    if (options.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt });
    }
    messages.push({ role: 'user', content: options.userPrompt });

    try {
      const stream = await this.client.chat.completions.create({
        model: this.model,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 4000,
        stream: true
      });

      for await (const chunk of stream) {
        const content = chunk.choices[0]?.delta?.content;
        if (content) {
          yield content;
        }
      }
    } catch (error) {
      throw new Error(`DeepSeek流式API调用失败: ${error instanceof Error ? error.message : '未知错误'}`);
    }
  }
}

export class LLMClientFactory {
  static createClient(
    provider: 'openai' | 'claude' | 'deepseek',
    apiKey: string,
    model?: string,
    baseURL?: string
  ): BaseLLMClient {
    switch (provider) {
      case 'openai':
        return new OpenAIClient(apiKey, model);
      case 'claude':
        return new ClaudeClient(apiKey, model);
      case 'deepseek':
        return new DeepSeekClient(apiKey, model, baseURL);
      default:
        throw new Error(`不支持的LLM提供商: ${provider}`);
    }
  }
}
