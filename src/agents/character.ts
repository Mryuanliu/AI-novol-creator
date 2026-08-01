// src/agents/character.ts
import { BaseAgent, AgentContext, AgentResult } from './base';
import { Character, CharacterSchema } from '../models/novel';
import { CharacterGraph } from '../knowledge/character_graph';

export class CharacterAgent extends BaseAgent {
  private characterGraph: CharacterGraph;

  constructor(llmClient: any, config: any) {
    super(llmClient, config);
    this.characterGraph = new CharacterGraph();
  }

  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      const worldview = context.worldview;
      const characterRequests = context.characterRequests || [];

      console.log(`👥 准备创建 ${characterRequests.length} 个角色...`);

      const characters: Character[] = [];

      for (const request of characterRequests) {
        const character = await this.createCharacter(request, worldview);
        characters.push(character);

        // 添加到人物关系图
        this.characterGraph.addCharacter(character);
        console.log(`  ✓ 角色创建完成: ${character.name}`);
      }

      return {
        success: true,
        data: {
          characters,
          graph: this.characterGraph
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  private async createCharacter(request: string, worldview: any): Promise<Character> {
    const systemPrompt = await this.getSystemPrompt();
    const userPrompt = `基于以下世界观，创建角色：
世界观：${JSON.stringify(worldview, null, 2)}
角色需求：${request}

请以JSON格式返回角色信息，包含以下字段：
{
  "name": "角色姓名",
  "age": 年龄,
  "gender": "性别",
  "personality": ["性格1", "性格2"],
  "background": "角色背景",
  "abilities": ["能力1", "能力2"],
  "appearance": "外貌描述",
  "role": "main/supporting/minor",
  "relationships": {
    "其他角色名": "关系类型"
  }
}`;

    const response = await this.llmClient.chat({
      systemPrompt,
      userPrompt,
      temperature: this.config.temperature ?? 0.7,
      maxTokens: this.config.maxTokens ?? 2000
    });

    return this.parseCharacter(response, request);
  }

  private parseCharacter(text: string, request: string): Character {
    try {
      // 尝试提取JSON
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        
        // 验证并转换
        const result = CharacterSchema.parse({
          name: parsed.name || '未知角色',
          age: parsed.age,
          gender: parsed.gender,
          personality: Array.isArray(parsed.personality) ? parsed.personality : [],
          background: parsed.background || request,
          abilities: Array.isArray(parsed.abilities) ? parsed.abilities : [],
          appearance: parsed.appearance,
          role: parsed.role || 'supporting',
          relationships: typeof parsed.relationships === 'object' ? parsed.relationships : {}
        });

        return result;
      }
    } catch (error) {
      console.warn('JSON解析失败，使用文本解析');
    }

    // 文本解析fallback
    return {
      name: this.extractValue(text, '姓名') || '未知角色',
      age: this.extractNumber(text, '年龄') || undefined,
      gender: this.extractValue(text, '性别') as any,
      personality: this.extractArray(text, '性格'),
      background: text,
      abilities: this.extractArray(text, '能力'),
      appearance: this.extractValue(text, '外貌'),
      role: 'supporting',
      relationships: {}
    };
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

  validateOutput(output: string): boolean {
    return output.length > 50;
  }

  formatOutput(output: string): string {
    return `# 角色设定\n\n${output}\n`;
  }
}
