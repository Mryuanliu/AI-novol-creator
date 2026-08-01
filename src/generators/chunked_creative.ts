/**
 * 分块创作Agent
 * 使用分块策略创作章节，提升生成稳定性
 */
import { AgentContext, AgentResult } from '../agents/base';
import { Chapter, Scene } from '../models/novel';
import { ChapterChunker } from './chapter_chunker';
import { ChunkGenerator } from './chunk_generator';
import { ChunkMerger } from './chunk_merger';
import { ProgressTracker } from '../progress/progress_tracker';
import { CheckpointManager } from '../progress/checkpoint_manager';
import { ChapterChunk, ChunkedGenerationOptions, QualityReport } from '../types/generation';
import fs from 'fs/promises';
import path from 'path';

export class ChunkedCreativeAgent {
  private chunker: ChapterChunker;
  private generator: ChunkGenerator;
  private merger: ChunkMerger;
  private progressTracker: ProgressTracker;
  private checkpointManager?: CheckpointManager;
  private memoryManager?: any;

  constructor(
    private llmClient: any,
    private config: any,
    checkpointManager?: CheckpointManager,
    progressTracker?: ProgressTracker,
    options?: ChunkedGenerationOptions,
    memoryManager?: any
  ) {
    const chunkingConfig = {
      strategy: options?.chunkStrategy || 'byScene',
      minChunkSize: options?.minChunkSize || 500,
      maxChunkSize: options?.maxChunkSize || 1500,
      targetChunkSize: 1000
    };

    this.chunker = new ChapterChunker(chunkingConfig);
    this.generator = new ChunkGenerator(llmClient, {
      temperature: config.temperature || 0.8,
      maxTokens: config.maxTokens || 2000,
      retryTimes: options?.retryTimes || 3
    });
    this.merger = new ChunkMerger();
    this.progressTracker = progressTracker || new ProgressTracker();
    this.checkpointManager = checkpointManager;
    this.memoryManager = memoryManager;
  }

  setMemoryManager(memoryManager: any): void {
    this.memoryManager = memoryManager;
  }

  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      const chapter = context.chapter;
      const scenes = context.scenes || [];
      const baseOutputDir = context.outputDir || './output/novels';
      const novelDir = path.join(baseOutputDir, context.novelConfig?.name || 'novel');

      console.log(`✍️  [分块模式] 创作章节 ${chapter.chapterNumber}...`);

      // 初始化进度追踪
      this.progressTracker.startChapter(chapter.chapterNumber, scenes.length);

      // 尝试恢复检查点
      let chunks: ChapterChunk[] = [];
      let shouldResume = false;

      if (this.checkpointManager) {
        const checkpoint = await this.checkpointManager.load(chapter.chapterNumber);
        if (checkpoint && (checkpoint.status === 'in_progress' || checkpoint.status === 'paused' || checkpoint.status === 'failed')) {
          console.log(`📥 检测到未完成的检查点，恢复生成...`);
          chunks = checkpoint.chunks;
          shouldResume = true;
        }
      }

      // 如果没有检查点或未启用恢复，创建新的分块
      if (!shouldResume) {
        chunks = await this.chunker.chunkChapter(chapter, scenes);
        await this.saveCheckpoint(chapter.chapterNumber, chunks);
      }

      // 准备生成上下文
      let characterProfiles = '';
      let storyContext = '';
      let previousChapterCliffhanger = '';

      // 获取记忆上下文
      if (this.memoryManager) {
        // 检查是 TieredMemoryManager 还是 StoryMemoryManager
        if ('getContext' in this.memoryManager) {
          // 使用 TieredMemoryManager
          const context = await this.memoryManager.getContext(chapter.chapterNumber);
          characterProfiles = context.characterContext;
          storyContext = context.storyContext;
          console.log(`[分块生成] 记忆上下文 Token 统计:`, context.tokenStats);
        } else {
          // 使用 StoryMemoryManager
          characterProfiles = this.memoryManager.getCharacterContext();
          storyContext = this.memoryManager.getStoryContext(chapter.chapterNumber);
          console.log(`[分块生成] 记忆上下文 - 角色档案: ${characterProfiles.length} 字符, 前文摘要: ${storyContext.length} 字符`);
        }

        // 获取上一章的悬念
        const previousChapter = chapter.chapterNumber - 1;
        if (previousChapter > 0 && 'getRecentSummaries' in this.memoryManager) {
          const summaries = this.memoryManager.getRecentSummaries(1);
          if (summaries.length > 0 && summaries[0].cliffhangers.length > 0) {
            previousChapterCliffhanger = summaries[0].cliffhangers.join('; ');
          }
        }
      }

      const generationContext = {
        worldview: context.worldview,
        characters: context.characters,
        globalContext: context.context, // 向量检索的上下文
        characterStates: context.characterStates,
        novelConfig: context.novelConfig,
        characterProfiles: characterProfiles,
        storyContext: storyContext,
        previousChapterCliffhanger: previousChapterCliffhanger
      };

      // 并行生成分块
      const maxParallel = this.config?.maxParallelChunks || 2;
      await this.generateChunksParallel(chunks, generationContext, chapter, maxParallel);

      // 合并分块
      console.log(`🔗 合并分块...`);
      const mergedContent = await this.merger.mergeChunks(chunks);

      // 分析质量
      const quality = this.merger.analyzeMergeQuality(chunks, mergedContent);
      console.log(`[质量报告]`, quality);

      // 完成进度追踪
      this.progressTracker.completeChapter(mergedContent.length);

      // 格式化为Markdown
      const markdown = `# ${chapter.title}

${mergedContent}

---
*本章字数: ${mergedContent.length}*
*分块数量: ${chunks.length}*
*质量评分: ${quality.qualityScore}*`;

      // 保存到文件
      await fs.mkdir(novelDir, { recursive: true });
      const fileName = `${chapter.chapterNumber.toString().padStart(2, '0')}_${chapter.title}.md`;
      const outputPath = path.join(novelDir, fileName);

      await fs.writeFile(outputPath, markdown, 'utf-8');

      // 清除检查点
      if (this.checkpointManager) {
        await this.checkpointManager.clear(chapter.chapterNumber);
      }

      console.log(`✓ 章节已保存: ${fileName}`);
      console.log(`  字数: ${mergedContent.length}`);
      console.log(`  分块: ${chunks.length}`);
      console.log(`  质量: ${quality.qualityScore}/100`);

      return {
        success: true,
        data: {
          content: markdown,
          filePath: outputPath,
          wordCount: mergedContent.length,
          chunks,
          quality
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  /**
   * 并行生成分块
   */
  private async generateChunksParallel(
    chunks: ChapterChunk[],
    context: any,
    chapter: Chapter,
    maxParallel: number
  ): Promise<void> {
    const totalChunks = chunks.length;
    const pendingChunks = new Set<number>();

    // 标记所有待生成的分块
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].status !== 'completed') {
        pendingChunks.add(i);
      } else {
        this.progressTracker.updateChunk(i, chunks[i].content?.length || 0);
      }
    }

    console.log(`[并行生成] 开始并行生成 ${pendingChunks.size} 个分块（最大并行数：${maxParallel}）`);

    // 并行生成函数
    const generateSingleChunk = async (index: number): Promise<void> => {
      const chunk = chunks[index];

      try {
        this.progressTracker.emit('chunk:start', {
          chunkIndex: index,
          totalChunks
        });

        chunk.status = 'generating';

        const result = await this.generator.generateChunk(chunk, context);

        if (result.success && result.content) {
          chunk.content = result.content;
          chunk.status = 'completed';
          chunk.generatedAt = new Date().toISOString();

          this.progressTracker.updateChunk(index, result.content.length);
          this.progressTracker.emit('chunk:complete', {
            chunkIndex: index,
            totalChunks,
            wordCount: result.content.length
          });

          console.log(`  ✓ 分块 ${index + 1}/${totalChunks} 生成完成 (${result.content.length} 字)`);

          // 保存检查点
          await this.saveCheckpoint(chapter.chapterNumber, chunks);
        } else {
          chunk.status = 'failed';
          chunk.error = result.error;

          this.progressTracker.emit('chunk:retry', {
            chunkIndex: index,
            attempt: 1,
            error: result.error
          });

          console.error(`  ✗ 分块 ${index + 1} 生成失败: ${result.error}`);
        }
      } catch (error) {
        chunk.status = 'failed';
        chunk.error = error instanceof Error ? error.message : '未知错误';
        console.error(`  ✗ 分块 ${index + 1} 异常: ${chunk.error}`);
      }
    };

    // 并行生成器：每次最多运行 maxParallel 个任务
    let currentIndex = 0;
    const runningTasks: Promise<void>[] = [];

    while (currentIndex < chunks.length || runningTasks.length > 0) {
      // 启动新任务（不超过最大并行数）
      while (runningTasks.length < maxParallel && currentIndex < chunks.length) {
        if (chunks[currentIndex].status === 'completed') {
          currentIndex++;
          continue;
        }

        const task = generateSingleChunk(currentIndex);
        runningTasks.push(task);
        currentIndex++;
      }

      // 等待至少一个任务完成
      if (runningTasks.length > 0) {
        await Promise.race(runningTasks);
        // 移除已完成的任务
        const completedIndices = new Set<number>();
        for (let i = 0; i < runningTasks.length; i++) {
          if (runningTasks[i] !== undefined) {
            const taskStatus = await Promise.race([
              runningTasks[i].then(() => 'completed'),
              Promise.resolve('pending')
            ]);
            if (taskStatus === 'completed') {
              completedIndices.add(i);
            }
          }
        }
        // 清理完成的任务
        for (const idx of Array.from(completedIndices).sort((a, b) => b - a)) {
          runningTasks.splice(idx, 1);
        }
      }

      // 更新进度
      const completedCount = chunks.filter(c => c.status === 'completed').length;
      this.progressTracker.emit('chapter:progress', {
        completedChunks: completedCount,
        totalChunks
      });
    }

    console.log(`[并行生成] 所有分块生成完成`);
  }

  /**
   * 保存检查点
   */
  private async saveCheckpoint(chapterNumber: number, chunks: ChapterChunk[]): Promise<void> {
    if (!this.checkpointManager) return;

    await this.checkpointManager.save(chapterNumber, {
      chapterNumber,
      status: 'in_progress',
      chunks,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * 生成章节（供Workflow调用的接口）
   */
  async generateChapter(context: {
    chapter: Chapter;
    worldview?: any;
    characters?: any[];
    scenes?: Scene[];
    context?: string;
    outputDir?: string;
    novelConfig?: any;
  }): Promise<AgentResult> {
    return this.execute({
      chapter: context.chapter,
      scenes: context.scenes,
      worldview: context.worldview,
      characters: context.characters,
      outputDir: context.outputDir,
      novelConfig: context.novelConfig,
      context: context.context
    });
  }
}
