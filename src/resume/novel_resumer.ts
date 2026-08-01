// src/resume/novel_resumer.ts
import fs from 'fs/promises';
import path from 'path';
import { NovelConfig, Worldview, Character, Chapter } from '../models/novel';
import { StoryMemory } from '../memory/story_memory';
import { NovelStateDetector } from '../state/novel_state';

/**
 * 小说恢复数据
 */
export interface NovelResumeData {
  novelConfig: NovelConfig;
  worldview?: Worldview;
  characters?: Character[];
  chapters?: Chapter[];
  completedChapters: number[];
  storyMemory?: StoryMemory;
  lastModified: Date;
}

/**
 * 小说恢复选项
 */
export interface ResumeOptions {
  novelName: string;
  fromChapter?: number;
  regenerateWorldview?: boolean;
  regenerateCharacters?: boolean;
  regenerateChapterPlan?: boolean;
}

/**
 * 小说恢复器
 */
export class NovelResumer {
  private novelsDir: string;
  private stateDetector: NovelStateDetector;

  constructor(novelsDir: string = 'output/novels') {
    this.novelsDir = novelsDir;
    this.stateDetector = new NovelStateDetector(novelsDir);
  }

  /**
   * 恢复小说创作数据
   */
  async resume(options: ResumeOptions): Promise<NovelResumeData> {
    const { novelName, regenerateWorldview, regenerateCharacters, regenerateChapterPlan } = options;

    console.log(`\n[NovelResumer] 恢复小说: ${novelName}`);

    // 检测小说状态
    const state = await this.stateDetector.detectState(novelName);

    // 加载或生成小说配置
    const novelConfig = await this.loadNovelConfig(novelName);

    // 加载或生成世界观
    const worldview = await this.loadWorldview(novelName, regenerateWorldview);

    // 加载或生成角色
    const characters = await this.loadCharacters(novelName, regenerateCharacters);

    // 加载或生成章节规划
    const chapters = await this.loadChapterPlan(novelName, regenerateChapterPlan);

    // 加载故事记忆
    const storyMemory = await this.loadStoryMemory(novelName);

    const resumeData: NovelResumeData = {
      novelConfig,
      worldview,
      characters,
      chapters,
      completedChapters: state.completedChapters,
      storyMemory,
      lastModified: state.lastModified
    };

    console.log(`[NovelResumer] 恢复完成`);
    console.log(`  - 已完成章节: ${state.completedChapters.length}`);
    console.log(`  - 世界观: ${worldview ? '✓' : '✗'}`);
    console.log(`  - 角色: ${characters?.length || 0} 个`);
    console.log(`  - 章节规划: ${chapters?.length || 0} 章`);
    console.log(`  - 故事记忆: ${storyMemory ? '✓' : '✗'}`);

    return resumeData;
  }

  /**
   * 加载小说配置
   */
  private async loadNovelConfig(novelName: string): Promise<NovelConfig> {
    const metadataPath = path.join(this.novelsDir, novelName, 'metadata.json');

    try {
      const content = await fs.readFile(metadataPath, 'utf-8');
      const metadata = JSON.parse(content);
      return metadata.novelConfig;
    } catch (error) {
      console.warn(`[NovelResumer] 无法加载 metadata.json，使用默认配置`);
      return {
        name: novelName,
        description: '',
        genre: '玄幻',  // 使用默认类型
        targetReaders: '青年',
        targetWordCount: 100000,
        summary: '',
        protagonist: {
          name: '主角',
          age: 20,
          personality: ['勇敢'],
          background: '',
          abilities: [],
          role: 'main',
          relationships: {}
        },
        createdAt: new Date(),
        status: 'init'
      };
    }
  }

  /**
   * 加载世界观
   */
  async loadWorldview(novelName: string, regenerate: boolean = false): Promise<Worldview | undefined> {
    const worldviewPath = path.join(this.novelsDir, novelName, '世界观.md');

    if (!regenerate) {
      try {
        const content = await fs.readFile(worldviewPath, 'utf-8');

        // 从 markdown 中提取世界观结构
        // 这里简化处理，直接返回内容
        return {
          description: content
        } as Worldview;
      } catch (error) {
        console.warn(`[NovelResumer] 无法加载世界观文件`);
      }
    }

    return undefined;
  }

  /**
   * 加载角色
   */
  async loadCharacters(novelName: string, regenerate: boolean = false): Promise<Character[] | undefined> {
    const charactersPath = path.join(this.novelsDir, novelName, '人物关系.md');
    const metadataPath = path.join(this.novelsDir, novelName, 'metadata.json');

    if (!regenerate) {
      try {
        // 先尝试从 metadata.json 加载
        const metadataContent = await fs.readFile(metadataPath, 'utf-8');
        const metadata = JSON.parse(metadataContent);

        if (metadata.characters && metadata.characters.length > 0) {
          return metadata.characters;
        }
      } catch (error) {
        // metadata.json 加载失败，尝试从人物关系.md 加载
      }

      try {
        const content = await fs.readFile(charactersPath, 'utf-8');
        // 从 markdown 中解析角色信息
        // 这里简化处理
        console.log(`[NovelResumer] 从人物关系.md 加载角色（解析简化）`);
        return [];
      } catch (error) {
        console.warn(`[NovelResumer] 无法加载角色文件`);
      }
    }

    return undefined;
  }

  /**
   * 加载章节规划
   */
  async loadChapterPlan(novelName: string, regenerate: boolean = false): Promise<Chapter[] | undefined> {
    const chapterPlanPath = path.join(this.novelsDir, novelName, '章节规划.md');
    const metadataPath = path.join(this.novelsDir, novelName, 'metadata.json');

    if (!regenerate) {
      try {
        // 先尝试从 metadata.json 加载
        const metadataContent = await fs.readFile(metadataPath, 'utf-8');
        const metadata = JSON.parse(metadataContent);

        if (metadata.chapters && metadata.chapters.length > 0) {
          return metadata.chapters;
        }
      } catch (error) {
        // metadata.json 加载失败，尝试从章节规划.md 加载
      }

      try {
        const content = await fs.readFile(chapterPlanPath, 'utf-8');
        // 从 markdown 中解析章节规划
        console.log(`[NovelResumer] 从章节规划.md 加载章节...`);
        const chapters = this.parseChapterPlanFromMarkdown(content);
        console.log(`[NovelResumer] 成功解析 ${chapters.length} 个章节`);
        return chapters;
      } catch (error) {
        console.warn(`[NovelResumer] 无法加载章节规划文件`);
      }
    }

    return undefined;
  }

  /**
   * 从 Markdown 内容中解析章节规划
   * 支持格式:
   * ## 第N章: 章节标题
   * **简介**: ...
   * **目标字数**: ...
   * **概要**: ...
   * **场景**: ...
   * **出场角色**: ...
   */
  private parseChapterPlanFromMarkdown(content: string): Chapter[] {
    const chapters: Chapter[] = [];
    const lines = content.split('\n');

    let currentChapter: Partial<Chapter> | null = null;
    let currentField: string | null = null;
    let fieldContent: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // 匹配章节标题: ## 第N章: 标题
      const chapterMatch = line.match(/^##\s+第(\d+)章:\s*(.+)$/);

      if (chapterMatch) {
        // 保存上一个章节
        if (currentChapter && currentChapter.chapterNumber && currentChapter.title) {
          if (!currentChapter.summary) currentChapter.summary = '';
          if (!currentChapter.outline) currentChapter.outline = '';
          if (!currentChapter.targetWords) currentChapter.targetWords = 2000;
          chapters.push(currentChapter as Chapter);
        }

        // 开始新章节
        const chapterNumber = parseInt(chapterMatch[1], 10);
        const title = chapterMatch[2].trim();

        currentChapter = {
          chapterNumber,
          title,
          summary: '',
          outline: '',
          scenes: [],
          characters: [],
          targetWords: 2000,
          status: 'pending'
        };
        currentField = null;
        fieldContent = [];
        continue;
      }

      // 匹配字段: **字段名**: 内容
      const fieldMatch = line.match(/^\*\*([^*]+)\*\*:\s*(.*)$/);

      if (fieldMatch && currentChapter) {
        // 保存上一个字段
        if (currentField && fieldContent.length > 0) {
          this.setChapterField(currentChapter, currentField, fieldContent.join('\n').trim());
        }

        currentField = fieldMatch[1];
        const fieldValue = fieldMatch[2].trim();

        if (fieldValue) {
          fieldContent = [fieldValue];
        } else {
          fieldContent = [];
        }
        continue;
      }

      // 收集字段内容
      if (currentField && line.trim() && !line.startsWith('---')) {
        fieldContent.push(line);
      }

      // 分隔符，结束当前字段
      if (line.trim() === '---' && currentField) {
        if (currentChapter) {
          this.setChapterField(currentChapter, currentField, fieldContent.join('\n').trim());
        }
        currentField = null;
        fieldContent = [];
      }
    }

    // 保存最后一个章节
    if (currentChapter && currentChapter.chapterNumber && currentChapter.title) {
      if (!currentChapter.summary) currentChapter.summary = '';
      if (!currentChapter.outline) currentChapter.outline = '';
      if (!currentChapter.targetWords) currentChapter.targetWords = 2000;
      chapters.push(currentChapter as Chapter);
    }

    return chapters;
  }

  /**
   * 设置章节字段值
   */
  private setChapterField(chapter: Partial<Chapter>, field: string, content: string): void {
    switch (field) {
      case '简介':
        // 简介作为 summary 的一部分
        if (!chapter.summary) chapter.summary = '';
        if (content) {
          chapter.summary = content + '\n\n' + (chapter.summary || '');
        }
        break;
      case '目标字数':
        const wordsMatch = content.match(/(\d+)/);
        if (wordsMatch) {
          chapter.targetWords = parseInt(wordsMatch[1], 10);
        }
        break;
      case '概要':
        // 概要作为 outline 的一部分
        if (!chapter.outline) chapter.outline = '';
        if (content) {
          chapter.outline = content + '\n\n';
        }
        break;
      case '场景':
        // 解析场景列表
        chapter.scenes = content.split(',').map(s => s.trim()).filter(s => s);
        break;
      case '出场角色':
        // 解析角色列表
        chapter.characters = content.split(',').map(s => s.trim()).filter(s => s);
        break;
      default:
        break;
    }
  }

  /**
   * 加载故事记忆
   */
  async loadStoryMemory(novelName: string): Promise<StoryMemory | undefined> {
    // 全局记忆文件
    const globalMemoryPath = path.join(this.novelsDir, '.memory.json');
    // 小说专用记忆文件
    const novelMemoryPath = path.join(this.novelsDir, novelName, 'story_memory_backup.json');

    try {
      // 优先使用小说专用记忆文件
      try {
        const content = await fs.readFile(novelMemoryPath, 'utf-8');
        const memory = JSON.parse(content);
        console.log(`[NovelResumer] 加载小说专用记忆`);
        return memory;
      } catch {
        // 尝试使用全局记忆文件
        const content = await fs.readFile(globalMemoryPath, 'utf-8');
        const memory = JSON.parse(content);
        console.log(`[NovelResumer] 加载全局记忆`);
        return memory;
      }
    } catch (error) {
      console.warn(`[NovelResumer] 无法加载故事记忆`);
      return undefined;
    }
  }

  /**
   * 加载指定章节的内容
   */
  async loadChapterContent(novelName: string, chapterNumber: number): Promise<string | undefined> {
    const novelDir = path.join(this.novelsDir, novelName);
    const files = await fs.readdir(novelDir);

    // 查找匹配的章节文件
    for (const file of files) {
      const chapterInfo = this.stateDetector.parseChapterFileName(file);
      if (chapterInfo && chapterInfo.chapterNumber === chapterNumber) {
        const filePath = path.join(novelDir, file);
        const content = await fs.readFile(filePath, 'utf-8');
        return content;
      }
    }

    return undefined;
  }

  /**
   * 获取已完成的章节列表
   */
  async getCompletedChapters(novelName: string): Promise<number[]> {
    const state = await this.stateDetector.detectState(novelName);
    return state.completedChapters;
  }

  /**
   * 获取下一章要写的章节号
   */
  async getNextChapter(novelName: string): Promise<number> {
    const state = await this.stateDetector.detectState(novelName);
    return state.nextChapterToWrite;
  }
}
