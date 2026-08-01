/**
 * 章节分块器
 * 将章节按照不同策略划分为多个分块
 */
import { Chapter, Scene } from '../models/novel';
import { ChapterChunk } from '../types/generation';

export class ChapterChunker {
  /**
   * 分块策略配置
   */
  private readonly strategies = {
    byScene: 'byScene',           // 按场景分块
    byWordCount: 'byWordCount',   // 按字数分块
    byPlotPoint: 'byPlotPoint'    // 按情节点分块
  };

  constructor(private config: {
    strategy: string;
    minChunkSize: number;
    maxChunkSize: number;
    targetChunkSize: number;
  }) {}

  /**
   * 将章节划分为多个分块
   */
  async chunkChapter(
    chapter: Chapter,
    scenes: Scene[],
    options?: {
      forceChunkCount?: number;    // 强制分块数量
      customBreaks?: number[];     // 自定义断点位置
    }
  ): Promise<ChapterChunk[]> {
    console.log(`[Chunker] 开始分块: 第${chapter.chapterNumber}章`);

    const chunks: ChapterChunk[] = [];

    if (this.config.strategy === 'byScene') {
      // 按场景分块
      const sceneChunks = await this.chunkByScene(chapter, scenes);
      chunks.push(...sceneChunks);
    } else if (this.config.strategy === 'byWordCount') {
      // 按字数分块
      const wordChunks = await this.chunkByWordCount(chapter, options?.forceChunkCount);
      chunks.push(...wordChunks);
    } else if (this.config.strategy === 'byPlotPoint') {
      // 按情节点分块（需要AI分析）
      const plotChunks = await this.chunkByPlotPoint(chapter, options);
      chunks.push(...plotChunks);
    } else {
      throw new Error(`未知的分块策略: ${this.config.strategy}`);
    }

    // 设置上下文信息
    this.assignContexts(chunks, scenes);

    console.log(`[Chunker] 分块完成: ${chunks.length} 个分块`);
    return chunks;
  }

  /**
   * 按场景分块
   */
  private async chunkByScene(
    chapter: Chapter,
    scenes: Scene[]
  ): Promise<ChapterChunk[]> {
    const chunks: ChapterChunk[] = [];

    if (scenes.length === 0) {
      // 如果没有场景，按字数分块
      console.warn('[Chunker] 没有场景，改用字数分块');
      return await this.chunkByWordCount(chapter);
    }

    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];

      // 每个场景作为一个分块
      const chunk: ChapterChunk = {
        chunkId: `ch${chapter.chapterNumber}_chunk${i}`,
        chapterNumber: chapter.chapterNumber,
        chunkIndex: i,
        totalChunks: scenes.length,
        sceneIndex: i,
        targetWords: this.calculateSceneTargetWords(scene, chapter.targetWords, scenes.length),
        outline: this.generateSceneOutline(scene, i, scenes.length),
        context: {
          previousChunks: [],
          followingChunks: []
        },
        status: 'pending'
      };

      chunks.push(chunk);
    }

    // 调整总分块数（如果有复合场景）
    chunks.forEach(c => c.totalChunks = chunks.length);

    return chunks;
  }

  /**
   * 按字数分块
   */
  private async chunkByWordCount(
    chapter: Chapter,
    forceChunkCount?: number
  ): Promise<ChapterChunk[]> {
    const targetTotal = chapter.targetWords || 2000;
    const chunkCount = forceChunkCount || Math.ceil(targetTotal / this.config.targetChunkSize);
    const wordsPerChunk = Math.ceil(targetTotal / chunkCount);

    const chunks: ChapterChunk[] = [];

    for (let i = 0; i < chunkCount; i++) {
      const chunk: ChapterChunk = {
        chunkId: `ch${chapter.chapterNumber}_chunk${i}`,
        chapterNumber: chapter.chapterNumber,
        chunkIndex: i,
        totalChunks: chunkCount,
        targetWords: wordsPerChunk,
        outline: this.generateSequentialOutline(chapter, i, chunkCount),
        context: {
          previousChunks: [],
          followingChunks: []
        },
        status: 'pending'
      };

      chunks.push(chunk);
    }

    return chunks;
  }

  /**
   * 按情节点分块（需要AI分析）
   */
  private async chunkByPlotPoint(
    chapter: Chapter,
    options?: { forceChunkCount?: number }
  ): Promise<ChapterChunk[]> {
    // 调用LLM分析章节大纲，识别关键情节点
    const plotPoints = await this.analyzePlotPoints(chapter);

    const chunkCount = options?.forceChunkCount || plotPoints.length || 3;
    const chunks: ChapterChunk[] = [];

    for (let i = 0; i < chunkCount; i++) {
      const chunk: ChapterChunk = {
        chunkId: `ch${chapter.chapterNumber}_chunk${i}`,
        chapterNumber: chapter.chapterNumber,
        chunkIndex: i,
        totalChunks: chunkCount,
        targetWords: Math.ceil((chapter.targetWords || 2000) / chunkCount),
        outline: this.generatePlotOutline(chapter, plotPoints, i, chunkCount),
        context: {
          previousChunks: [],
          followingChunks: []
        },
        status: 'pending'
      };

      chunks.push(chunk);
    }

    return chunks;
  }

  /**
   * 设置上下文信息
   */
  private assignContexts(chunks: ChapterChunk[], scenes: Scene[]): void {
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];

      // 前面已生成的分块摘要
      chunk.context.previousChunks = [];
      for (let j = 0; j < i; j++) {
        chunk.context.previousChunks.push(chunks[j].outline);
      }

      // 后续待生成分块大纲
      chunk.context.followingChunks = [];
      for (let j = i + 1; j < chunks.length; j++) {
        chunk.context.followingChunks.push(chunks[j].outline);
      }
    }
  }

  /**
   * 计算场景目标字数
   */
  private calculateSceneTargetWords(
    scene: Scene,
    totalTargetWords: number,
    totalScenes: number
  ): number {
    // 基础平均
    let targetWords = totalTargetWords / totalScenes;

    // 根据场景重要性调整（如果有importance字段）
    const importance = (scene as any).importance;
    if (importance === 'high') {
      targetWords *= 1.5;
    } else if (importance === 'low') {
      targetWords *= 0.7;
    }

    // 限制范围
    return Math.max(
      this.config.minChunkSize,
      Math.min(this.config.maxChunkSize, targetWords)
    );
  }

  /**
   * 生成场景大纲
   */
  private generateSceneOutline(
    scene: Scene,
    index: number,
    totalScenes: number
  ): string {
    let outline = scene.description;

    // 添加定位信息
    if (totalScenes > 1) {
      const position = index === 0 ? '开头' :
                      index === totalScenes - 1 ? '结尾' :
                      '中间';
      outline += `（章节${position}部分）`;
    }

    return outline;
  }

  /**
   * 生成顺序大纲
   */
  private generateSequentialOutline(
    chapter: Chapter,
    index: number,
    totalChunks: number
  ): string {
    const progress = index / (totalChunks - 1);
    const stage = progress < 0.33 ? '开篇' :
                  progress < 0.66 ? '发展' :
                  '高潮/结局';

    return `${chapter.outline} - ${stage}部分（${index + 1}/${totalChunks}）`;
  }

  /**
   * 生成情节大纲
   */
  private generatePlotOutline(
    chapter: Chapter,
    plotPoints: any[],
    index: number,
    totalChunks: number
  ): string {
    const startPoint = plotPoints[index]?.summary || '';
    const endPoint = plotPoints[index + 1]?.summary || '';

    let outline = chapter.outline;

    if (startPoint) {
      outline += `\n- 起始情节: ${startPoint}`;
    }
    if (endPoint) {
      outline += `\n- 发展方向: ${endPoint}`;
    }

    return outline;
  }

  /**
   * 分析情节点（调用LLM）
   */
  private async analyzePlotPoints(chapter: Chapter): Promise<any[]> {
    // 这里需要调用LLM分析章节大纲
    // 返回关键情节点列表
    // 简化实现：返回空数组，后续可以扩展
    console.warn('[Chunker] 情节点分析功能尚未实现，使用默认分块');
    return [];
  }
}
