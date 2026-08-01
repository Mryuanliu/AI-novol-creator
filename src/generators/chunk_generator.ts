/**
 * 分块生成器
 * 负责生成单个章节分块的内容
 */
import { ChapterChunk } from '../types/generation';
import { BaseLLMClient } from '../llm/client';
import { TemplateManager } from '../prompts/template_manager';
import { TemplateRenderer } from '../prompts/prompt_renderer';
import { loadConfig } from '../utils/config';

export class ChunkGenerator {
  private generationHistory: Map<string, number[]> = new Map();
  private templateManager?: TemplateManager;
  private renderer?: TemplateRenderer;

  constructor(
    private llmClient: BaseLLMClient,
    private config: {
      temperature: number;
      maxTokens: number;
      retryTimes: number;
    }
  ) {
    this.initTemplates();
  }

  /**
   * 初始化模板系统
   */
  private async initTemplates(): Promise<void> {
    try {
      const config = await loadConfig();
      if (config.prompt_templates?.enabled) {
        this.templateManager = new TemplateManager();
        this.renderer = new TemplateRenderer(this.templateManager);

        // 注册所有模板
        await this.templateManager.registerTemplatesDir(
          config.prompt_templates.templates_dir || './src/prompts/templates'
        );
        this.templateManager.markInitialized();
      }
    } catch (error) {
      console.warn(`[ChunkGenerator] 模板初始化失败:`, error);
    }
  }

  /**
   * 生成单个分块
   */
  async generateChunk(
    chunk: ChapterChunk,
    context?: {
      worldview?: any;
      characters?: any[];
      globalContext?: string;
      characterStates?: Map<string, any>;
      novelConfig?: any;
    }
  ): Promise<{ success: boolean; content?: string; error?: string }> {
    console.log(`[Generator] 生成分块 ${chunk.chunkIndex + 1}/${chunk.totalChunks}`);

    chunk.status = 'generating';

    try {
      // 构建Prompt
      const prompt = await this.buildChunkPrompt(chunk, context);

      // 调用LLM生成（带重试），传递目标字数
      const content = await this.generateWithRetry(prompt, chunk.targetWords);

      // 验证生成内容
      if (!this.validateChunk(content, chunk)) {
        throw new Error('生成内容不符合要求');
      }

      // 更新分块状态
      chunk.content = content;
      chunk.status = 'completed';
      chunk.generatedAt = new Date().toISOString();

      // 记录生成历史
      this.recordHistory(chunk, content);

      console.log(`[Generator] 分块 ${chunk.chunkIndex + 1} 生成完成 (${content.length}字, 目标: ${chunk.targetWords}字)`);

      return {
        success: true,
        content
      };
    } catch (error) {
      chunk.status = 'failed';
      chunk.error = error instanceof Error ? error.message : '未知错误';

      console.error(`[Generator] 分块 ${chunk.chunkIndex + 1} 生成失败:`, chunk.error);

      return {
        success: false,
        error: chunk.error
      };
    }
  }

  /**
   * 构建分块Prompt
   */
  private async buildChunkPrompt(
    chunk: ChapterChunk,
    context?: any
  ): Promise<{ systemPrompt: string; userPrompt: string }> {
    // 使用模板系统
    if (this.renderer && this.templateManager && this.templateManager.hasTemplate('chunked_creative')) {
      try {
        const previousChunk = chunk.context.previousChunks?.[chunk.context.previousChunks.length - 1] || '';
        const followingChunk = chunk.context.followingChunks?.[0] || '';

        const variables = {
          chapterNumber: chunk.chapterNumber,
          chapterTitle: `第${chunk.chapterNumber}章`,
          chapterSummary: context?.chapterSummary || '',
          chunkIndex: chunk.chunkIndex,
          totalChunks: chunk.totalChunks,
          chunkOutline: chunk.outline,
          targetWords: chunk.targetWords,
          genre: context?.novelConfig?.genre || '小说',
          scene: chunk.context.scene,
          characters: context?.characters || [],
          previousChunk,
          followingChunk,
          globalContext: context?.globalContext || '',
          characterProfiles: context?.characterProfiles || '',
          storyContext: context?.storyContext || '',
          previousChapterCliffhanger: context?.previousChapterCliffhanger || ''
        };

        const result = await this.renderer.renderTemplate('chunked_creative', variables);

        return {
          systemPrompt: result.systemPrompt || result.fullPrompt || '',
          userPrompt: result.userPrompt || ''
        };
      } catch (error) {
        console.warn(`[ChunkGenerator] 模板渲染失败:`, error);
      }
    }

    // Fallback to hardcoded prompt
    const systemPrompt = this.getSystemPrompt();

    // 上下文摘要
    let contextSummary = '';

    // 记忆上下文：角色档案
    if (context?.characterProfiles) {
      contextSummary += '=== 角色档案 ===\n';
      contextSummary += context.characterProfiles;
      contextSummary += '\n\n';
    }

    // 记忆上下文：前文摘要
    if (context?.storyContext) {
      contextSummary += '=== 前文摘要 ===\n';
      contextSummary += context.storyContext;
      contextSummary += '\n\n';
    }

    // 记忆上下文：上一章悬念
    if (context?.previousChapterCliffhanger) {
      contextSummary += '=== 上一章悬念 ===\n';
      contextSummary += `必须回应：${context.previousChapterCliffhanger}\n`;
      contextSummary += '\n';
    }

    // 分块上下文
    if (chunk.context.previousChunks && chunk.context.previousChunks.length > 0) {
      contextSummary += '=== 前文情节 ===\n';
      chunk.context.previousChunks.forEach((summary, idx) => {
        contextSummary += `${idx + 1}. ${summary}\n`;
      });
      contextSummary += '\n';
    }

    // 后续大纲
    if (chunk.context.followingChunks && chunk.context.followingChunks.length > 0) {
      contextSummary += '=== 后续大纲 ===\n';
      chunk.context.followingChunks.forEach((outline, idx) => {
        contextSummary += `${idx + 1}. ${outline}\n`;
      });
      contextSummary += '\n';
    }

    // 全局上下文（向量检索）
    if (context?.globalContext) {
      contextSummary += `=== 相关参考 ===\n${context.globalContext}\n\n`;
    }

    // 角色状态
    if (context?.characterStates && context.characterStates.size > 0) {
      contextSummary += '当前角色状态：\n';
      context.characterStates.forEach((state: any, name) => {
        contextSummary += `- ${name}: ${state.mentalState || '正常'}\n`;
      });
      contextSummary += '\n';
    }

    const userPrompt = `请创作第${chunk.chapterNumber}章的第${chunk.chunkIndex + 1}部分（共${chunk.totalChunks}部分）：

分块大纲：
${chunk.outline}

${contextSummary}

创作要求：
1. 字数控制在 ${chunk.targetWords} 字左右（±20%）
2. 保持与前文的连贯性和一致性
3. 符合角色设定和当前状态
4. 体现章节整体风格和主题
5. ${chunk.chunkIndex > 0 ? '自然承接上一部分' : '开篇要有吸引力'}
6. ${chunk.chunkIndex < chunk.totalChunks - 1 ? '为后续部分留有余地' : '做好本章收尾'}

请直接输出小说内容，不要包含任何说明性文字或标记。`;

    return { systemPrompt, userPrompt };
  }

  /**
   * 带重试的生成
   */
  private async generateWithRetry(
    prompt: { systemPrompt: string; userPrompt: string },
    targetWords: number = 1000
  ): Promise<string> {
    let lastError: Error | null = null;

    // 计算合适的 maxTokens：字符 × 2.3
    const maxOutputTokens = Math.ceil(targetWords * 2.3);

    for (let i = 0; i < this.config.retryTimes; i++) {
      try {
        const content = await this.llmClient.chat({
          systemPrompt: prompt.systemPrompt,
          userPrompt: prompt.userPrompt,
          temperature: this.config.temperature,
          maxTokens: maxOutputTokens
        });

        // 生成后字数检查和调整
        return this.adjustWordCount(content, targetWords);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('未知错误');

        if (i < this.config.retryTimes - 1) {
          console.warn(`[Generator] 生成失败，重试 ${i + 1}/${this.config.retryTimes}`);
          await this.delay(1000 * (i + 1)); // 指数退避
        }
      }
    }

    throw lastError;
  }

  /**
   * 调整内容字数以符合目标
   */
  private adjustWordCount(content: string, targetWords: number): string {
    const targetMin = Math.floor(targetWords * 0.85);
    const targetMax = Math.floor(targetWords * 1.15);

    if (content.length >= targetMin && content.length <= targetMax) {
      return content;
    }

    if (content.length > targetMax) {
      return this.trimContent(content, targetMax);
    }

    return content;
  }

  /**
   * 智能裁剪内容
   */
  private trimContent(content: string, maxLength: number): string {
    const paragraphs = content.split('\n\n');
    
    const prioritized = paragraphs.map((para, index) => {
      const score = this.calculateParagraphScore(para, index, paragraphs.length);
      return { text: para, score, index };
    });

    const sorted = [...prioritized].sort((a, b) => b.score - a.score);
    
    const selected: { text: string; index: number }[] = [];
    let currentLength = 0;
    
    for (const item of sorted) {
      if (currentLength + item.text.length <= maxLength) {
        selected.push({ text: item.text, index: item.index });
        currentLength += item.text.length;
      }
    }

    selected.sort((a, b) => a.index - b.index);
    
    return selected.map(s => s.text).join('\n\n');
  }

  /**
   * 计算段落重要性分数
   */
  private calculateParagraphScore(para: string, index: number, total: number): number {
    let score = 50;

    if (para.includes('"') || para.includes('"') || para.includes('"')) {
      score += 30;
    }

    const actionWords = ['说', '道', '答', '回', '叫', '喊', '问', '拿起', '放下', '走', '跑', '跳', '转身'];
    if (actionWords.some(word => para.includes(word))) {
      score += 20;
    }

    const keywords = ['突然', '忽然', '这时', '只见', '听到', '看到', '发现', '意识到'];
    if (keywords.some(word => para.includes(word))) {
      score += 15;
    }

    const sentences = para.split(/[。！？]/);
    if (sentences.length > 1) {
      const unique = new Set(sentences.map(s => s.trim())).size;
      if (unique / sentences.length < 0.7) {
        score -= 20;
      }
    }

    if (index < Math.floor(total * 0.2)) {
      score += 20;
    } else if (index >= Math.floor(total * 0.8)) {
      score += 15;
    }

    return score;
  }

  /**
   * 验证分块内容
   */
  private validateChunk(content: string, chunk: ChapterChunk): boolean {
    // 最小长度检查
    if (content.length < chunk.targetWords * 0.3) {
      console.warn(`[Generator] 分块内容过短: ${content.length}字`);
      return false;
    }

    // 最大长度检查
    if (content.length > chunk.targetWords * 3) {
      console.warn(`[Generator] 分块内容过长: ${content.length}字`);
      return false;
    }

    // 内容质量检查（可以加入更多规则）
    if (content.split('\n').length < 3) {
      console.warn(`[Generator] 分块结构过于简单`);
      return false;
    }

    return true;
  }

  /**
   * 记录生成历史
   */
  private recordHistory(chunk: ChapterChunk, content: string): void {
    const key = `${chunk.chapterNumber}_${chunk.chunkIndex}`;
    const history = this.generationHistory.get(key) || [];

    history.push(content.length);

    if (history.length > 5) {
      history.shift();
    }

    this.generationHistory.set(key, history);
  }

  /**
   * 获取系统Prompt
   */
  private getSystemPrompt(): string {
    return `你是一位专业小说作家，擅长创作引人入胜的故事。

写作原则：
1. 文字流畅优美，符合文学规范
2. 人物刻画立体，对话自然
3. 情节发展合理，节奏恰当
4. 场景描写生动，有画面感
5. 使用"展示而非讲述"的技巧
6. 保持与前文的连贯性

请注意：
- 每个分块都是章节的有机组成部分
- 分块之间要有自然的过渡
- 避免重复信息和自相矛盾`;
  }

  /**
   * 延迟函数
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
