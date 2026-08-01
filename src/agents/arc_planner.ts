// src/agents/arc_planner.ts
import { BaseAgent, AgentContext, AgentResult } from './base';
import { BaseLLMClient } from '../llm/client';
import { NovelArc, NovelOutline, ArcStrategy } from '../models/arc';
import { NovelConfig } from '../models/novel';
import * as fs from 'fs';
import * as path from 'path';

/**
 * 分卷规划 Agent
 */
export class ArcPlannerAgent extends BaseAgent {
  constructor(llmClient: BaseLLMClient, config: any) {
    super(llmClient, config);
    this.initTemplates('arc');
    console.log(`[ArcPlannerAgent] 使用模板: arc (番茄小说风格)`);
  }

  /**
   * 覆盖renderTemplate，支持同步调用
   */
  private renderTemplateSync(type: 'system' | 'user', data: any): string {
    if (this.templateManager && this.templateName && this.templateManager.hasTemplate(this.templateName)) {
      try {
        const template = this.templateManager.getTemplate(this.templateName);
        if (template && template[type]) {
          // 使用简单的Handlebars替换
          let content = template[type];
          // 简单的变量替换 {{variable}}
          content = content.replace(/\{\{(\w+)\}\}/g, (match: string, key: string) => {
            const keys = key.split('.');
            let value = data;
            for (const k of keys) {
              value = value?.[k];
            }
            return value !== undefined ? String(value) : match;
          });
          return content;
        }
      } catch (error) {
        console.warn(`[ArcPlannerAgent] 模板渲染失败:`, error);
      }
    }
    return '';
  }

  /**
   * 规划分卷
   */
  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      const config = context.novelConfig as NovelConfig;
      const strategy = context.arcStrategy as ArcStrategy || 'by_plot';

      console.log(`📋 [ArcPlanner] 规划分卷，策略: ${strategy}`);
      console.log(`  小说名称: ${config.name}`);
      console.log(`  固定卷数: 6卷`);
      console.log(`  每章字数: 2000字`);

      const arcs = await this.planArcs(config, strategy);

      console.log(`  生成分卷数: ${arcs.length}`);

      // 创建全局大纲
      const outline: NovelOutline = {
        novelName: config.name,
        genre: config.genre,
        targetWords: config.targetWordCount,
        targetChapters: Math.floor(config.targetWordCount / 2000),
        targetArcs: 6, // 固定6卷
        arcStrategy: strategy,
        arcs,
        theme: config.summary, // 使用 summary 作为主题
        coreConflict: config.description,
        finale: ''
      };

      return {
        success: true,
        data: { outline }
      };
    } catch (error) {
      console.error('[ArcPlanner] 执行出错:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  /**
   * 规划具体卷
   */
  private async planArcs(config: NovelConfig, strategy: ArcStrategy): Promise<NovelArc[]> {
    const prompt = this.buildPrompt(config, strategy);
    console.log('[ArcPlanner] 调用LLM生成分卷规划...');

    // 使用模板渲染 systemPrompt 和 userPrompt
    const templateData = this.buildTemplateData(config, strategy);
    const systemPrompt = this.renderTemplateSync('system', templateData);
    const userPrompt = this.renderTemplateSync('user', templateData);

    // 如果模板渲染失败，使用fallback
    const finalSystemPrompt = systemPrompt || '你是专业的小说分卷规划师，擅长将长篇小说划分为有逻辑关联的卷。请务必输出完整的JSON格式。';
    const finalUserPrompt = userPrompt || prompt;

    console.log('[ArcPlanner] 使用模板:', systemPrompt ? 'arc.hbs' : 'fallback');

    const response = await this.llmClient.chat({
      systemPrompt: finalSystemPrompt,
      userPrompt: finalUserPrompt,
      temperature: 0.7,
      maxTokens: 4000
    });

    console.log('[ArcPlanner] LLM响应完成，长度:', response.length);

    // 将LLM响应写入文档用于调试
    const debugDir = path.join(process.cwd(), 'output', 'debug');
    if (!fs.existsSync(debugDir)) {
      fs.mkdirSync(debugDir, { recursive: true });
    }
    const debugFile = path.join(debugDir, `arc_planner_response_${Date.now()}.txt`);
    fs.writeFileSync(debugFile, response, 'utf-8');
    console.log('[ArcPlanner] 响应已写入调试文件:', debugFile);

    const arcs = this.parseArcs(response, config);
    console.log('[ArcPlanner] 解析出分卷数:', arcs.length);

    // 如果解析失败，使用默认分卷（固定6卷）
    if (arcs.length === 0) {
      console.warn('[ArcPlanner] 解析失败，使用默认单卷结构');
      const chaptersPerArc = Math.floor(config.targetWordCount / 2000 / 6);
      return this.getDefaultArc(config, chaptersPerArc);
    }

    return arcs;
  }

  private buildPrompt(config: NovelConfig, strategy: ArcStrategy): string {
    // 固定6卷，每章2000字
    const targetArcs = 6;
    const chaptersPerArc = Math.floor(config.targetWordCount / 2000 / targetArcs);

    return `根据以下小说设定，规划分卷（Arc）结构：

小说名称: ${config.name}
类型: ${config.genre}
目标字数: ${config.targetWordCount}
目标章节数: ${chaptersPerArc * targetArcs}
目标卷数: ${targetArcs} (固定6卷)
分卷策略: ${strategy}

分卷要求：
1. 每卷约 ${chaptersPerArc} 章 (每章2000字)
2. 每卷要有独立的核心冲突和主线
3. 卷与卷之间要有连贯性和递进关系
4. 每卷设置 2-3 个里程碑节点
5. 根据策略（${strategy}）合理划分剧情

请输出 JSON 格式：
{
  "arcs": [
    {
      "arcId": "arc-001",
      "arcNumber": 1,
      "title": "卷标题",
      "summary": "本卷核心冲突（100-200字）",
      "mainStoryline": "本卷主线概要（200-500字）",
      "targetChapters": ${chaptersPerArc},
      "targetWords": ${chaptersPerArc * 2000},
      "status": "planning",
      "startChapter": 1,
      "endChapter": ${chaptersPerArc},
      "milestones": [
        {"chapter": 5, "event": "里程碑事件1", "completed": false},
        {"chapter": ${Math.floor(chaptersPerArc / 2)}, "event": "里程碑事件2", "completed": false}
      ]
    }
  ]
}`;
  }

  private buildTemplateData(config: NovelConfig, strategy: ArcStrategy): any {
    // 固定6卷，每章2000字
    const targetArcs = 6;
    const chaptersPerArc = Math.floor(config.targetWordCount / 2000 / targetArcs);

    return {
      arcNumber: 1, // 规划时从第1卷开始
      novelName: config.name,
      genre: config.genre,
      narrativeTone: config.narrativeTone,
      targetArcs,
      targetWords: config.targetWordCount,
      chaptersPerArc,
      arcStrategy: strategy,
      worldview: {
        timePeriod: '现代都市',
        geography: '都市社会'
      }
    };
  }

  private parseArcs(response: string, config: NovelConfig): NovelArc[] {
    try {
      // 移除 markdown 代码块标记
      const cleanedResponse = response.replace(/```json\s*/g, '').replace(/```\s*/g, '');

      // 尝试匹配完整的 JSON 对象
      const jsonMatch = cleanedResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const arcs = parsed.arcs || [];
        console.log('[ArcPlanner] JSON解析成功');
        return arcs;
      }

      // 如果没有找到完整 JSON，尝试修复不完整的 JSON
      console.warn('[ArcPlanner] 未找到完整JSON，尝试修复...');
      const repaired = this.repairIncompleteJson(cleanedResponse);
      if (repaired) {
        const parsed = JSON.parse(repaired);
        const arcs = parsed.arcs || [];
        console.log('[ArcPlanner] JSON修复成功');
        return arcs;
      }

      console.warn('[ArcPlanner] 未找到JSON格式响应');
      return [];
    } catch (error) {
      console.error('[ArcPlanner] 解析分卷规划失败:', error);
      console.error('[ArcPlanner] 响应内容:', response.substring(0, 1000));
      return [];
    }
  }

  /**
   * 尝试修复不完整的 JSON
   */
  private repairIncompleteJson(response: string): string | null {
    try {
      // 找到第一个 { 和最后一个 }
      const firstBrace = response.indexOf('{');
      const lastBrace = response.lastIndexOf('}');

      if (firstBrace === -1 || lastBrace === -1) {
        return null;
      }

      // 提取可能完整的部分
      let candidate = response.substring(firstBrace, lastBrace + 1);

      // 尝试闭合未完成的数组或对象
      const openBraces = (candidate.match(/\{/g) || []).length;
      const closeBraces = (candidate.match(/\}/g) || []).length;
      const openBrackets = (candidate.match(/\[/g) || []).length;
      const closeBrackets = (candidate.match(/\]/g) || []).length;

      // 闭合缺失的括号
      for (let i = 0; i < openBraces - closeBraces; i++) {
        candidate += '}';
      }
      for (let i = 0; i < openBrackets - closeBrackets; i++) {
        candidate += ']';
      }

      // 尝试解析
      JSON.parse(candidate);
      return candidate;
    } catch {
      return null;
    }
  }

  /**
   * 生成默认分卷（固定6卷）
   */
  private getDefaultArc(config: NovelConfig, chaptersPerArc: number): NovelArc[] {
    const arcs: NovelArc[] = [];
    for (let i = 1; i <= 6; i++) {
      arcs.push({
        arcId: `arc-${i.toString().padStart(3, '0')}`,
        arcNumber: i,
        title: `第${i}卷`,
        summary: config.summary || `第${i}卷内容`,
        mainStoryline: config.description || `第${i}卷故事`,
        targetChapters: chaptersPerArc,
        targetWords: chaptersPerArc * 2000,
        status: 'planning',
        startChapter: (i - 1) * chaptersPerArc + 1,
        endChapter: i * chaptersPerArc,
        milestones: []
      });
    }
    return arcs;
  }

  validateOutput(output: string): boolean {
    return output.length > 100;
  }

  formatOutput(output: string): string {
    return output;
  }
}
