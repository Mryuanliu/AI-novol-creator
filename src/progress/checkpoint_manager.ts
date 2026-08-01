/**
 * 检查点管理器
 * 用于保存和加载生成进度检查点，支持断点续传
 */
import { ChapterChunk } from '../types/generation';
import fs from 'fs/promises';
import path from 'path';

export interface Checkpoint {
  chapterNumber: number;
  status: 'in_progress' | 'paused' | 'failed';
  chunks: ChapterChunk[];
  timestamp: string;
}

export class CheckpointManager {
  constructor(private checkpointDir: string) {}

  /**
   * 保存检查点
   */
  async save(chapterNumber: number, checkpoint: Checkpoint): Promise<void> {
    const filePath = this.getCheckpointPath(chapterNumber);

    await fs.mkdir(this.checkpointDir, { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(checkpoint, null, 2), 'utf-8');
  }

  /**
   * 加载检查点
   */
  async load(chapterNumber: number): Promise<Checkpoint | null> {
    const filePath = this.getCheckpointPath(chapterNumber);

    try {
      const content = await fs.readFile(filePath, 'utf-8');
      const checkpoint = JSON.parse(content);
      // 恢复context对象（JSON序列化后丢失）
      checkpoint.chunks = checkpoint.chunks.map((c: any) => ({
        ...c,
        status: c.status,
        context: c.context || {
          previousChunks: c.context?.previousChunks || [],
          followingChunks: c.context?.followingChunks || []
        }
      }));
      return checkpoint;
    } catch (error) {
      return null;
    }
  }

  /**
   * 清除检查点
   */
  async clear(chapterNumber: number): Promise<void> {
    const filePath = this.getCheckpointPath(chapterNumber);

    try {
      await fs.unlink(filePath);
    } catch (error) {
      // 忽略错误
    }
  }

  /**
   * 清除所有检查点
   */
  async clearAll(): Promise<void> {
    try {
      const files = await fs.readdir(this.checkpointDir);
      for (const file of files) {
        if (file.endsWith('.json')) {
          await fs.unlink(path.join(this.checkpointDir, file));
        }
      }
    } catch (error) {
      // 忽略错误
    }
  }

  /**
   * 检查是否存在检查点
   */
  async exists(chapterNumber: number): Promise<boolean> {
    const filePath = this.getCheckpointPath(chapterNumber);

    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 获取所有检查点
   */
  async listCheckpoints(): Promise<number[]> {
    try {
      const files = await fs.readdir(this.checkpointDir);
      const checkpoints: number[] = [];

      for (const file of files) {
        if (file.startsWith('checkpoint_ch') && file.endsWith('.json')) {
          const match = file.match(/checkpoint_ch(\d+)\.json/);
          if (match) {
            checkpoints.push(parseInt(match[1], 10));
          }
        }
      }

      return checkpoints.sort((a, b) => a - b);
    } catch (error) {
      return [];
    }
  }

  /**
   * 获取检查点路径
   */
  private getCheckpointPath(chapterNumber: number): string {
    return path.join(this.checkpointDir, `checkpoint_ch${chapterNumber}.json`);
  }
}
