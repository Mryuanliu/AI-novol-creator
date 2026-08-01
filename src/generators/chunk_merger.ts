/**
 * 分块合并器
 * 将多个分块合并为一个完整的章节
 */
import { ChapterChunk, ChunkMergeOptions, QualityReport } from '../types/generation';

export class ChunkMerger {
  private defaultOptions: ChunkMergeOptions = {
    smoothing: true,
    smoothingLength: 100,
    preserveSceneBreaks: true,
    addChapterTitle: false
  };

  /**
   * 合并分块为完整章节
   */
  async mergeChunks(
    chunks: ChapterChunk[],
    options?: Partial<ChunkMergeOptions>
  ): Promise<string> {
    console.log(`[Merger] 合并 ${chunks.length} 个分块`);

    const mergeOptions = { ...this.defaultOptions, ...options };

    // 过滤掉失败的分块
    const validChunks = chunks.filter(c => c.status === 'completed' && c.content);

    if (validChunks.length !== chunks.length) {
      console.warn(`[Merger] 部分分块失败: ${chunks.length - validChunks.length}/${chunks.length}`);
    }

    // 排序分块
    validChunks.sort((a, b) => a.chunkIndex - b.chunkIndex);

    // 添加平滑过渡
    let mergedContent = '';

    for (let i = 0; i < validChunks.length; i++) {
      const chunk = validChunks[i];
      let content = chunk.content!;

      // 第一个分块不需要处理开头
      if (i > 0 && mergeOptions.smoothing) {
        content = await this.addSmoothTransition(
          validChunks[i - 1].content!,
          content,
          mergeOptions.smoothingLength
        );
      }

      // 添加场景分隔符
      if (mergeOptions.preserveSceneBreaks && i > 0) {
        const prevScene = validChunks[i - 1].sceneIndex;
        const currScene = chunk.sceneIndex;

        if (prevScene !== undefined && currScene !== undefined && prevScene !== currScene) {
          content = `\n\n***\n\n${content}`;
        }
      }

      mergedContent += content;
    }

    console.log(`[Merger] 合并完成: ${mergedContent.length}字`);

    return mergedContent;
  }

  /**
   * 添加平滑过渡
   */
  private async addSmoothTransition(
    prevContent: string,
    currContent: string,
    length: number
  ): Promise<string> {
    // 取前文的结尾部分
    const prevEnding = prevContent.slice(-length);

    // 取当前内容的开头部分
    const currBeginning = currContent.slice(0, length);

    // 检查是否需要添加过渡
    const needsTransition = this.detectTransitionNeed(prevEnding, currBeginning);

    if (!needsTransition) {
      return currContent;
    }

    // 生成过渡文本（可选：可以调用LLM生成）
    const transition = this.generateSimpleTransition(prevEnding, currBeginning);

    return `${transition}\n\n${currContent}`;
  }

  /**
   * 检测是否需要过渡
   */
  private detectTransitionNeed(prevEnding: string, currBeginning: string): boolean {
    // 如果结尾有段落分隔符，可能不需要
    if (prevEnding.trim().endsWith('\n\n')) {
      return false;
    }

    // 如果开头有时间/地点标记，可能不需要
    if (/^\s*(此时|随后|不久|与此同时|突然)/.test(currBeginning.trim())) {
      return false;
    }

    return true;
  }

  /**
   * 生成简单过渡
   */
  private generateSimpleTransition(prevEnding: string, currBeginning: string): string {
    // 简单方案：添加空行
    return '\n';
  }

  /**
   * 分析合并质量
   */
  analyzeMergeQuality(chunks: ChapterChunk[], mergedContent: string): QualityReport {
    const completedChunks = chunks.filter(c => c.status === 'completed');
    const lengths = completedChunks.map(c => c.content?.length || 0);

    const totalLength = mergedContent.length;
    const averageChunkLength = lengths.reduce((a, b) => a + b, 0) / lengths.length;

    // 计算方差
    const variance = lengths.reduce((sum, len) => {
      return sum + Math.pow(len - averageChunkLength, 2);
    }, 0) / lengths.length;

    // 质量评分（简单版）
    let qualityScore = 100;

    if (completedChunks.length < chunks.length) {
      qualityScore -= 20;
    }

    if (variance > averageChunkLength * averageChunkLength * 0.5) {
      qualityScore -= 10;
    }

    if (totalLength < 3000) {
      qualityScore -= 15;
    }

    return {
      totalChunks: chunks.length,
      completedChunks: completedChunks.length,
      totalLength,
      averageChunkLength,
      lengthVariance: Math.sqrt(variance),
      qualityScore: Math.max(0, qualityScore)
    };
  }
}
