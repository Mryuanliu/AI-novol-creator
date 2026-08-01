/**
 * 生成类型定义
 * 用于智能分块生成系统
 */

export interface ChapterChunk {
  chunkId: string;
  chapterNumber: number;
  chunkIndex: number;           // 分块索引（从0开始）
  totalChunks: number;          // 总分块数
  sceneIndex?: number;          // 对应场景索引
  targetWords: number;          // 目标字数
  outline: string;              // 分块大纲
  context: ChunkContext;        // 上下文信息
  status: 'pending' | 'generating' | 'completed' | 'failed';
  content?: string;            // 生成内容
  error?: string;               // 错误信息
  generatedAt?: string;         // 生成时间
}

export interface ChunkContext {
  previousChunks: string[];     // 前面已生成的分块摘要
  followingChunks: string[];    // 后续待生成分块大纲
  worldview?: any;
  characters?: any[];
  globalContext?: string;        // 向量检索的全局上下文
  characterStates?: Map<string, any>; // 角色状态
  scene?: any;                    // 当前场景信息
}

export interface GenerationProgress {
  chapterNumber: number;
  totalChunks: number;
  completedChunks: number;
  currentChunk: number;
  status: 'pending' | 'in_progress' | 'completed' | 'paused' | 'failed';
  startTime: string;
  endTime?: string;
  error?: string;
  checkpoints: ChapterChunk[];   // 检查点数据
}

export interface ChunkMergeOptions {
  smoothing: boolean;           // 是否平滑过渡
  smoothingLength: number;       // 过渡长度
  preserveSceneBreaks: boolean; // 保留场景分隔符
  addChapterTitle: boolean;      // 添加章节标题
}

export interface ChunkedGenerationOptions {
  enableChunking?: boolean;
  chunkStrategy?: string;
  maxChunkSize?: number;
  minChunkSize?: number;
  retryTimes?: number;
  maxParallelChunks?: number;
  enableResume?: boolean;
  checkpointDir?: string;
}

export interface QualityReport {
  totalChunks: number;
  completedChunks: number;
  totalLength: number;
  averageChunkLength: number;
  lengthVariance: number;
  qualityScore: number;
}
