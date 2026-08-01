// src/agents/scene.ts
import { BaseAgent, AgentContext, AgentResult } from './base';
import { Scene, SceneSchema } from '../models/novel';

export class SceneBuilderAgent extends BaseAgent {
  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      const chapter = context.chapter;
      const worldview = context.worldview;
      const characters = context.characters || [];

      console.log(`🎬 为章节 ${chapter.chapterNumber} 构建场景...`);

      const scenes: Scene[] = [];

      for (const sceneRequest of chapter.scenes) {
        const scene = await this.buildScene(sceneRequest, chapter, worldview, characters);
        scenes.push(scene);
        console.log(`  ✓ 场景构建完成: ${scene.location}`);
      }

      return {
        success: true,
        data: { scenes }
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  private async buildScene(
    request: string,
    chapter: any,
    worldview: any,
    characters: any[]
  ): Promise<Scene> {
    const systemPrompt = await this.getSystemPrompt();
    const characterNames = characters.map(c => c.name).join('、');

    const userPrompt = `请为以下场景构建详细描述：

章节内容：${chapter.outline}
场景要求：${request}
世界观：${JSON.stringify(worldview, null, 2)}
相关角色：${characterNames}

请以JSON格式返回场景描述，包含以下字段：
{
  "location": "场景地点",
  "time": "时间设定",
  "atmosphere": "氛围描述",
  "description": "详细场景描述（300字以上）",
  "keyEvents": ["关键事件1", "关键事件2"]
}`;

    const response = await this.llmClient.chat({
      systemPrompt,
      userPrompt,
      temperature: this.config.temperature ?? 0.8,
      maxTokens: this.config.maxTokens ?? 2000
    });

    return this.parseScene(response, request, chapter.chapterNumber);
  }

  private parseScene(text: string, request: string, chapterNumber: number): Scene {
    try {
      // 尝试提取JSON
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);

        const result = SceneSchema.parse({
          sceneId: `scene_${chapterNumber}_${Date.now()}`,
          chapterNumber,
          location: parsed.location || '未知',
          time: parsed.time || '未知',
          atmosphere: parsed.atmosphere || '未知',
          description: parsed.description || text,
          keyEvents: Array.isArray(parsed.keyEvents) ? parsed.keyEvents : []
        });

        return result;
      }
    } catch (error) {
      console.warn(`场景JSON解析失败，使用文本解析`);
    }

    // 文本解析fallback
    return {
      sceneId: `scene_${chapterNumber}_${Date.now()}`,
      chapterNumber,
      location: this.extractValue(text, '地点') || request.substring(0, 20),
      time: this.extractValue(text, '时间') || '未知',
      atmosphere: this.extractValue(text, '氛围') || '未知',
      description: text,
      keyEvents: this.extractArray(text, '事件')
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
    return output;
  }
}
