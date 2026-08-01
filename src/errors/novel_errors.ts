/**
 * AI-Novel 错误类体系
 * 统一错误处理机制
 */

/**
 * 基础错误类
 */
export class NovelError extends Error {
  constructor(
    message: string,
    public code: string,
    public recoverable: boolean = true,
    public metadata?: Record<string, any>
  ) {
    super(message);
    this.name = this.constructor.name;
    
    // 保持堆栈跟踪
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
  
  /**
   * 转换为JSON格式（便于日志记录）
   */
  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      recoverable: this.recoverable,
      metadata: this.metadata,
      stack: this.stack
    };
  }
}

/**
 * LLM相关错误
 */
export class LLMError extends NovelError {
  constructor(
    message: string,
    public provider: string,
    public model?: string,
    public statusCode?: number
  ) {
    super(
      message,
      'LLM_ERROR',
      true, // LLM错误通常可重试
      { provider, model, statusCode }
    );
  }
}

/**
 * 验证错误
 */
export class ValidationError extends NovelError {
  constructor(
    message: string,
    public field: string,
    public value?: any,
    public schema?: any
  ) {
    super(
      message,
      'VALIDATION_ERROR',
      true,
      { field, value, schema }
    );
  }
}

/**
 * 存储错误
 */
export class StorageError extends NovelError {
  constructor(
    message: string,
    public operation: string,
    public path?: string,
    public originalError?: Error
  ) {
    super(
      message,
      'STORAGE_ERROR',
      false, // 存储错误通常不可恢复
      { operation, path, originalError: originalError?.message }
    );
  }
}

/**
 * 一致性检查错误
 */
export class ConsistencyError extends NovelError {
  constructor(
    message: string,
    public issues: Array<{
      type: string;
      severity: 'low' | 'medium' | 'high';
      message: string;
      location?: string;
    }>
  ) {
    super(
      message,
      'CONSISTENCY_ERROR',
      true, // 一致性错误可修复
      { issues }
    );
  }
}

/**
 * Agent执行错误
 */
export class AgentError extends NovelError {
  constructor(
    message: string,
    public agentName: string,
    public context?: any,
    public originalError?: Error
  ) {
    super(
      message,
      'AGENT_ERROR',
      true, // Agent错误可重试
      { agentName, context, originalError: originalError?.message }
    );
  }
}

/**
 * 配置错误
 */
export class ConfigError extends NovelError {
  constructor(
    message: string,
    public configPath: string,
    public validationErrors?: any[]
  ) {
    super(
      message,
      'CONFIG_ERROR',
      false, // 配置错误不可自动恢复
      { configPath, validationErrors }
    );
  }
}

/**
 * 内存管理错误
 */
export class MemoryError extends NovelError {
  constructor(
    message: string,
    public memoryType: 'short-term' | 'working' | 'long-term',
    public operation: string
  ) {
    super(
      message,
      'MEMORY_ERROR',
      true,
      { memoryType, operation }
    );
  }
}

/**
 * 向量存储错误
 */
export class VectorStoreError extends NovelError {
  constructor(
    message: string,
    public operation: 'search' | 'index' | 'delete',
    public collection?: string
  ) {
    super(
      message,
      'VECTOR_STORE_ERROR',
      true,
      { operation, collection }
    );
  }
}

/**
 * 工作流错误
 */
export class WorkflowError extends NovelError {
  constructor(
    message: string,
    public step: string,
    public state?: any
  ) {
    super(
      message,
      'WORKFLOW_ERROR',
      true,
      { step, state }
    );
  }
}

/**
 * 错误处理工具类
 */
export class ErrorHandler {
  /**
   * 处理错误
   */
  static handle(error: Error, context?: Record<string, any>): void {
    // 1. 转换为NovelError（如果不是）
    const novelError = error instanceof NovelError 
      ? error 
      : new NovelError(
          error.message,
          'UNKNOWN_ERROR',
          false,
          { originalError: error.name, stack: error.stack }
        );
    
    // 2. 记录日志
    this.logError(novelError, context);
    
    // 3. 根据错误类型处理
    if (!novelError.recoverable) {
      this.handleUnrecoverableError(novelError, context);
    } else {
      this.handleRecoverableError(novelError, context);
    }
  }
  
  /**
   * 记录错误日志
   */
  private static logError(error: NovelError, context?: Record<string, any>): void {
    const logEntry = {
      ...error.toJSON(),
      context,
      timestamp: new Date().toISOString()
    };
    
    // 根据错误级别选择输出方式
    if (error.code === 'ERROR' || error.code === 'STORAGE_ERROR') {
      console.error('[ERROR]', logEntry);
    } else if (error.code === 'WARNING' || error.code === 'VALIDATION_ERROR') {
      console.warn('[WARN]', logEntry);
    } else {
      console.log('[INFO]', logEntry);
    }
    
    // TODO: 可以发送到日志服务
    // sendToLoggingService(logEntry);
  }
  
  /**
   * 处理不可恢复错误
   */
  private static handleUnrecoverableError(error: NovelError, context?: Record<string, any>): void {
    // 1. 清理资源
    this.cleanupResources();
    
    // 2. 保存状态（用于恢复）
    this.saveState(context);
    
    // 3. 退出程序（如果是CLI）
    if (context?.isCLI) {
      process.exit(1);
    }
    
    // 4. 抛出让调用者知道
    throw error;
  }
  
  /**
   * 处理可恢复错误
   */
  private static handleRecoverableError(error: NovelError, context?: Record<string, any>): void {
    // 1. 尝试重试（如果是网络错误）
    if (this.shouldRetry(error) && context?.retryCount < 3) {
      console.log(`[RETRY] Retrying operation... (attempt ${context.retryCount + 1}/3)`);
      // 重试逻辑由调用者实现
    }
    
    // 2. 降级处理
    if (context?.fallback) {
      console.log('[FALLBACK] Using fallback strategy');
      // 执行降级逻辑
    }
    
    // 3. 继续执行（记录错误但不中断）
    console.log('[CONTINUE] Continuing despite error');
  }
  
  /**
   * 判断是否应该重试
   */
  private static shouldRetry(error: NovelError): boolean {
    const retryableCodes = [
      'LLM_ERROR',
      'VECTOR_STORE_ERROR',
      'AGENT_ERROR',
      'MEMORY_ERROR'
    ];
    
    return retryableCodes.includes(error.code);
  }
  
  /**
   * 清理资源
   */
  private static cleanupResources(): void {
    // TODO: 关闭文件句柄、网络连接等
    console.log('[CLEANUP] Cleaning up resources...');
  }
  
  /**
   * 保存状态
   */
  private static saveState(context?: Record<string, any>): void {
    if (!context) return;
    
    const state = {
      timestamp: new Date().toISOString(),
      context,
      // 提取关键状态信息
      novelName: context.novelConfig?.name,
      currentStep: context.currentStep,
      completedChapters: context.completedChapters?.length
    };
    
    try {
      // 保存到文件
      const fs = require('fs');
      const path = require('path');
      const statePath = path.join(process.cwd(), '.novel-state-backup.json');
      fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
      console.log(`[STATE] State saved to ${statePath}`);
    } catch (error) {
      console.error('[STATE] Failed to save state:', error);
    }
  }
}

/**
 * 错误工厂（用于创建常见错误）
 */
export class ErrorFactory {
  /**
   * 创建LLM错误
   */
  static llmError(message: string, provider: string, statusCode?: number): LLMError {
    return new LLMError(message, provider, undefined, statusCode);
  }
  
  /**
   * 创建验证错误
   */
  static validationError(message: string, field: string, value?: any): ValidationError {
    return new ValidationError(message, field, value);
  }
  
  /**
   * 创建存储错误
   */
  static storageError(message: string, operation: string, path?: string): StorageError {
    return new StorageError(message, operation, path);
  }
  
  /**
   * 创建Agent错误
   */
  static agentError(message: string, agentName: string, context?: any): AgentError {
    return new AgentError(message, agentName, context);
  }
}
