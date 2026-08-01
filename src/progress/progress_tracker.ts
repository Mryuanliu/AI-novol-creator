/**
 * 进度追踪器
 * 用于追踪章节生成的进度
 */
import EventEmitter from 'eventemitter3';

export interface ChunkProgress {
  chunkIndex: number;
  wordCount: number;
  timestamp: string;
}

export interface ChapterProgress {
  chapterNumber: number;
  totalChunks: number;
  completedChunks: number;
  totalWords: number;
  startTime: string;
  endTime?: string;
  status: 'pending' | 'in_progress' | 'completed';
  chunks: ChunkProgress[];
}

export interface ProgressInfo {
  chapterNumber: number;
  progress: number; // 0-100
  completedChunks: number;
  totalChunks: number;
  totalWords: number;
  estimatedTime?: number; // 剩余时间（秒）
}

export class ProgressTracker extends EventEmitter {
  private currentChapter?: ChapterProgress;

  /**
   * 开始章节
   */
  startChapter(chapterNumber: number, totalChunks: number): void {
    this.currentChapter = {
      chapterNumber,
      totalChunks,
      completedChunks: 0,
      totalWords: 0,
      startTime: new Date().toISOString(),
      status: 'in_progress',
      chunks: []
    };

    this.emit('chapter:started', this.currentChapter);
  }

  /**
   * 更新分块进度
   */
  updateChunk(chunkIndex: number, wordCount: number): void {
    if (!this.currentChapter) return;

    const chunkProgress: ChunkProgress = {
      chunkIndex,
      wordCount,
      timestamp: new Date().toISOString()
    };

    this.currentChapter.chunks.push(chunkProgress);
    this.currentChapter.completedChunks++;
    this.currentChapter.totalWords += wordCount;

    this.emit('chunk:completed', chunkProgress);
    this.emit('progress:updated', this.getProgress());
  }

  /**
   * 完成章节
   */
  completeChapter(totalWords: number): void {
    if (!this.currentChapter) return;

    this.currentChapter.status = 'completed';
    this.currentChapter.endTime = new Date().toISOString();
    this.currentChapter.totalWords = totalWords;

    this.emit('chapter:completed', this.currentChapter);
  }

  /**
   * 获取当前进度
   */
  getProgress(): ProgressInfo {
    if (!this.currentChapter) {
      return {
        chapterNumber: 0,
        progress: 0,
        completedChunks: 0,
        totalChunks: 0,
        totalWords: 0
      };
    }

    const progress = (this.currentChapter.completedChunks / this.currentChapter.totalChunks) * 100;

    // 估算剩余时间
    let estimatedTime: number | undefined;
    if (this.currentChapter.completedChunks > 0) {
      const elapsed = Date.now() - new Date(this.currentChapter.startTime).getTime();
      const avgTimePerChunk = elapsed / this.currentChapter.completedChunks;
      const remainingChunks = this.currentChapter.totalChunks - this.currentChapter.completedChunks;
      estimatedTime = (avgTimePerChunk * remainingChunks) / 1000;
    }

    return {
      chapterNumber: this.currentChapter.chapterNumber,
      progress: Math.min(100, Math.max(0, progress)),
      completedChunks: this.currentChapter.completedChunks,
      totalChunks: this.currentChapter.totalChunks,
      totalWords: this.currentChapter.totalWords,
      estimatedTime
    };
  }

  /**
   * 获取详细信息
   */
  getDetails(): ChapterProgress | undefined {
    return this.currentChapter;
  }

  /**
   * 重置
   */
  reset(): void {
    this.currentChapter = undefined;
  }
}
