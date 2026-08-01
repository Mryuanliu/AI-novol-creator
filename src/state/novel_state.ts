// src/state/novel_state.ts
import fs from 'fs/promises';
import path from 'path';

/**
 * 小说基本信息
 */
export interface NovelInfo {
  name: string;
  genre?: string;
  status: 'not_started' | 'partial' | 'completed';
  completedChapters: number;
  totalChapters: number;
  lastModified?: Date;
}

/**
 * 小说详细状态
 */
export interface NovelState {
  name: string;
  status: 'not_started' | 'partial' | 'completed';
  hasWorldview: boolean;
  hasCharacters: boolean;
  hasChapterPlan: boolean;
  hasMetadata: boolean;
  completedChapters: number[];
  nextChapterToWrite: number;
  totalChapters: number;
  lastModified: Date;
  metadataPath?: string;
  novelDir: string;
}

/**
 * 章节文件信息
 */
export interface ChapterFileInfo {
  chapterNumber: number;
  title: string;
  filePath: string;
  fileSize: number;
}

/**
 * 小说状态检测器
 */
export class NovelStateDetector {
  private novelsDir: string;

  constructor(novelsDir: string = 'output/novels') {
    this.novelsDir = novelsDir;
  }

  /**
   * 获取所有小说列表
   */
  async listNovels(): Promise<NovelInfo[]> {
    const novels: NovelInfo[] = [];

    try {
      // 检查 novels 目录是否存在
      try {
        await fs.access(this.novelsDir);
      } catch {
        return novels;
      }

      const entries = await fs.readdir(this.novelsDir, { withFileTypes: true });

      // 扫描小说目录
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const novelName = entry.name;
          const state = await this.detectState(novelName);
          novels.push({
            name: state.name,
            genre: state.hasMetadata ? await this.getGenre(novelName) : undefined,
            status: state.status,
            completedChapters: state.completedChapters.length,
            totalChapters: state.totalChapters,
            lastModified: state.lastModified
          });
        } else {
          // 检查是否是根目录下的章节文件（旧格式）
          const chapterInfo = this.parseChapterFileName(entry.name);
          if (chapterInfo) {
            // 从第一个章节文件推断小说名
            // 这种情况比较复杂，暂时先跳过
            console.warn(`[NovelStateDetector] 发现根目录下的章节文件: ${entry.name}`);
          }
        }
      }
    } catch (error) {
      console.error('[NovelStateDetector] 列出小说失败:', error);
    }

    return novels;
  }

  /**
   * 检测指定小说的状态
   */
  async detectState(novelName: string): Promise<NovelState> {
    const novelDir = path.join(this.novelsDir, novelName);
    const metadataPath = path.join(novelDir, 'metadata.json');
    const worldviewPath = path.join(novelDir, '世界观.md');
    const charactersPath = path.join(novelDir, '人物关系.md');
    const chapterPlanPath = path.join(novelDir, '章节规划.md');

    let hasMetadata = false;
    let hasWorldview = false;
    let hasCharacters = false;
    let hasChapterPlan = false;
    let totalChapters = 0;
    let lastModified = new Date();

    try {
      // 检查 metadata.json
      try {
        const metadataStat = await fs.stat(metadataPath);
        hasMetadata = true;
        lastModified = metadataStat.mtime;

        const metadataContent = await fs.readFile(metadataPath, 'utf-8');
        const metadata = JSON.parse(metadataContent);
        totalChapters = metadata.chapters?.length || 0;
      } catch {
        // metadata 不存在或无效
      }

      // 检查世界观
      try {
        const worldviewStat = await fs.stat(worldviewPath);
        hasWorldview = true;
        lastModified = new Date(Math.max(lastModified.getTime(), worldviewStat.mtime.getTime()));
      } catch {
        // 世界观不存在
      }

      // 检查人物关系
      try {
        const charactersStat = await fs.stat(charactersPath);
        hasCharacters = true;
        lastModified = new Date(Math.max(lastModified.getTime(), charactersStat.mtime.getTime()));
      } catch {
        // 人物关系不存在
      }

      // 检查章节规划
      try {
        const chapterPlanStat = await fs.stat(chapterPlanPath);
        hasChapterPlan = true;
        lastModified = new Date(Math.max(lastModified.getTime(), chapterPlanStat.mtime.getTime()));
      } catch {
        // 章节规划不存在
      }

      // 扫描章节文件
      const completedChapters = await this.scanCompletedChapters(novelDir);

      // 确定状态
      let status: 'not_started' | 'partial' | 'completed' = 'not_started';
      if (completedChapters.length > 0) {
        if (completedChapters.length >= totalChapters && totalChapters > 0) {
          status = 'completed';
        } else {
          status = 'partial';
        }
      }

      // 确定下一章
      const nextChapter = completedChapters.length > 0
        ? Math.max(...completedChapters) + 1
        : 1;

      return {
        name: novelName,
        status,
        hasWorldview,
        hasCharacters,
        hasChapterPlan,
        hasMetadata,
        completedChapters,
        nextChapterToWrite: nextChapter,
        totalChapters,
        lastModified,
        metadataPath: hasMetadata ? metadataPath : undefined,
        novelDir
      };
    } catch (error) {
      console.error(`[NovelStateDetector] 检测小说状态失败 (${novelName}):`, error);
      return {
        name: novelName,
        status: 'not_started',
        hasWorldview: false,
        hasCharacters: false,
        hasChapterPlan: false,
        hasMetadata: false,
        completedChapters: [],
        nextChapterToWrite: 1,
        totalChapters: 0,
        lastModified: new Date(),
        novelDir
      };
    }
  }

  /**
   * 扫描已完成的章节
   */
  async scanCompletedChapters(novelDir: string): Promise<number[]> {
    const completedChapters: number[] = [];

    try {
      const files = await fs.readdir(novelDir);

      for (const file of files) {
        const chapterInfo = this.parseChapterFileName(file);
        if (chapterInfo) {
          // 检查文件是否为空
          const filePath = path.join(novelDir, file);
          const stat = await fs.stat(filePath);
          if (stat.size > 0) {
            completedChapters.push(chapterInfo.chapterNumber);
          }
        }
      }

      // 按章节号排序
      completedChapters.sort((a, b) => a - b);
    } catch (error) {
      console.error('[NovelStateDetector] 扫描章节文件失败:', error);
    }

    return completedChapters;
  }

  /**
   * 解析章节文件名
   * 支持格式：01_章节名.md, chapter_01.md, ch01.md
   */
  parseChapterFileName(fileName: string): { chapterNumber: number; title: string } | null {
    // 移除 .md 后缀
    const nameWithoutExt = fileName.replace(/\.md$/, '');

    // 模式 1: 01_章节名
    let match = nameWithoutExt.match(/^(\d+)_(.+)$/);
    if (match) {
      return {
        chapterNumber: parseInt(match[1]),
        title: match[2].replace(/_/g, ' ')
      };
    }

    // 模式 2: chapter_01 或 chapter_01_章节名
    match = nameWithoutExt.match(/^chapter_?(\d+)(?:_(.+))?$/i);
    if (match) {
      return {
        chapterNumber: parseInt(match[1]),
        title: match[2]?.replace(/_/g, ' ') || `第${match[1]}章`
      };
    }

    // 模式 3: ch01 或 ch01_章节名
    match = nameWithoutExt.match(/^ch(\d+)(?:_(.+))?$/i);
    if (match) {
      return {
        chapterNumber: parseInt(match[1]),
        title: match[2]?.replace(/_/g, ' ') || `第${match[1]}章`
      };
    }

    return null;
  }

  /**
   * 获取小说类型
   */
  private async getGenre(novelName: string): Promise<string | undefined> {
    const metadataPath = path.join(this.novelsDir, novelName, 'metadata.json');
    try {
      const content = await fs.readFile(metadataPath, 'utf-8');
      const metadata = JSON.parse(content);
      return metadata.novelConfig?.genre;
    } catch {
      return undefined;
    }
  }

  /**
   * 检查小说目录是否存在
   */
  async novelExists(novelName: string): Promise<boolean> {
    const novelDir = path.join(this.novelsDir, novelName);
    try {
      await fs.access(novelDir);
      return true;
    } catch {
      return false;
    }
  }
}
