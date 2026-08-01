"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("../../../src/llm/client");
const novel_errors_1 = require("../../../src/errors/novel_errors");
// Mock OpenAI and Anthropic
jest.mock('openai');
jest.mock('@anthropic-ai/sdk');
describe('LLM Client Error Handling', () => {
    describe('OpenAIClient', () => {
        it('should throw LLMError when API returns empty content', async () => {
            const client = new client_1.OpenAIClient('test-key', 'gpt-4');
            // Mock the client to return empty content
            client.client = {
                chat: {
                    completions: {
                        create: jest.fn().mockResolvedValue({
                            choices: [{ message: { content: null } }]
                        })
                    }
                }
            };
            await expect(client.chat({ userPrompt: 'test' })).rejects.toThrow(novel_errors_1.LLMError);
        });
        it('should throw LLMError when API call fails', async () => {
            const client = new client_1.OpenAIClient('test-key', 'gpt-4');
            const apiError = new Error('Network timeout');
            apiError.status = 408;
            client.client = {
                chat: {
                    completions: {
                        create: jest.fn().mockRejectedValue(apiError)
                    }
                }
            };
            try {
                await client.chat({ userPrompt: 'test' });
                fail('Should have thrown LLMError');
            }
            catch (error) {
                expect(error).toBeInstanceOf(novel_errors_1.LLMError);
                expect(error.provider).toBe('openai');
                expect(error.statusCode).toBe(408);
            }
        });
    });
    describe('ClaudeClient', () => {
        it('should throw LLMError when API returns invalid content', async () => {
            const client = new client_1.ClaudeClient('test-key', 'claude-3-opus');
            client.client = {
                messages: {
                    create: jest.fn().mockResolvedValue({
                        content: [{ type: 'invalid' }]
                    })
                }
            };
            await expect(client.chat({ userPrompt: 'test' })).rejects.toThrow(novel_errors_1.LLMError);
        });
    });
    describe('DeepSeekClient', () => {
        it('should handle DeepSeek API errors correctly', async () => {
            const client = new client_1.DeepSeekClient('test-key', 'deepseek-chat');
            const apiError = new Error('Rate limit exceeded');
            apiError.status = 429;
            client.client = {
                chat: {
                    completions: {
                        create: jest.fn().mockRejectedValue(apiError)
                    }
                }
            };
            try {
                await client.chat({ userPrompt: 'test' });
                fail('Should have thrown LLMError');
            }
            catch (error) {
                expect(error).toBeInstanceOf(novel_errors_1.LLMError);
                expect(error.provider).toBe('deepseek');
                expect(error.statusCode).toBe(429);
                expect(error.recoverable).toBe(true);
            }
        });
    });
});
//# sourceMappingURL=client.test.js.map