// src/agents/worldview.ts
import { BaseAgent, AgentContext, AgentResult } from './base';
import { BaseLLMClient } from '../llm/client';
import { AgentConfig } from '../models/novel';
import { WorldviewSchema, Worldview } from '../models/novel';

export class WorldviewAgent extends BaseAgent {
  constructor(llmClient: BaseLLMClient, config: AgentConfig) {
    super(llmClient, config);
    this.initTemplates('worldview');
  }

  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      await this.initTemplates('worldview');

      const variables = {
        name: context.novelConfig?.name || '未知',
        genre: context.novelConfig?.genre || '小说',
        summary: context.novelConfig?.summary || '',
        narrativeTone: context.novelConfig?.narrativeTone || '',
        protagonist: context.novelConfig?.protagonist || { name: '', description: '' },
        targetReaders: context.novelConfig?.targetReaders || '大众读者',
        targetWordCount: context.novelConfig?.targetWordCount || 50000
      };

      const { systemPrompt, userPrompt } = await this.renderTemplate(variables);

      console.log('🌍 调用LLM生成世界观...');

      // 调用LLM生成世界观
      const response = await this.llmClient.chat({
        systemPrompt,
        userPrompt,
        temperature: this.config.temperature ?? 0.8,
        maxTokens: this.config.maxTokens ?? 4000
      });

      console.log('✓ LLM响应完成');

      // 验证输出
      if (!this.validateOutput(response)) {
        return {
          success: false,
          error: '世界观生成失败，格式不正确'
        };
      }

      // 解析为结构化数据
      const worldview = this.parseWorldview(response);

      return {
        success: true,
        data: {
          worldview,
          worldviewText: this.formatOutput(response)
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  validateOutput(output: string): boolean {
    const requiredFields = ['时代背景', '地理环境', '历史背景'];
    const hasField = requiredFields.some(field => output.includes(field));
    return hasField && output.length > 100;
  }

  formatOutput(output: string): string {
    const timestamp = new Date().toLocaleString('zh-CN');
    return `# 世界观设定\n\n${output}\n\n---\n*生成时间: ${timestamp}*\n`;
  }



  private parseWorldview(text: string): Worldview {
    // 使用正则表达式提取结构化数据
    const timePeriod = this.extractField(text, '时代背景') || '未知';
    const geography = this.extractField(text, '地理环境') || '未知';
    const history = this.extractField(text, '历史背景') || text;

    return {
      timePeriod,
      geography,
      history,
      cultures: this.extractList(text, '文化背景'),
      factions: this.extractList(text, '势力'),
      rules: this.extractList(text, '规则')
    };
  }

  private extractField(text: string, fieldName: string): string | null {
    const patterns = [
      new RegExp(`${fieldName}[:：](.*?)(?=\n|$)`),
      new RegExp(`${fieldName}\\s*(.*?)(?=\n|$)`),
      new RegExp(`${fieldName}[：:]\s*([^\\n]*)`)
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
    return null;
  }

  private extractList(text: string, fieldName: string): string[] {
    const patterns = [
      new RegExp(`${fieldName}[:：]([^\\n]*)`),
      new RegExp(`${fieldName}\\s*([^\\n]*)`)
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        // 分割常见的分隔符
        return match[1].split(/[、，,;；]/).map(s => s.trim()).filter(s => s);
      }
    }
    return [];
  }
}
