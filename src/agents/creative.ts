// src/agents/creative.ts
import { BaseAgent, AgentContext, AgentResult } from './base';
import { BaseLLMClient } from '../llm/client';
import { AgentConfig } from '../models/novel';
import fs from 'fs/promises';
import path from 'path';
import { Chapter } from '../models/novel';
import { StoryMemoryManager } from '../memory/story_memory';
import { TieredMemoryManager } from '../memory/tiered_memory';
import { logLLMparams } from '../utils/log';

export class CreativeAgent extends BaseAgent {
  private memoryManager?: StoryMemoryManager | TieredMemoryManager;

  constructor(
    llmClient: BaseLLMClient,
    config: AgentConfig,
    memoryManager?: StoryMemoryManager | TieredMemoryManager
  ) {
    super(llmClient, config);
    this.memoryManager = memoryManager;
    this.initTemplates('creative');
    console.log(`[CreativeAgent] 使用模板: creative (番茄小说风格)`);
  }

  setMemoryManager(memoryManager: StoryMemoryManager | TieredMemoryManager): void {
    this.memoryManager = memoryManager;
  }

  /**
   * 压缩文本到指定长度，保留核心信息
   */
  private compressText(text: string, maxLength: number = 200): string {
    if (!text || text.length <= maxLength) {
      return text;
    }

    // 如果文本较短，直接截断
    if (text.length < 500) {
      return text.substring(0, maxLength - 3) + '...';
    }

    // 使用简单的句子分割和关键信息提取
    const sentences = text.split(/[。！？；\n]/).filter(s => s.trim().length > 0);

    // 按重要性排序：包含关键词的句子优先
    const keywords = ['主要', '核心', '关键', '重要', '目标', '冲突', '结局', '开始', '发展', '转折'];
    const scoredSentences = sentences.map(s => ({
      text: s.trim(),
      score: keywords.reduce((sum, kw) => sum + (s.includes(kw) ? 2 : 0), 0)
    }));

    // 选择高权重句子
    scoredSentences.sort((a, b) => b.score - a.score);
    const selected: string[] = [];
    let currentLength = 0;

    for (const sentence of scoredSentences) {
      if (currentLength + sentence.text.length + 3 > maxLength) {
        break;
      }
      selected.push(sentence.text);
      currentLength += sentence.text.length;
    }

    // 如果没有选中任何句子，取前几句
    if (selected.length === 0) {
      for (const sentence of sentences) {
        if (currentLength + sentence.length + 3 > maxLength) {
          break;
        }
        selected.push(sentence);
        currentLength += sentence.length;
      }
    }

    const result = selected.join('。') + (currentLength < maxLength ? '。' : '...');
    return result;
  }

  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      await this.initTemplates('creative');

      const chapter = context.chapter;
      const scenes = context.scenes || [];
      const worldview = context.worldview;
      const characters = context.characters || [];
      const baseOutputDir = context.outputDir || './output/novels';
      const novelDir = path.join(baseOutputDir, context.novelConfig?.name || 'novel');

      console.log(`✍️  正在创作章节 ${chapter.chapterNumber}...`);

      const content = await this.writeChapter(chapter, scenes, worldview, characters, context);

      // 确保输出目录存在
      await fs.mkdir(novelDir, { recursive: true });

      // 保存到文件
      const fileName = `${chapter.chapterNumber.toString().padStart(2, '0')}_${chapter.title}.md`;
      const outputPath = path.join(novelDir, fileName);

      await fs.writeFile(outputPath, content, 'utf-8');

      console.log(`✓ 章节已保存: ${fileName}`);
      console.log(`  字数: ${content.length}`);

      return {
        success: true,
        data: {
          content,
          filePath: outputPath,
          wordCount: content.length
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  private async writeChapter(
    chapter: Chapter,
    scenes: any[],
    _worldview: any,  // 添加下划线前缀
    characters: any[],
    context: AgentContext
  ): Promise<string> {
    // 获取记忆上下文
    let characterContext = '';
    let storyContext = '';
    let previousChapterCliffhanger = '';

    console.log(`[CreativeAgent] writeChapter 被调用，memoryManager 是否存在: ${!!this.memoryManager}`);

    if (this.memoryManager) {
      // 检查是 TieredMemoryManager 还是 StoryMemoryManager
      if ('getContext' in this.memoryManager) {
        // 使用 TieredMemoryManager
        const tieredMem = this.memoryManager as TieredMemoryManager;
        const context = await tieredMem.getContext(chapter.chapterNumber);
        characterContext = context.characterContext;
        storyContext = context.storyContext;

        console.log(`[记忆上下文] Token 统计:`, context.tokenStats);
      } else {
        // 使用 StoryMemoryManager
        characterContext = this.memoryManager.getCharacterContext();
        storyContext = this.memoryManager.getStoryContext(chapter.chapterNumber);
        console.log(`[记忆上下文] 角色档案长度: ${characterContext.length} 字符`);
        console.log(`[记忆上下文] 前文摘要长度: ${storyContext.length} 字符`);
      }

      // 获取上一章的悬念
      const previousChapter = chapter.chapterNumber - 1;
      if (previousChapter > 0 && 'getRecentSummaries' in this.memoryManager) {
        const summaries = this.memoryManager.getRecentSummaries(1);
        if (summaries.length > 0 && summaries[0].cliffhangers && summaries[0].cliffhangers.length > 0) {
          previousChapterCliffhanger = summaries[0].cliffhangers.join('; ');
          if (previousChapterCliffhanger) {
            console.log(`[记忆上下文] 上一章悬念: ${previousChapterCliffhanger}`);
          }
        }
      }
    } else {
      console.log('[CreativeAgent] memoryManager 不存在，跳过记忆上下文获取');
    }

    const variables = {
      chapterNumber: chapter.chapterNumber,
      title: chapter.title,
      summary: chapter.summary || '',
      outline: this.compressText(chapter.outline || '', 200),
      targetWords: chapter.targetWords,
      targetWordsMin: Math.floor(chapter.targetWords * 0.9),
      targetWordsMax: Math.floor(chapter.targetWords * 1.1),
      genre: context.novelConfig?.genre || '小说',
      narrativeTone: context.novelConfig?.narrativeTone || '',
      scenes: scenes,
      characters: characters.map(c => ({
        name: c.name,
        personality: c.personality || [],
        abilities: c.abilities || [],
        appearance: c.appearance,
        background: c.background
      })),
      // 新增：完整的角色档案和前文上下文（压缩到200字）
      characterProfiles: characterContext,
      storyContext: this.compressText(storyContext, 200),
      previousChapterCliffhanger: previousChapterCliffhanger
    };
    try {
      logLLMparams({
        variables
      }, 'chapterParam');

    }catch(e){

    }

    const { systemPrompt, userPrompt } = await this.renderTemplate(variables);
    try {
      logLLMparams({
      systemPrompt,
      userPrompt,
      }, 'chapter');

    }catch(e){

    }

    // 计算合适的 maxTokens：中文字符 × 0.6 (1 中文 ≈ 0.6 token)
    // 2000字符 × 0.6 = 1200 tokens
    const maxOutputTokens = 4000;

    // 确保 maxTokens 不超过 API 限制 (DeepSeek 限制为 8192)
    const MAX_TOKENS_LIMIT = 8192;
    if (maxOutputTokens > MAX_TOKENS_LIMIT) {
      console.warn(`[CreativeAgent] 计算的maxTokens ${maxOutputTokens} 超过限制 ${MAX_TOKENS_LIMIT}，已自动调整为 ${MAX_TOKENS_LIMIT}`);
    }
    const finalMaxTokens = Math.min(maxOutputTokens, MAX_TOKENS_LIMIT);

    console.log(`[CreativeAgent] 目标字数: ${chapter.targetWords}, 计算maxTokens: ${finalMaxTokens} (token换算: 1中文≈0.6token)`);

    const content = await this.llmClient.chat({
      systemPrompt,
      userPrompt,
      temperature: this.config.temperature ?? 0.9,
      maxTokens: finalMaxTokens
    });

    // 检查返回内容是否为空
    if (!content || content.trim().length === 0) {
      throw new Error('[CreativeAgent] LLM 返回空内容，章节创作失败');
    }

    logLLMparams({
      content
    }, 'chapterOutput');
    // // 生成后字数检查和调整
    // const adjustedContent = this.adjustWordCount(content, chapter);

    // 格式化为Markdown
    const markdown = `# ${chapter.title}

${content}

---
*本章字数: ${content.length}*
`;

    return markdown;
  }


  validateOutput(output: string): boolean {
    return output.length > 500;
  }

  formatOutput(output: string): string {
    return output;
  }
}
