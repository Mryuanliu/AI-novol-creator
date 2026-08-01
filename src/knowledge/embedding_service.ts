/**
 * Embedding服务 - 支持多种提供商
 * 支持本地(Ollama)、在线(Jina AI、OpenAI)多种方案
 */

export interface EmbeddingOptions {
  provider: 'ollama' | 'jina' | 'openai' | 'hybrid';
  api_key?: string;
  model?: string;
  baseURL?: string;
  fallback_api_key?: string;
}

export interface EmbeddingResult {
  embedding: number[];
  provider: string;
  model: string;
  latency: number;
}

/**
 * Ollama本地Embedding服务
 */
class OllamaEmbeddingService {
  private baseURL: string;
  private model: string;

  constructor(baseURL: string, model: string) {
    this.baseURL = baseURL;
    this.model = model;
  }

  async embed(text: string): Promise<number[]> {
    const startTime = Date.now();
    
    try {
      const response = await fetch(`${this.baseURL}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          prompt: text
        })
      });

      if (!response.ok) {
        throw new Error(`Ollama API failed: ${response.statusText}`);
      }

      const data = await response.json();
      const latency = Date.now() - startTime;
      console.log(`[Embedding] Ollama: ${latency}ms`);
      
      return (data as any).embedding;
    } catch (error) {
      console.error('[Embedding] Ollama错误:', error);
      throw error;
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseURL}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(3000)
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

/**
 * Jina AI Embedding服务
 */
class JinaEmbeddingService {
  private apiKey: string;
  private model: string;
  private readonly apiURL = 'https://api.jina.ai/v1/embeddings';

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
  }

  async embed(text: string): Promise<number[]> {
    const startTime = Date.now();
    
    try {
      const response = await fetch(this.apiURL, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: this.model,
          input: text
        })
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Jina API failed: ${error}`);
      }

      const data = await response.json();
      const latency = Date.now() - startTime;
      console.log(`[Embedding] Jina: ${latency}ms`);
      
      return (data as any).data[0].embedding;
    } catch (error) {
      console.error('[Embedding] Jina错误:', error);
      throw error;
    }
  }
}

/**
 * OpenAI Embedding服务
 */
class OpenAIEmbeddingService {
  private apiKey: string;
  private model: string;

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
  }

  async embed(text: string): Promise<number[]> {
    const startTime = Date.now();
    
    try {
      const response = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: this.model,
          input: text
        })
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`OpenAI API failed: ${error}`);
      }

      const data = await response.json();
      const latency = Date.now() - startTime;
      console.log(`[Embedding] OpenAI: ${latency}ms`);
      
      return (data as any).data[0].embedding;
    } catch (error) {
      console.error('[Embedding] OpenAI错误:', error);
      throw error;
    }
  }
}

/**
 * 统一的Embedding服务
 */
export class EmbeddingService {
  private provider: EmbeddingOptions['provider'];
  private services: {
    ollama?: OllamaEmbeddingService;
    jina?: JinaEmbeddingService;
    openai?: OpenAIEmbeddingService;
  };
  private useOllama: boolean = true;
  private ollamaAvailable: boolean = false;

  constructor(options: EmbeddingOptions) {
    this.provider = options.provider;
    this.services = {};

    // 初始化服务
    if (options.provider === 'ollama' || options.provider === 'hybrid') {
      this.services.ollama = new OllamaEmbeddingService(
        options.baseURL || 'http://localhost:11434',
        options.model || 'nomic-embed-text'
      );
    }

    if (options.provider === 'jina' || 
        (options.provider === 'hybrid' && options.fallback_api_key)) {
      this.services.jina = new JinaEmbeddingService(
        options.fallback_api_key || options.api_key || '',
        options.model || 'jina-embeddings-v2-base-zh'
      );
    }

    if (options.provider === 'openai') {
      this.services.openai = new OpenAIEmbeddingService(
        options.api_key || '',
        options.model || 'text-embedding-ada-002'
      );
    }

    // 检查Ollama是否可用
    this.checkOllamaHealth();
  }

  private async checkOllamaHealth(): Promise<void> {
    if (this.services.ollama) {
      this.ollamaAvailable = await this.services.ollama.healthCheck();
      console.log(`[Embedding] Ollama状态: ${this.ollamaAvailable ? '可用' : '不可用'}`);
    }
  }

  /**
   * 生成Embedding
   */
  async embed(text: string): Promise<EmbeddingResult> {
    // 混合模式：优先使用Ollama
    if (this.provider === 'hybrid') {
      if (this.useOllama && this.services.ollama && this.ollamaAvailable) {
        try {
          const embedding = await this.services.ollama.embed(text);
          return {
            embedding,
            provider: 'ollama',
            model: 'nomic-embed-text',
            latency: 0
          };
        } catch (error) {
          console.warn('[Embedding] Ollama失败，切换到API');
          this.useOllama = false;
        }
      }

      // 降级到Jina
      if (this.services.jina) {
        const embedding = await this.services.jina.embed(text);
        return {
          embedding,
          provider: 'jina',
          model: 'jina-embeddings-v2-base-zh',
          latency: 0
        };
      }

      throw new Error('所有Embedding服务都不可用');
    }

    // 单一提供商模式
    switch (this.provider) {
      case 'ollama':
        if (!this.services.ollama) throw new Error('Ollama服务未初始化');
        const ollamaEmbedding = await this.services.ollama.embed(text);
        return {
          embedding: ollamaEmbedding,
          provider: 'ollama',
          model: 'nomic-embed-text',
          latency: 0
        };

      case 'jina':
        if (!this.services.jina) throw new Error('Jina服务未初始化');
        const jinaEmbedding = await this.services.jina.embed(text);
        return {
          embedding: jinaEmbedding,
          provider: 'jina',
          model: 'jina-embeddings-v2-base-zh',
          latency: 0
        };

      case 'openai':
        if (!this.services.openai) throw new Error('OpenAI服务未初始化');
        const openaiEmbedding = await this.services.openai.embed(text);
        return {
          embedding: openaiEmbedding,
          provider: 'openai',
          model: 'text-embedding-ada-002',
          latency: 0
        };

      default:
        throw new Error(`不支持的Embedding提供商: ${this.provider}`);
    }
  }

  /**
   * 批量Embedding
   */
  async embedBatch(texts: string[]): Promise<EmbeddingResult[]> {
    console.log(`[Embedding] 批量处理 ${texts.length} 个文本`);
    const results: EmbeddingResult[] = [];
    
    for (const text of texts) {
      results.push(await this.embed(text));
    }
    
    return results;
  }

  /**
   * 计算余弦相似度
   */
  cosineSimilarity(embedding1: number[], embedding2: number[]): number {
    if (embedding1.length !== embedding2.length) {
      throw new Error('Embedding维度不匹配');
    }

    const dotProduct = embedding1.reduce((sum, val, i) => {
      return sum + val * embedding2[i];
    }, 0);

    const magnitude1 = Math.sqrt(embedding1.reduce((sum, val) => {
      return sum + val * val;
    }, 0));

    const magnitude2 = Math.sqrt(embedding2.reduce((sum, val) => {
      return sum + val * val;
    }, 0));

    if (magnitude1 === 0 || magnitude2 === 0) {
      return 0;
    }

    return dotProduct / (magnitude1 * magnitude2);
  }

  /**
   * 批量计算相似度
   */
  cosineSimilarityBatch(
    embedding: number[],
    embeddings: number[][]
  ): number[] {
    return embeddings.map(emb => this.cosineSimilarity(embedding, emb));
  }

  /**
   * 找到最相似的k个向量
   */
  findTopK(
    embedding: number[],
    embeddings: number[][],
    k: number,
    threshold: number = 0.7
  ): { index: number; score: number }[] {
    const similarities: { index: number; score: number }[] = [];
    
    embeddings.forEach((emb, idx) => {
      const score = this.cosineSimilarity(embedding, emb);
      if (score >= threshold) {
        similarities.push({ index: idx, score });
      }
    });

    // 按分数排序，返回前k个
    return similarities
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}
