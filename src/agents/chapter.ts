// src/agents/chapter.ts
import { BaseAgent, AgentContext, AgentResult } from './base';
import { Chapter, ChapterSchema, AgentConfig } from '../models/novel';
import { BaseLLMClient } from '../llm/client';
import * as fsp from 'fs/promises';
import * as path from 'path';

export class ChapterPlannerAgent extends BaseAgent {
  constructor(llmClient: BaseLLMClient, config: AgentConfig) {
    super(llmClient, config);
    this.initTemplates('chapter');
    console.log(`[ChapterPlannerAgent] 使用模板: chapter (番茄小说风格)`);
  }

  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      const worldview = context.worldview;
      const characters = context.characters || [];
      const targetChapters = context.targetChapters || 10;
      const outputDir = context.outputDir || './output/novels';
      const novelName = context.novelConfig?.name || '未命名小说';

      console.log(`📋 开始规划 ${targetChapters} 个章节...`);
      console.log(`🍅 番茄小说风格：高密度爽点设计`);
      console.log(`💾 每规划一章立即保存（防中断）\n`);

      const chapters: Chapter[] = [];
      const previousChapterTitles: string[] = [];
      const previousChapterEndings: string[] = []; // 存储每章的结尾内容

      // 确保输出目录存在
      const planDir = path.join(outputDir, novelName, 'plan');
      await fsp.mkdir(planDir, { recursive: true });
      const chaptersFilePath = path.join(planDir, 'chapters.yaml');

      for (let i = 1; i <= targetChapters; i++) {
        const previousChapterEnding = previousChapterEndings.length > 0 ? previousChapterEndings[i - 2] : null;
        let chapter = await this.planChapter(i, worldview, characters, previousChapterTitles, context.novelConfig, context.arcContext, previousChapterEnding);

        // 验证章节连贯性（从第二章开始）
        if (i > 1 && chapters.length > 0) {
          const previousChapter = chapters[i - 2];
          const validation = await this.validateContinuity(chapter, previousChapter, previousChapterEnding);
          
          if (!validation.passed) {
            console.warn(`\n⚠️ 章节 ${i} 连贯性检查发现问题：`);
            validation.issues.forEach(issue => console.warn(`  - ${issue}`));
            
            // 尝试自动修正大纲
            console.log(`\n🔄 尝试自动修正章节 ${i} 大纲...`);
            chapter = await this.autoFixContinuity(chapter, previousChapter, previousChapterEnding, validation.issues);
            console.log(`✅ 修正完成\n`);
          }
        }

        chapters.push(chapter);

        // 记录标题用于避免重复
        previousChapterTitles.push(chapter.title);

        // 提取并存储本章的结尾内容（用于下一章的衔接）
        const chapterEnding = this.extractChapterEnding(chapter.outline);
        if (chapterEnding) {
          previousChapterEndings.push(chapterEnding);
          console.log(`  ✓ 提取本章结尾内容，用于下一章衔接`);
        }

        // 检查新角色
        const newCharacters = this.detectNewCharacters(chapter.outline, characters);
        if (newCharacters.length > 0) {
          context.newCharacters = [...(context.newCharacters || []), ...newCharacters];
          console.log(`  检测到 ${newCharacters.length} 个新角色`);
        }

        console.log(`  ✓ 章节 ${i} 规划完成: ${chapter.title}`);

        // 立即保存到文件（防中断）
        await this.saveChaptersToFile(chapters, chaptersFilePath);
        console.log(`  💾 章节 ${i} 已保存到文件\n`);
      }

      return {
        success: true,
        data: {
          chapters,
          newCharacters: context.newCharacters || []
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  private async planChapter(
    chapterNum: number,
    worldview: any,
    characters: any[],
    previousChapterTitles: string[],
    novelConfig?: any,
    arcContext?: any,
    previousChapterEnding?: string
  ): Promise<Chapter> {
    const systemPrompt = await this.getSystemPrompt();
    const characterNames = characters.map(c => c.name).join('、');
    const previousSummary = chapterNum > 1 ? `前一章概要：需要根据故事发展继续` : '这是开篇章节';

    // 构建前几章标题列表
    const titlesList = previousChapterTitles.length > 0
      ? `前几章标题：\n${previousChapterTitles.map((title, index) => `- 第${index + 1}章：${title}`).join('\n')}`
      : '这是第一章，无前几章标题参考';

    // 构建前章结尾信息（如果有）
    const previousEndingInfo = previousChapterEnding ? `
**⚠️ 前一章结尾内容（必须承接）**：
${previousChapterEnding}

**【强制要求】前一章结尾检查**：
1. 前一章最后状态是什么？（如：在同学会现场/刚接系统任务/正要去某地）
2. 前一章是否提到"接下来"、"然后"、"随即"、"现在才开始"等连接词？如果有，这些连接词后的内容必须在本章开头或前部分出现
3. 前一章结尾是否有"未完成"标志？（如"现在才开始"、"接下来"、"聚会继续进行"、"真正开始"）
   - **如果有**：本章必须从前文中断的场景继续，不能跳到新场景
   - **举例**：第4章结尾"同学会，现在才是真正开始" → 第5章必须继续写同学会，不能直接跳到第二天

**承接场景必须包含的要素**：
- 如果前文在某个场景（如同学会），本章必须继续描写该场景直到有明确的结束标志
- 明确的结束标志：场景转换描写（如"离开酒店"、"回到家里"、"次日清晨"）
- 结尾前需要有悬念钩子或过渡描写

**常见错误（必须避免）**：
❌ 错误：前章结尾"同学会继续进行" → 本章开头"次日清晨在酒店醒来"（跳过了同学会）
✅ 正确：前章结尾"同学会继续进行" → 本章开头"宴会厅内，众人围在林风身边" → 描写同学会后续 → "聚会结束时已是深夜" → 再写第二天

**时间线规则**：
- 如果前文没有明确时间跳跃描述（如"次日"、"一周后"），本章必须从当前时间继续
- 只有在前文明确写了"离开某地"、"场景结束"或时间转换后，本章才能写新场景
` : '';

    // 添加分卷上下文
    const arcContextInfo = arcContext ? `
---
分卷信息：
- 当前卷：第 ${arcContext.arcNumber} 卷
- 卷标题：${arcContext.arcTitle}
- 核心冲突：${arcContext.arcSummary}
- 主线概要：${arcContext.mainStoryline}
---
` : '';

    const userPrompt = `规划第${chapterNum}章：

小说类型：${novelConfig?.genre || '未知'}
${novelConfig?.narrativeTone ? `叙事基调（核心设定）：${novelConfig.narrativeTone}\n` : ''}
世界观：${JSON.stringify(worldview, null, 2)}
现有角色：${characterNames || '无'}
${previousSummary}
${titlesList}
${previousEndingInfo}
${arcContextInfo}

请以JSON格式返回章节规划，包含以下字段：
{
  "title": "章节标题（4-10字，必须避免与前几章重复使用相同模式和关键词）",
  "summary": "100-200字的章节简介",
  "targetWords": 2000,
  "outline": "详细的情节发展脉络（500字以上）",
  "scenes": ["场景1", "场景2"],
  "characters": ["出场角色1", "出场角色2"]
}`;

    // Debug: 输出完整的 LLM 请求
    const debugOutput = {
      timestamp: Date.now(),
      request: {
        systemPrompt,
        userPrompt,
        temperature: this.config.temperature ?? 0.7,
        maxTokens: this.config.maxTokens ?? 3000
      }
    };

    // 保存到 debug 目录
    const debugDir = path.join(process.cwd(), 'output', 'debug');
    await fsp.mkdir(debugDir, { recursive: true });
    const debugFile = path.join(debugDir, `chapter_planner_request_${Date.now()}.txt`);
    await fsp.writeFile(debugFile, JSON.stringify(debugOutput, null, 2), 'utf-8');

    const response = await this.llmClient.chat({
      systemPrompt,
      userPrompt,
      temperature: this.config.temperature ?? 0.7,
      maxTokens: this.config.maxTokens ?? 3000
    });

    return this.parseChapter(response, chapterNum);
  }
  
  private parseChapter(text: string, chapterNum: number): Chapter {
    try {
      // 尝试提取JSON
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);

        const result = ChapterSchema.parse({
          chapterNumber: chapterNum,
          title: parsed.title || `第${chapterNum}章`,
          summary: parsed.summary || '章节简介',
          targetWords: parsed.targetWords || 2000,
          outline: parsed.outline || text,
          scenes: Array.isArray(parsed.scenes) ? parsed.scenes : [],
          characters: Array.isArray(parsed.characters) ? parsed.characters : []
        });

        return result;
      }
    } catch (error) {
      console.warn(`章节${chapterNum}的JSON解析失败，使用文本解析`);
    }

    // 文本解析fallback
    return {
      chapterNumber: chapterNum,
      title: this.extractValue(text, '标题') || `第${chapterNum}章`,
      summary: this.extractValue(text, '简介') || '章节简介',
      targetWords: this.extractNumber(text, '字数') || 2000,
      outline: text,
      scenes: this.extractArray(text, '场景'),
      characters: this.extractArray(text, '角色'),
      status: 'pending'
    };
  }

  private detectNewCharacters(outline: string, existingCharacters: any[]): string[] {
    const existingNames = new Set(existingCharacters.map(c => c.name));
    const newCharacters: string[] = [];

    // 简化处理：检测常见的人名模式
    const namePatterns = [
      /([一-龥]{2,3})(?:出现|登场|出现)/g,
      /(?:角色|人物|名字叫)([一-龥]{2,3})/g
    ];

    for (const pattern of namePatterns) {
      const matches = outline.matchAll(pattern);
      for (const match of matches) {
        const name = match[1];
        if (!existingNames.has(name) && !newCharacters.includes(name)) {
          newCharacters.push(name);
        }
      }
    }

    return newCharacters;
  }

  private extractValue(text: string, field: string): string | undefined {
    const patterns = [
      new RegExp(`${field}[:：]([^\\n]*)`),
      new RegExp(`${field}\\s*([^\\n]*)`)
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
    return undefined;
  }

  private extractNumber(text: string, field: string): number | undefined {
    const value = this.extractValue(text, field);
    if (value) {
      const num = parseInt(value);
      return isNaN(num) ? undefined : num;
    }
    return undefined;
  }

  private extractArray(text: string, field: string): string[] {
    const value = this.extractValue(text, field);
    if (value) {
      return value.split(/[、，,;；]/).map(s => s.trim()).filter(s => s);
    }
    return [];
  }

  /**
   * 从章节大纲中提取结尾内容
   * 用于下一章的衔接检查
   */
  private extractChapterEnding(outline: string): string | null {
    // 优先查找明确的"结尾"或"悬念钩子"字段
    const explicitPatterns = [
      /结尾[：:]\s*([\s\S]{20,300}?)(?=\n\n|\n[0-9]|$)/,
      /结尾钩子[：:]\s*([\s\S]{20,300}?)(?=\n\n|\n[0-9]|$)/,
      /最后[：:]\s*([\s\S]{20,300}?)(?=\n\n|\n[0-9]|$)/,
      /悬念[：:]\s*([\s\S]{20,300}?)(?=\n\n|\n[0-9]|$)/,
    ];

    for (const pattern of explicitPatterns) {
      const match = outline.match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }

    // 检测"未完成状态"的结尾（如"现在才开始"、"接下来"等）
    const unfinishedPatterns = [
      /(现在|接下来|然后|随即|接着)[：:，,]\s*([\s\S]{50,300}?)(?=$)/,
      /(?:才|正要|准备)[\s\S]{50,300}$/,
    ];

    for (const pattern of unfinishedPatterns) {
      const match = outline.match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }

    // 按章节结构提取
    const sections = outline.split(/场景[三四五六]|结尾|最后|第六|高潮/);
    const lastSection = sections.pop()?.trim();
    if (lastSection && lastSection.length > 30) {
      // 提取最后部分，但保留上下文
      return lastSection.trim();
    }

    return null;
  }

  /**
   * 提取章节中未完成的事件/约定
   * 用于强制下一章承接
   */
  private extractPendingEvents(outline: string): string[] {
    const pendingEvents: string[] = [];

    // 检测"接下来要发生的事"
    const patterns = [
      /接下来(?:将|要|会)(?:.+?)(?:场景|见面|聚会|任务)/g,
      /(?:随后|随即|然后)(?:.+?)(?:场景|见面|聚会|任务)/g,
      /准备(?:去|前往|参加)(?:.+?)(?:场景|见面|聚会|任务)/g,
      /未完成[:：]\s*(.+)/g,
    ];

    for (const pattern of patterns) {
      const matches = outline.matchAll(pattern);
      for (const match of matches) {
        if (match[1] && !pendingEvents.includes(match[1].trim())) {
          pendingEvents.push(match[1].trim());
        }
      }
    }

    return pendingEvents;
  }

  validateOutput(output: string): boolean {
    return output.length > 100;
  }

  formatOutput(output: string): string {
    return output;
  }

  private async saveChaptersToFile(chapters: Chapter[], filePath: string): Promise<void> {
    const yaml = require('js-yaml');
    const content = yaml.dump({ chapters }, { indent: 2, lineWidth: -1 });
    await fsp.writeFile(filePath, content, 'utf-8');
  }

  /**
   * 验证章节与前文的连贯性
   * @returns 返回验证结果和需要修正的问题
   */
  private async validateContinuity(
    currentChapter: Chapter,
    previousChapter?: Chapter,
    previousEnding?: string
  ): Promise<{ passed: boolean; issues: string[] }> {
    if (!previousChapter || !previousEnding) {
      return { passed: true, issues: [] }; // 第一章无需验证
    }

    const issues: string[] = [];
    const outline = currentChapter.outline.toLowerCase();

    // 检测前文中的"未完成标志"
    const unfinishedPatterns = [
      /现在?(?:才|正要|准备|开始)/,
      /接下来(?:将|要|会)/,
      /随即|接着|然后/,
      /继续(?:进行|进行中)/
    ];

    const hasUnfinishedFlag = unfinishedPatterns.some(pattern => 
      pattern.test(previousChapter.outline)
    );

    if (hasUnfinishedFlag) {
      // 检查本章是否从当前场景继续
      const previousSceneKeywords = this.extractSceneKeywords(previousChapter.outline);
      const currentSceneKeywords = this.extractSceneKeywords(currentChapter.outline);

      // 如果前文场景和本章场景完全不重合，说明跳过了
      const hasOverlap = previousSceneKeywords.some(kw => currentSceneKeywords.includes(kw));
      
      if (!hasOverlap) {
        issues.push(`前文结尾包含未完成标志（如"现在才开始"），但本章直接进入新场景。需要承接前文场景：${previousSceneKeywords.join('、')}`);
      }
    }

    // 检查是否跳过了明确提到的约定/场景
    const previousEvents = this.extractPendingEvents(previousChapter.outline);
    if (previousEvents.length > 0) {
      for (const event of previousEvents) {
        const keywords = event.split(/[，、]/).map(k => k.trim()).filter(k => k.length > 1);
        let found = false;
        for (const keyword of keywords) {
          if (outline.includes(keyword)) {
            found = true;
            break;
          }
        }
        if (!found) {
          issues.push(`未承接前文事件：${event}`);
        }
      }
    }

    // 检查时间线跳跃
    const hasTimeJump = /^(次日|次日清晨|第二天|一周后|第二天晚上|隔天)/.test(
      currentChapter.outline.substring(0, 50)
    );
    
    if (hasTimeJump && !this.hasSceneTransition(previousChapter.outline)) {
      issues.push(`时间线跳跃但前文没有明确的场景转换描述。前文需要先写"离开某地"、"聚会结束"等过渡`);
    }

    return { passed: issues.length === 0, issues };
  }

  /**
   * 从大纲中提取场景关键词
   */
  private extractSceneKeywords(outline: string): string[] {
    const keywords: string[] = [];
    
    // 常见场景词汇
    const scenePatterns = [
      /同学会|聚会|宴会|party/i,
      /酒店|总统套房|套房/i,
      /4s店|4S店|车行|4s/i,
      /奢侈品店|爱马仕|hermès/i,
      /学校|校园|教室/i,
      /公司|办公室/i,
      /商场|广场|步行街/i,
      /餐厅|饭店/i
    ];

    for (const pattern of scenePatterns) {
      const match = outline.match(pattern);
      if (match) {
        keywords.push(match[0]);
      }
    }

    return keywords;
  }

  /**
   * 检查大纲是否有场景转换描述
   */
  private hasSceneTransition(outline: string): boolean {
    const transitionPatterns = [
      /离开|散场|结束|告别/,
      /回到|回家|回到宿舍/,
      /次日|第二天|隔天/,
      /场景转换|转场/
    ];

    return transitionPatterns.some(pattern => pattern.test(outline));
  }

  /**
   * 自动修正章节连贯性问题
   */
  private async autoFixContinuity(
    currentChapter: Chapter,
    previousChapter: Chapter,
    previousEnding: string,
    issues: string[]
  ): Promise<Chapter> {
    // 构建修正提示
    const fixPrompt = `
你是一位章节大纲修正专家。当前章节与前文存在连贯性问题，需要修正。

**前一章大纲**：
${previousChapter.outline}

**前一章结尾内容（必须承接）**：
${previousEnding}

**当前章节大纲（有问题）**：
${currentChapter.outline}

**发现的连贯性问题**：
${issues.map((issue, i) => `${i + 1}. ${issue}`).join('\n')}

**修正要求**：
1. 必须从当前章节大纲的开头部分，插入承接前文的场景描写
2. 承接部分应该占章节总字数的10-20%（200-500字）
3. 保持当前章节原有的核心情节和大爽点
4. 确保时间线连贯，不要突然跳跃
5. 修正后的章节应该有清晰的三段式结构：
   - 开头（承接前文，10-20%）
   - 发展（原有核心情节，60-80%）
   - 结尾（悬念/预告，10-20%）

**请直接返回修正后的章节规划JSON，不要解释**：
\`\`\`json
{
  "title": "${currentChapter.title}",
  "summary": "修正后的章节简介",
  "targetWords": ${currentChapter.targetWords},
  "outline": "修正后的大纲，开头必须承接前文",
  "scenes": ${JSON.stringify(currentChapter.scenes)},
  "characters": ${JSON.stringify(currentChapter.characters)}
}
\`\`\`
`;

    try {
      const response = await this.llmClient.chat({
        systemPrompt: '你是一位章节大纲修正专家。',
        userPrompt: fixPrompt,
        temperature: 0.7,
        maxTokens: 2000
      });

      const jsonMatch = response.match(/```json\n([\s\S]+?)\n```/);
      if (jsonMatch) {
        const fixedChapter = JSON.parse(jsonMatch[1]);
        return fixedChapter;
      }
    } catch (error) {
      console.error(`自动修正失败: ${error}`);
    }

    // 如果自动修正失败，返回原章节并记录警告
    return currentChapter;
  }
}
