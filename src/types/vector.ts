/**
 * 向量存储相关类型定义
 */

import { EmbeddingOptions } from '../knowledge/embedding_service';

export interface VectorStoreConfig extends EmbeddingOptions {
  enabled: boolean;
  chunk_size?: number;
  retrieval_k?: number;
  persist_dir?: string;
}

export interface VectorStoreInitOptions {
  embeddingOptions: EmbeddingOptions;
  dataDir: string;
  chunkSize?: number;
  retrievalK?: number;
  persistDir?: string;
}

export interface ChapterVectorData {
  chapter: number;
  title: string;
  content: string;
  chunks: Array<{
    text: string;
    embedding?: number[];
  }>;
}

export interface ContextRetrievalOptions {
  chapter: number;
  query?: string;
  k?: number;
  threshold?: number;
}
