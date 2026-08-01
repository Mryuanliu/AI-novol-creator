import {
  NovelError,
  LLMError,
  ValidationError,
  ErrorFactory
} from '../../../src/errors/novel_errors';

describe('Simple Error Tests', () => {
  describe('NovelError basic', () => {
    it('should create basic error', () => {
      const error = new NovelError('Something went wrong', 'TEST_ERROR');
      
      expect(error.message).toBe('Something went wrong');
      expect(error.code).toBe('TEST_ERROR');
      expect(error.recoverable).toBe(true);
      expect(error.name).toBe('NovelError');
    });
  });
  
  describe('LLMError', () => {
    it('should create LLM error', () => {
      const error = new LLMError('API timeout', 'deepseek', 'deepseek-chat', 408);
      
      expect(error.message).toBe('API timeout');
      expect(error.provider).toBe('deepseek');
      expect(error.statusCode).toBe(408);
      expect(error.code).toBe('LLM_ERROR');
    });
  });
  
  describe('ValidationError', () => {
    it('should create validation error', () => {
      const error = new ValidationError('Invalid field', 'chapter.title', '', { minLength: 1 });
      
      expect(error.field).toBe('chapter.title');
      expect(error.code).toBe('VALIDATION_ERROR');
    });
  });
  
  describe('ErrorFactory', () => {
    it('should create LLM error', () => {
      const error = ErrorFactory.llmError('API error', 'deepseek', 500);
      
      expect(error).toBeInstanceOf(LLMError);
      expect(error.message).toBe('API error');
      expect(error.provider).toBe('deepseek');
      expect(error.statusCode).toBe(500);
    });
  });
});
