/**
 * 向量存储系统
 * 使用ChromaDB存储章节内容的Embedding向量
 */

import * as fs from 'fs';
import * as path from 'path';
import { EmbeddingService, EmbeddingOptions } from './embedding_service';

export interface ChapterDocument {
  id: string;
  chapter: number;
  title: string;
  content: string;
  embedding?: number[];
}

export interface RetrievalResult {
  content: string;
  chapter: number;
  title: string;
  similarity: number;
  distance: number;
}

export interface VectorStoreOptions {
  embeddingOptions: EmbeddingOptions;
  dataDir: string;
  chunkSize?: number;
  retrievalK?: number;
  persistDir?: string;
}

/**
 * 简单的向量存储实现（不依赖ChromaDB）
 * 使用内存+持久化到JSON的方式
 */
export class VectorStore {
  private embeddingService: EmbeddingService;
  private dataDir: string;
  private chunkSize: number;
  private retrievalK: number;
  private persistDir: string;
  
  // 内存存储
  private documents: ChapterDocument[] = [];
  private embeddings: number[][] = [];
  private metadata: Array<{
    chapter: number;
    title: string;
    startIndex: number;
    endIndex: number;
  }> = [];

  constructor(options: VectorStoreOptions) {
    this.embeddingService = new EmbeddingService(options.embeddingOptions);
    this.dataDir = options.dataDir;
    this.chunkSize = options.chunkSize || 500;
    this.retrievalK = options.retrievalK || 3;
    this.persistDir = options.persistDir || path.join(this.dataDir, 'vector_store');
  }

  /**
   * 初始化向量存储
   */
  async initialize(): Promise<void> {
    console.log('[VectorStore] 初始化向量存储');
    
    // 创建持久化目录
    await fs.promises.mkdir(this.persistDir, { recursive: true });
    
    // 尝试加载已有数据
    await this.loadPersistedData();
    
    console.log(`[VectorStore] 已加载 ${this.documents.length} 个文档`);
  }

  /**
   * 加载持久化数据
   */
  private async loadPersistedData(): Promise<void> {
    try {
      const indexPath = path.join(this.persistDir, 'index.json');
      const embeddingsPath = path.join(this.persistDir, 'embeddings.json');
      
      if (fs.existsSync(indexPath) && fs.existsSync(embeddingsPath)) {
        const indexData = await fs.promises.readFile(indexPath, 'utf-8');
        const embeddingsData = await fs.promises.readFile(embeddingsPath, 'utf-8');
        
        this.metadata = JSON.parse(indexData);
        this.embeddings = JSON.parse(embeddingsData);
        
        console.log(`[VectorStore] 成功加载 ${this.metadata.length} 个向量`);
      }
    } catch (error) {
      console.warn('[VectorStore] 加载持久化数据失败:', error);
      this.metadata = [];
      this.embeddings = [];
    }
  }

  /**
   * 持久化数据
   */
  private async persistData(): Promise<void> {
    try {
      const indexPath = path.join(this.persistDir, 'index.json');
      const embeddingsPath = path.join(this.persistDir, 'embeddings.json');
      
      await fs.promises.writeFile(indexPath, JSON.stringify(this.metadata, null, 2), 'utf-8');
      await fs.promises.writeFile(embeddingsPath, JSON.stringify(this.embeddings), 'utf-8');
      
      console.log(`[VectorStore] 已持久化 ${this.metadata.length} 个向量`);
    } catch (error) {
      console.error('[VectorStore] 持久化数据失败:', error);
    }
  }

  /**
   * 添加通用文档到向量存储
   */
  async addDocument(document: {
    content: string;
    metadata: Record<string, any>;
  }): Promise<void> {
    const id = `${document.metadata.type || 'doc'}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    
    console.log(`[VectorStore] 添加文档: ${id}`);
    
    // 生成嵌入向量
    const result = await this.embeddingService.embed(document.content);
    
    // 存储文档
    this.documents.push({
      id,
      chapter: 0,
      title: document.metadata.type || 'document',
      content: document.content,
      embedding: result.embedding
    });
    
    // 存储嵌入
    this.embeddings.push(result.embedding);
    
    console.log(`[VectorStore] 文档已添加: ${id}`);
    
    // 持久化数据
    await this.persistData();
  }

  /**
   * 添加章节
   */
  async addChapter(chapter: number, title: string, content: string): Promise<void> {
    console.log(`[VectorStore] 添加第 ${chapter} 章: ${title}`);
    
    // 分块
    const chunks = this.chunkContent(content, chapter, title);
    
    // 为每个chunk生成embedding
    for (const chunk of chunks) {
      try {
        const result = await this.embeddingService.embed(chunk.text);
        
        this.embeddings.push(result.embedding);
        this.metadata.push({
          chapter,
          title,
          startIndex: chunk.start,
          endIndex: chunk.end
        });
        
        console.log(`[VectorStore] Chunk ${chunk.start}-${chunk.end} embedding完成`);
      } catch (error) {
        console.error('[VectorStore] Embedding失败:', error);
      }
    }
    
    // 持久化
    await this.persistData();
    
    console.log(`[VectorStore] 第 ${chapter} 章添加完成，共 ${chunks.length} 个chunk`);
  }

  /**
   * 分块内容
   */
  private chunkContent(content: string, chapter: number, title: string): Array<{
    text: string;
    start: number;
    end: number;
  }> {
    const chunks: Array<{ text: string; start: number; end: number }> = [];
    
    // 按段落分块
    const paragraphs = content.split(/\n\n+/);
    let currentChunk = '';
    let startIndex = 0;
    let endIndex = 0;
    
    for (const paragraph of paragraphs) {
      if (currentChunk.length + paragraph.length > this.chunkSize) {
        if (currentChunk) {
          chunks.push({
            text: currentChunk.trim(),
            start: startIndex,
            end: endIndex
          });
          startIndex = endIndex;
        }
        currentChunk = paragraph;
      } else {
        currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
      }
      endIndex += paragraph.length;
    }
    
    // 添加最后一个chunk
    if (currentChunk) {
      chunks.push({
        text: currentChunk.trim(),
        start: startIndex,
        end: endIndex
      });
    }
    
    return chunks;
  }

  /**
   * 检索相似内容
   */
  async searchSimilar(
    query: string,
    k?: number
  ): Promise<RetrievalResult[]> {
    const topK = k || this.retrievalK;
    
    console.log(`[VectorStore] 检索相关内容: "${query.substring(0, 50)}..."`);
    
    if (this.embeddings.length === 0) {
      console.warn('[VectorStore] 没有向量数据，无法检索');
      return [];
    }
    
    try {
      // 生成查询embedding
      const queryResult = await this.embeddingService.embed(query);
      
      // 计算相似度
      const similarities: Array<{ index: number; score: number }> = [];
      
      for (let i = 0; i < this.embeddings.length; i++) {
        const score = this.embeddingService.cosineSimilarity(
          queryResult.embedding,
          this.embeddings[i]
        );
        
        if (score >= 0.6) { // 相似度阈值
          similarities.push({ index: i, score });
        }
      }
      
      // 排序并取前k个
      similarities.sort((a, b) => b.score - a.score);
      const topResults = similarities.slice(0, topK);
      
      // 构建结果
      const results: RetrievalResult[] = [];
      
      for (const result of topResults) {
        const meta = this.metadata[result.index];
        const document = this.documents.find(doc => doc.chapter === meta.chapter);
        
        if (document) {
          results.push({
            content: document.content.substring(meta.startIndex, meta.endIndex),
            chapter: meta.chapter,
            title: meta.title,
            similarity: result.score,
            distance: 1 - result.score
          });
        }
      }
      
      console.log(`[VectorStore] 检索到 ${results.length} 个相关内容`);
      return results;
    } catch (error) {
      console.error('[VectorStore] 检索失败:', error);
      return [];
    }
  }

  /**
   * 获取所有章节的上下文（用于生成新章节）
   */
  async getContextForChapter(chapter: number): Promise<string> {
    console.log(`[VectorStore] 获取第 ${chapter} 章上下文`);
    
    if (chapter <= 1) {
      // 第一章不需要上下文
      return '';
    }
    
    try {
      // 获取前一章的内容
      const prevChapterContent = await this.getChapterContent(chapter - 1);
      
      if (!prevChapterContent) {
        return '';
      }
      
      // 检索前一章中最相关的片段
      const results = await this.searchSimilar(
        prevChapterContent,
        2 // 只取最相关的2个片段
      );
      
      // 构建上下文
      const contextParts = results.map(r => 
        `## 第${r.chapter}章: ${r.title}\n${r.content}`
      );
      
      return contextParts.join('\n\n');
    } catch (error) {
      console.error('[VectorStore] 获取上下文失败:', error);
      return '';
    }
  }

  /**
   * 获取章节内容
   */
  private async getChapterContent(chapter: number): Promise<string | null> {
    try {
      const document = this.documents.find(doc => doc.chapter === chapter);
      return document?.content || null;
    } catch {
      return null;
    }
  }

  /**
   * 统计信息
   */
  getStats(): {
    totalDocuments: number;
    totalEmbeddings: number;
    totalChapters: number;
  } {
    const chapters = new Set(this.metadata.map(m => m.chapter));
    
    return {
      totalDocuments: this.documents.length,
      totalEmbeddings: this.embeddings.length,
      totalChapters: chapters.size
    };
  }

  /**
   * 清空所有数据
   */
  async clear(): Promise<void> {
    this.documents = [];
    this.embeddings = [];
    this.metadata = [];
    
    // 删除持久化文件
    try {
      const indexPath = path.join(this.persistDir, 'index.json');
      const embeddingsPath = path.join(this.persistDir, 'embeddings.json');
      
      if (fs.existsSync(indexPath)) {
        await fs.promises.unlink(indexPath);
      }
      if (fs.existsSync(embeddingsPath)) {
        await fs.promises.unlink(embeddingsPath);
      }
      
      console.log('[VectorStore] 已清空所有数据');
    } catch (error) {
      console.error('[VectorStore] 清空数据失败:', error);
    }
  }

  /**
   * 销毁向量存储
   */
  async destroy(): Promise<void> {
    await this.persistData();
    console.log('[VectorStore] 已保存并关闭');
  }
}
