import {
  OpenAIClient,
  ClaudeClient,
  DeepSeekClient
} from '../../../src/llm/client';
import { LLMError } from '../../../src/errors/novel_errors';

// Mock OpenAI and Anthropic
jest.mock('openai');
jest.mock('@anthropic-ai/sdk');

describe('LLM Client Error Handling', () => {
  describe('OpenAIClient', () => {
    it('should throw LLMError when API returns empty content', async () => {
      const client = new OpenAIClient('test-key', 'gpt-4');
      
      // Mock the client to return empty content
      (client as any).client = {
        chat: {
          completions: {
            create: jest.fn().mockResolvedValue({
              choices: [{ message: { content: null } }]
            })
          }
        }
      };

      await expect(
        client.chat({ userPrompt: 'test' })
      ).rejects.toThrow(LLMError);
    });

    it('should throw LLMError when API call fails', async () => {
      const client = new OpenAIClient('test-key', 'gpt-4');
      
      const apiError = new Error('Network timeout');
      (apiError as any).status = 408;
      
      (client as any).client = {
        chat: {
          completions: {
            create: jest.fn().mockRejectedValue(apiError)
          }
        }
      };

      try {
        await client.chat({ userPrompt: 'test' });
        fail('Should have thrown LLMError');
      } catch (error) {
        expect(error).toBeInstanceOf(LLMError);
        expect((error as LLMError).provider).toBe('openai');
        expect((error as LLMError).statusCode).toBe(408);
      }
    });
  });

  describe('ClaudeClient', () => {
    it('should throw LLMError when API returns invalid content', async () => {
      const client = new ClaudeClient('test-key', 'claude-3-opus');
      
      (client as any).client = {
        messages: {
          create: jest.fn().mockResolvedValue({
            content: [{ type: 'invalid' }]
          })
        }
      };

      await expect(
        client.chat({ userPrompt: 'test' })
      ).rejects.toThrow(LLMError);
    });
  });

  describe('DeepSeekClient', () => {
    it('should handle DeepSeek API errors correctly', async () => {
      const client = new DeepSeekClient('test-key', 'deepseek-chat');
      
      const apiError = new Error('Rate limit exceeded');
      (apiError as any).status = 429;
      
      (client as any).client = {
        chat: {
          completions: {
            create: jest.fn().mockRejectedValue(apiError)
          }
        }
      };

      try {
        await client.chat({ userPrompt: 'test' });
        fail('Should have thrown LLMError');
      } catch (error) {
        expect(error).toBeInstanceOf(LLMError);
        expect((error as LLMError).provider).toBe('deepseek');
        expect((error as LLMError).statusCode).toBe(429);
        expect((error as LLMError).recoverable).toBe(true);
      }
    });
  });
});