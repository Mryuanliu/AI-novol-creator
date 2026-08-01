// src/utils/token_optimizer.ts

/**
 * Token 估算器
 */
export class TokenEstimator {
  private static readonly CHINESE_CHAR_TOKEN_RATIO = 1.5; // 中文 1 字 ≈ 1.5 tokens
  private static readonly ENGLISH_WORD_TOKEN_RATIO = 1.3; // 英文 1 词 ≈ 1.3 tokens
  private static readonly PUNCTUATION_TOKEN_RATIO = 0.5; // 标点符号平均 0.5 tokens

  /**
   * 估算文本的 Token 数量
   */
  static estimate(text: string): number {
    // 中文
    const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    // 英文单词
    const englishWords = (text.match(/[a-zA-Z]+/g) || []).length;
    // 标点符号
    const punctuations = (text.match(/[，。！？；：""''【】《》、,.;:?!'"(){}\[\]]/g) || []).length;

    return Math.floor(
      chineseChars * this.CHINESE_CHAR_TOKEN_RATIO +
      englishWords * this.ENGLISH_WORD_TOKEN_RATIO +
      punctuations * this.PUNCTUATION_TOKEN_RATIO
    );
  }

  /**
   * 批量估算
   */
  static estimateMultiple(texts: string[]): Map<string, number> {
    const result = new Map<string, number>();
    for (const text of texts) {
      result.set(text, this.estimate(text));
    }
    return result;
  }

  /**
   * 截断文本到指定 Token 数量
   */
  static truncate(text: string, maxTokens: number): string {
    const totalTokens = this.estimate(text);
    if (totalTokens <= maxTokens) {
      return text;
    }

    // 按比例截断
    const ratio = maxTokens / totalTokens;
    const targetLength = Math.floor(text.length * ratio);

    // 尝试在句子边界截断
    const truncated = text.substring(0, targetLength);
    const lastSentenceEnd = Math.max(
      truncated.lastIndexOf('。'),
      truncated.lastIndexOf('！'),
      truncated.lastIndexOf('？'),
      truncated.lastIndexOf('.')
    );

    if (lastSentenceEnd > targetLength * 0.8) {
      return truncated.substring(0, lastSentenceEnd + 1);
    }

    return truncated + '...';
  }

  /**
   * 获取 Token 使用统计
   */
  static getStats(text: string): {
    total: number;
    chinese: number;
    english: number;
    punctuation: number;
    breakdown: string;
  } {
    const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    const englishWords = (text.match(/[a-zA-Z]+/g) || []).length;
    const punctuations = (text.match(/[，。！？；：""''【】《》、,.;:?!'"(){}\[\]]/g) || []).length;

    const chineseTokens = Math.floor(chineseChars * this.CHINESE_CHAR_TOKEN_RATIO);
    const englishTokens = Math.floor(englishWords * this.ENGLISH_WORD_TOKEN_RATIO);
    const punctuationTokens = Math.floor(punctuations * this.PUNCTUATION_TOKEN_RATIO);

    return {
      total: chineseTokens + englishTokens + punctuationTokens,
      chinese: chineseTokens,
      english: englishTokens,
      punctuation: punctuationTokens,
      breakdown: `中文: ${chineseChars}字 (${chineseTokens} tokens), 英文: ${englishWords}词 (${englishTokens} tokens), 标点: ${punctuations}个 (${punctuationTokens} tokens)`
    };
  }
}

/**
 * 智能上下文选择器
 */
export interface ContextSelectionConfig {
  maxTotalTokens: number;
  characterContextWeight: number;
  storyContextWeight: number;
  recentChaptersWeight: number;
  maxCharacterTokens?: number;
  maxStoryTokens?: number;
}

export interface SelectedContext {
  characterContext: string;
  storyContext: string;
  tokenStats: {
    characterTokens: number;
    storyTokens: number;
    totalTokens: number;
  };
}

export class ContextSelector {
  private config: ContextSelectionConfig;
  private estimator: typeof TokenEstimator;

  constructor(config: ContextSelectionConfig) {
    this.config = config;
    this.estimator = TokenEstimator;
  }

  /**
   * 智能选择上下文
   */
  select(
    options: {
      characterContexts: Array<{ id: string; content: string; priority: number }>;
      storyContexts: Array<{ id: string; content: string; priority: number }>;
    }
  ): SelectedContext {
    // 计算预算
    const characterBudget = Math.floor(this.config.maxTotalTokens * this.config.characterContextWeight);
    const storyBudget = this.config.maxTotalTokens - characterBudget;

    // 选择角色上下文
    const characterContext = this.selectTopContexts(
      options.characterContexts,
      characterBudget
    );

    // 选择故事上下文
    const storyContext = this.selectTopContexts(
      options.storyContexts,
      storyBudget
    );

    // 统计
    const characterTokens = this.estimator.estimate(characterContext);
    const storyTokens = this.estimator.estimate(storyContext);

    return {
      characterContext,
      storyContext,
      tokenStats: {
        characterTokens,
        storyTokens,
        totalTokens: characterTokens + storyTokens
      }
    };
  }

  /**
   * 按优先级和预算选择上下文
   */
  private selectTopContexts(
    contexts: Array<{ id: string; content: string; priority: number }>,
    budget: number
  ): string {
    // 按优先级排序
    const sorted = [...contexts].sort((a, b) => b.priority - a.priority);

    let result = '';
    let usedTokens = 0;

    for (const ctx of sorted) {
      const tokens = this.estimator.estimate(ctx.content);

      if (usedTokens + tokens <= budget) {
        result += ctx.content + '\n';
        usedTokens += tokens;
      } else {
        // 尝试截断
        const remaining = budget - usedTokens;
        if (remaining > 100) {
          const truncated = this.estimator.truncate(ctx.content, remaining);
          result += truncated + '\n';
          usedTokens += this.estimator.estimate(truncated);
        }
        break;
      }
    }

    return result;
  }
}

/**
 * 增量记忆提取器
 */
export interface IncrementalExtractionConfig {
  enabled: boolean;
  changeThreshold: number; // 变化阈值 (0-1)
}

export interface ExtractionDiff {
  hasSignificantChange: boolean;
  changePercentage: number;
  changes: Array<{
    type: 'character' | 'plot' | 'setting';
    description: string;
  }>;
}

export class IncrementalExtractor {
  private config: IncrementalExtractionConfig;

  constructor(config: IncrementalExtractionConfig) {
    this.config = config;
  }

  /**
   * 比较新旧记忆，检测变化
   */
  compare(newMemory: string, oldMemory: string): ExtractionDiff {
    if (!this.config.enabled || !oldMemory) {
      return {
        hasSignificantChange: true,
        changePercentage: 1,
        changes: [{ type: 'plot', description: '首次提取' }]
      };
    }

    // 简单的文本差异检测
    const newTokens = TokenEstimator.estimate(newMemory);
    const oldTokens = TokenEstimator.estimate(oldMemory);
    const lengthRatio = Math.abs(newTokens - oldTokens) / Math.max(newTokens, oldTokens);

    // 内容相似度检测（简化版）
    const commonWords = this.findCommonWords(newMemory, oldMemory);
    const similarityRatio = commonWords / Math.max(newTokens, oldTokens);

    const changePercentage = 1 - similarityRatio;
    const hasSignificantChange = changePercentage > this.config.changeThreshold;

    const changes: Array<{ type: 'character' | 'plot' | 'setting'; description: string }> = [];

    if (lengthRatio > 0.3) {
      changes.push({ type: 'plot', description: `内容长度变化 ${(lengthRatio * 100).toFixed(1)}%` });
    }

    if (changePercentage > 0.5) {
      changes.push({ type: 'plot', description: `内容变化 ${(changePercentage * 100).toFixed(1)}%` });
    }

    // 检测角色变化
    const newChars = this.extractCharacterNames(newMemory);
    const oldChars = this.extractCharacterNames(oldMemory);
    if (newChars.length !== oldChars.length) {
      changes.push({ type: 'character', description: `角色数量变化: ${oldChars.length} → ${newChars.length}` });
    }

    return {
      hasSignificantChange,
      changePercentage,
      changes
    };
  }

  /**
   * 查找共同词汇（简化版相似度计算）
   */
  private findCommonWords(text1: string, text2: string): number {
    const words1 = new Set(text1.split(/[\s,。，！？；：]+/));
    const words2 = new Set(text2.split(/[\s,。，！？；：]+/));

    let common = 0;
    for (const word of words1) {
      if (words2.has(word) && word.length > 1) {
        common += word.length;
      }
    }

    return common;
  }

  /**
   * 提取角色名称（简化版）
   */
  private extractCharacterNames(text: string): string[] {
    // 简单提取：连续的中文字符（2-4个）
    const matches = text.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
    return [...new Set(matches)].slice(0, 20); // 限制数量
  }
}

/**
 * Prompt 缓存器
 */
export class PromptCache {
  private cache: Map<string, { content: string; timestamp: number; hits: number }>;
  private maxEntries: number;
  private ttl: number; // Time to live in milliseconds

  constructor(maxEntries: number = 100, ttl: number = 3600000) {
    this.cache = new Map();
    this.maxEntries = maxEntries;
    this.ttl = ttl;
  }

  /**
   * 生成缓存键
   */
  private generateKey(parts: Array<string | number | object>): string {
    return JSON.stringify(parts);
  }

  /**
   * 获取缓存
   */
  get(parts: Array<string | number | object>): string | null {
    const key = this.generateKey(parts);
    const entry = this.cache.get(key);

    if (!entry) {
      return null;
    }

    // 检查过期
    if (Date.now() - entry.timestamp > this.ttl) {
      this.cache.delete(key);
      return null;
    }

    entry.hits++;
    console.log(`[PromptCache] 缓存命中 (key: ${key.substring(0, 20)}..., hits: ${entry.hits})`);
    return entry.content;
  }

  /**
   * 设置缓存
   */
  set(parts: Array<string | number | object>, content: string): void {
    const key = this.generateKey(parts);

    // 如果达到最大容量，删除最少使用的条目
    if (this.cache.size >= this.maxEntries) {
      let minHits = Infinity;
      let keyToDelete = '';

      for (const [k, entry] of this.cache.entries()) {
        if (entry.hits < minHits) {
          minHits = entry.hits;
          keyToDelete = k;
        }
      }

      if (keyToDelete) {
        this.cache.delete(keyToDelete);
      }
    }

    this.cache.set(key, {
      content,
      timestamp: Date.now(),
      hits: 0
    });
  }

  /**
   * 清空缓存
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * 获取缓存统计
   */
  getStats(): {
    size: number;
    hits: number;
    hitRate: number;
  } {
    let totalHits = 0;
    for (const entry of this.cache.values()) {
      totalHits += entry.hits;
    }

    return {
      size: this.cache.size,
      hits: totalHits,
      hitRate: totalHits / (totalHits + this.cache.size)
    };
  }
}
