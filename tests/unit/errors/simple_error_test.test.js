"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const novel_errors_1 = require("../../../src/errors/novel_errors");
describe('Simple Error Tests', () => {
    describe('NovelError basic', () => {
        it('should create basic error', () => {
            const error = new novel_errors_1.NovelError('Something went wrong', 'TEST_ERROR');
            expect(error.message).toBe('Something went wrong');
            expect(error.code).toBe('TEST_ERROR');
            expect(error.recoverable).toBe(true);
            expect(error.name).toBe('NovelError');
        });
    });
    describe('LLMError', () => {
        it('should create LLM error', () => {
            const error = new novel_errors_1.LLMError('API timeout', 'deepseek', 'deepseek-chat', 408);
            expect(error.message).toBe('API timeout');
            expect(error.provider).toBe('deepseek');
            expect(error.statusCode).toBe(408);
            expect(error.code).toBe('LLM_ERROR');
        });
    });
    describe('ValidationError', () => {
        it('should create validation error', () => {
            const error = new novel_errors_1.ValidationError('Invalid field', 'chapter.title', '', { minLength: 1 });
            expect(error.field).toBe('chapter.title');
            expect(error.code).toBe('VALIDATION_ERROR');
        });
    });
    describe('ErrorFactory', () => {
        it('should create LLM error', () => {
            const error = novel_errors_1.ErrorFactory.llmError('API error', 'deepseek', 500);
            expect(error).toBeInstanceOf(novel_errors_1.LLMError);
            expect(error.message).toBe('API error');
            expect(error.provider).toBe('deepseek');
            expect(error.statusCode).toBe(500);
        });
    });
});
//# sourceMappingURL=simple_error_test.test.js.map