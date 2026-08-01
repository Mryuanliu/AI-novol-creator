// src/agents/relationship_validator.ts
import { BaseAgent, AgentContext, AgentResult } from './base';
import { BaseLLMClient } from '../llm/client';
import { StoryMemoryManager, CharacterProfile } from '../memory/story_memory';
import { TieredMemoryManager, CharacterProfile as TieredCharacterProfile } from '../memory/tiered_memory';
import { Chapter } from '../models/novel';

export interface RelationshipValidationResult {
  passed: boolean;
  violations: Array<{
    type: 'contradiction' | 'inconsistency' | 'ambiguity';
    character1: string;
    character2: string;
    expectedRelation: string;
    foundContent: string;
    description: string;
    severity: 'critical' | 'major' | 'minor';
  }>;
  summary: {
    total: number;
    critical: number;
    major: number;
    minor: number;
  };
}

/**
 * 人物关系验证 Agent
 * 检查新章节是否违反了既有的人物关系设定
 */
export class RelationshipValidatorAgent extends BaseAgent {
  private memoryManager: StoryMemoryManager | TieredMemoryManager;

  constructor(memoryManager: StoryMemoryManager | TieredMemoryManager, llmClient: BaseLLMClient) {
    super(llmClient, { temperature: 0.2, maxTokens: 2000 });
    this.memoryManager = memoryManager;
  }

  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      const chapter = context.chapter;
      const chapterContent = context.chapterContent || '';

      console.log(`🔍 验证第${chapter.chapterNumber}章的人物关系一致性...`);

      const result = await this.validateRelationships(chapter, chapterContent);

      return {
        success: true,
        data: result
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  /**
   * 验证人物关系一致性
   */
  private async validateRelationships(
    chapter: Chapter,
    content: string
  ): Promise<RelationshipValidationResult> {
    // 清理内容
    let cleanContent = content;
    cleanContent = cleanContent.replace(/^# .+?\n\n/, '');
    cleanContent = cleanContent.replace(/\[正文开始\]\n?/g, '');
    cleanContent = cleanContent.replace(/\n?\[正文结束\]/g, '');
    cleanContent = cleanContent.replace(/---\n\*本章字数: .+\*/g, '');
    cleanContent = cleanContent.replace(/---\n/g, '');

    // 获取所有角色及其关系
    const allCharacters = this.memoryManager.getAllCharacters();
    const relationshipsToCheck = this.extractRelationshipsToCheck(allCharacters);

    if (relationshipsToCheck.length === 0) {
      console.log('[RelationshipValidator] 无需检查，暂无人物关系设定');
      return this.emptyResult();
    }

    // 构建 prompt
    const prompt = this.buildValidationPrompt(cleanContent, relationshipsToCheck, allCharacters);

    const response = await this.llmClient.chat({
      systemPrompt: '你是专业的人物关系分析专家，擅长从文本中识别人物关系并检测与既有设定的冲突。',
      userPrompt: prompt,
      temperature: 0.2,
      maxTokens: 2000
    });

    return this.parseValidationResult(response, relationshipsToCheck);
  }

  /**
   * 提取需要检查的关系
   */
  private extractRelationshipsToCheck(characters: CharacterProfile[]): Array<{
    char1: string;
    char2: string;
    relation: string;
  }> {
    const relationships: Array<{ char1: string; char2: string; relation: string }> = [];

    for (const char of characters) {
      const charName = char.info.name;
      const rels = char.state.relationships || {};

      for (const [other, relation] of Object.entries(rels)) {
        // 避免重复添加
        const exists = relationships.some(
          r => (r.char1 === charName && r.char2 === other) ||
               (r.char1 === other && r.char2 === charName)
        );

        if (!exists) {
          relationships.push({
            char1: charName,
            char2: other,
            relation
          });
        }
      }
    }

    return relationships;
  }

  /**
   * 构建验证 prompt
   */
  private buildValidationPrompt(
    content: string,
    relationships: Array<{ char1: string; char2: string; relation: string }>,
    characters: CharacterProfile[]
  ): string {
    let relInfo = '【既有的人物关系设定】\n\n';
    for (const rel of relationships) {
      relInfo += `${rel.char1} 和 ${rel.char2}: ${rel.relation}\n`;
    }

    relInfo += '\n【角色简要信息】\n\n';
    for (const char of characters) {
      relInfo += `${char.info.name}: ${char.info.personality.join('、')}\n`;
    }

    relInfo += `\n【新章节内容】\n\n${content}`;

    relInfo += `

请分析新章节内容，检查是否存在与既有人物关系设定冲突的情况。

返回JSON格式：
{
  "violations": [
    {
      "type": "contradiction" | "inconsistency" | "ambiguity",
      "character1": "角色1",
      "character2": "角色2",
      "expectedRelation": "预期关系",
      "foundContent": "找到的相关内容（引用原文）",
      "description": "详细说明问题所在",
      "severity": "critical" | "major" | "minor"
    }
  ]
}

【注意事项】：
1. contradiction: 直接矛盾（如把父子写成陌生人）
2. inconsistency: 不一致（如关系描述与设定有偏差）
3. ambiguity: 模糊不清（关系表述不清，可能导致误解）
2. severity 说明：
   - critical: 严重违反，必须修正
   - major: 重要问题，建议修正
   - minor: 轻微问题，可以接受
3. 如果没有发现问题，violations 数组为空
4. **只返回纯JSON，不要有任何其他文字**`;

    return relInfo;
  }

  /**
   * 解析验证结果
   */
  private parseValidationResult(
    response: string,
    relationships: Array<{ char1: string; char2: string; relation: string }>
  ): RelationshipValidationResult {
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const violations = parsed.violations || [];

        // 统计
        const summary = {
          total: violations.length,
          critical: violations.filter((v: any) => v.severity === 'critical').length,
          major: violations.filter((v: any) => v.severity === 'major').length,
          minor: violations.filter((v: any) => v.severity === 'minor').length
        };

        const result: RelationshipValidationResult = {
          passed: summary.critical === 0,
          violations,
          summary
        };

        console.log(`[RelationshipValidator] 检查完成: ${summary.total} 个问题（${summary.critical} 严重）`);

        return result;
      }
    } catch (error) {
      console.warn('[RelationshipValidator] 解析验证结果失败:', error);
    }

    return this.emptyResult();
  }

  /**
   * 返回空结果（无问题）
   */
  private emptyResult(): RelationshipValidationResult {
    return {
      passed: true,
      violations: [],
      summary: {
        total: 0,
        critical: 0,
        major: 0,
        minor: 0
      }
    };
  }

  validateOutput(output: string): boolean {
    return output.length > 50;
  }

  formatOutput(output: string): string {
    return output;
  }
}
