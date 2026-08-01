"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const novel_errors_1 = require("../../../src/errors/novel_errors");
// Mock console methods
const mockConsoleLog = jest.spyOn(console, 'log').mockImplementation();
const mockConsoleError = jest.spyOn(console, 'error').mockImplementation();
const mockConsoleWarn = jest.spyOn(console, 'warn').mockImplementation();
describe('Error Classes', () => {
    describe('NovelError', () => {
        it('should create basic error', () => {
            const error = new novel_errors_1.NovelError('Something went wrong', 'TEST_ERROR');
            expect(error.message).toBe('Something went wrong');
            expect(error.code).toBe('TEST_ERROR');
            expect(error.recoverable).toBe(true);
            expect(error.name).toBe('NovelError');
        });
        it('should create non-recoverable error', () => {
            const error = new novel_errors_1.NovelError('Fatal error', 'FATAL_ERROR', false);
            expect(error.recoverable).toBe(false);
        });
        it('should include metadata', () => {
            const metadata = { key: 'value' };
            const error = new novel_errors_1.NovelError('Error with metadata', 'TEST_ERROR', true, metadata);
            expect(error.metadata).toEqual(metadata);
        });
        it('should convert to JSON', () => {
            const error = new novel_errors_1.NovelError('Test error', 'TEST_ERROR', true, { foo: 'bar' });
            const json = error.toJSON();
            expect(json).toHaveProperty('name', 'NovelError');
            expect(json).toHaveProperty('code', 'TEST_ERROR');
            expect(json).toHaveProperty('message', 'Test error');
            expect(json).toHaveProperty('recoverable', true);
            expect(json).toHaveProperty('metadata', { foo: 'bar' });
            expect(json).toHaveProperty('stack');
        });
    });
    describe('LLMError', () => {
        it('should create LLM error', () => {
            const error = new novel_errors_1.LLMError('API timeout', 'deepseek', 'deepseek-chat', 408);
            expect(error).toBeInstanceOf(novel_errors_1.NovelError);
            expect(error).toBeInstanceOf(novel_errors_1.LLMError);
            expect(error.provider).toBe('deepseek');
            expect(error.model).toBe('deepseek-chat');
            expect(error.statusCode).toBe(408);
            expect(error.code).toBe('LLM_ERROR');
            expect(error.recoverable).toBe(true);
        });
    });
    describe('ValidationError', () => {
        it('should create validation error', () => {
            const error = new novel_errors_1.ValidationError('Invalid field', 'chapter.title', '', { minLength: 1 });
            expect(error).toBeInstanceOf(novel_errors_1.NovelError);
            expect(error).toBeInstanceOf(novel_errors_1.ValidationError);
            expect(error.field).toBe('chapter.title');
            expect(error.value).toBe('');
            expect(error.schema).toEqual({ minLength: 1 });
            expect(error.code).toBe('VALIDATION_ERROR');
        });
    });
    describe('StorageError', () => {
        it('should create storage error', () => {
            const originalError = new Error('Disk full');
            const error = new novel_errors_1.StorageError('Write failed', 'writeFile', '/path/to/file', originalError);
            expect(error).toBeInstanceOf(novel_errors_1.NovelError);
            expect(error).toBeInstanceOf(novel_errors_1.StorageError);
            expect(error.operation).toBe('writeFile');
            expect(error.path).toBe('/path/to/file');
            expect(error.recoverable).toBe(false);
            expect(error.code).toBe('STORAGE_ERROR');
        });
    });
    describe('ConsistencyError', () => {
        it('should create consistency error', () => {
            const issues = [
                {
                    type: 'character-inconsistency',
                    severity: 'high',
                    message: 'Character age mismatch',
                    location: 'chapter.3'
                }
            ];
            const error = new novel_errors_1.ConsistencyError('Consistency check failed', issues);
            expect(error).toBeInstanceOf(novel_errors_1.NovelError);
            expect(error).toBeInstanceOf(novel_errors_1.ConsistencyError);
            expect(error.issues).toEqual(issues);
            expect(error.recoverable).toBe(true);
        });
    });
    describe('AgentError', () => {
        it('should create agent error', () => {
            const context = { chapterNumber: 1 };
            const error = new novel_errors_1.AgentError('Generation failed', 'creative', context);
            expect(error).toBeInstanceOf(novel_errors_1.NovelError);
            expect(error).toBeInstanceOf(novel_errors_1.AgentError);
            expect(error.agentName).toBe('creative');
            expect(error.context).toEqual(context);
            expect(error.recoverable).toBe(true);
        });
    });
});
describe('ErrorHandler', () => {
    let consoleLogSpy;
    let consoleErrorSpy;
    let consoleWarnSpy;
    let processExitSpy;
    beforeEach(() => {
        consoleLogSpy = jest.spyOn(console, 'log').mockImplementation();
        consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
        consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();
        processExitSpy = jest.spyOn(process, 'exit').mockImplementation();
    });
    afterEach(() => {
        consoleLogSpy.mockRestore();
        consoleErrorSpy.mockRestore();
        consoleWarnSpy.mockRestore();
        processExitSpy.mockRestore();
    });
    describe('handle', () => {
        it('should handle NovelError', () => {
            const error = new novel_errors_1.NovelError('Test error', 'TEST_ERROR');
            const context = { isCLI: true };
            novel_errors_1.ErrorHandler.handle(error, context);
            expect(consoleLogSpy).toHaveBeenCalled();
            expect(processExitSpy).not.toHaveBeenCalled(); // recoverable
        });
        it('should handle non-NovelError', () => {
            const error = new Error('Unknown error');
            const context = { isCLI: true };
            novel_errors_1.ErrorHandler.handle(error, context);
            expect(consoleLogSpy).toHaveBeenCalled();
            const callArgs = consoleLogSpy.mock.calls[0][0];
            expect(callArgs).toContain('UNKNOWN_ERROR');
        });
        it('should exit on unrecoverable error in CLI', () => {
            const error = new novel_errors_1.NovelError('Fatal error', 'FATAL_ERROR', false);
            const context = { isCLI: true };
            expect(() => novel_errors_1.ErrorHandler.handle(error, context)).toThrow();
        });
        it('should not exit on recoverable error', () => {
            const error = new novel_errors_1.NovelError('Recoverable error', 'RECOVERABLE_ERROR', true);
            const context = { isCLI: true };
            novel_errors_1.ErrorHandler.handle(error, context);
            expect(processExitSpy).not.toHaveBeenCalled();
        });
    });
    describe('shouldRetry', () => {
        it('should return true for retryable errors', () => {
            const errors = [
                new novel_errors_1.LLMError('API error', 'deepseek'),
                new novel_errors_1.AgentError('Agent failed', 'creative'),
                new VectorStoreError('Search failed', 'search')
            ];
            errors.forEach(error => {
                // @ts-ignore - accessing private method for testing
                expect(novel_errors_1.ErrorHandler.shouldRetry(error)).toBe(true);
            });
        });
        it('should return false for non-retryable errors', () => {
            const errors = [
                new novel_errors_1.ValidationError('Invalid data', 'field'),
                new novel_errors_1.StorageError('Disk full', 'writeFile')
            ];
            errors.forEach(error => {
                // @ts-ignore
                expect(novel_errors_1.ErrorHandler.shouldRetry(error)).toBe(false);
            });
        });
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
    it('should create validation error', () => {
        const error = novel_errors_1.ErrorFactory.validationError('Invalid field', 'chapter.title', '');
        expect(error).toBeInstanceOf(novel_errors_1.ValidationError);
        expect(error.field).toBe('chapter.title');
    });
    it('should create storage error', () => {
        const error = novel_errors_1.ErrorFactory.storageError('Write failed', 'writeFile', '/path');
        expect(error).toBeInstanceOf(novel_errors_1.StorageError);
        expect(error.operation).toBe('writeFile');
    });
    it('should create agent error', () => {
        const error = novel_errors_1.ErrorFactory.agentError('Failed', 'creative', { chapter: 1 });
        expect(error).toBeInstanceOf(novel_errors_1.AgentError);
        expect(error.agentName).toBe('creative');
    });
});
//# sourceMappingURL=novel_errors.test.js.map