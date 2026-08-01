/**
 * 角色状态分析器
 * 使用LLM分析章节内容，提取角色状态变化
 */

import { BaseLLMClient } from '../llm/client';

export interface CharacterStateAnalysis {
  characterName: string;
  emotional: {
    mood: string;
    energy: number;
    stress: number;
    confidence: number;
    relationships: Record<string, number>;
  };
  physical: {
    health: number;
    injuries: string[];
    location: string;
    possessions: string[];
  };
  knowledge: {
    knownFacts: string[];
    secretsKnown: string[];
    skills: string[];
    goals: string[];
  };
  summary: string;
}

export interface ChapterAnalysisResult {
  chapter: number;
  characters: Record<string, CharacterStateAnalysis>;
}

export class CharacterStateAnalyzer {
  private llmClient: BaseLLMClient;

  constructor(llmClient: BaseLLMClient) {
    this.llmClient = llmClient;
  }

  /**
   * 分析章节中的角色状态变化
   */
  async analyzeChapter(
    chapter: number,
    title: string,
    content: string,
    characters: Array<{ name: string; description: string }>
  ): Promise<ChapterAnalysisResult> {
    console.log(`[CharacterAnalyzer] 分析第 ${chapter} 章角色状态`);

    // 为每个角色分析状态
    const characterStates: Record<string, CharacterStateAnalysis> = {};

    for (const character of characters) {
      try {
        const state = await this.analyzeCharacterState(
          chapter,
          title,
          content,
          character
        );
        characterStates[character.name] = state;
      } catch (error) {
        console.error(`[CharacterAnalyzer] 分析角色 ${character.name} 失败:`, error);
      }
    }

    const result = {
      chapter,
      characters: characterStates
    };

    console.log(`[CharacterAnalyzer] 分析完成，共 ${Object.keys(characterStates).length} 个角色`);
    return result;
  }

  /**
   * 分析单个角色的状态
   */
  private async analyzeCharacterState(
    chapter: number,
    title: string,
    content: string,
    character: { name: string; description: string }
  ): Promise<CharacterStateAnalysis> {
    const prompt = this.buildAnalysisPrompt(chapter, title, content, character);

    try {
      const response = await this.llmClient.chat({
        systemPrompt: '你是一个专业的小说分析助手，擅长分析角色的状态变化。',
        userPrompt: prompt,
        temperature: 0.3,
        maxTokens: 2000
      });

      const result = this.parseAnalysisResponse(character.name, response);
      return result;
    } catch (error) {
      console.error(`[CharacterAnalyzer] LLM分析失败:`, error);
      
      // 返回默认状态
      return this.getDefaultState(character.name);
    }
  }

  /**
   * 构建分析Prompt
   */
  private buildAnalysisPrompt(
    chapter: number,
    title: string,
    content: string,
    character: { name: string; description: string }
  ): string {
    // 截取内容（避免token超限）
    const maxContentLength = 3000;
    const truncatedContent = content.length > maxContentLength
      ? content.substring(0, maxContentLength) + '...'
      : content;

    return `请分析小说章节中角色的状态变化。

## 章节信息
- 章节序号：第${chapter}章
- 章节标题：${title}

## 角色信息
- 角色姓名：${character.name}
- 角色简介：${character.description}

## 章节内容
\`\`\`
${truncatedContent}
\`\`\`

## 分析要求
请仔细阅读上述章节内容，分析角色"${character.name}"在该章节中的状态变化，并以JSON格式返回结果。

JSON格式要求：
\`\`\`json
{
  "emotional": {
    "mood": "角色当前的心情（如：愉快、悲伤、愤怒、平静、焦虑等）",
    "energy": 1-10的数字，表示角色精力充沛程度（10=精力充沛，1=精疲力尽）",
    "stress": 1-10的数字，表示角色压力水平（10=压力极大，1=毫无压力）",
    "confidence": 1-10的数字，表示角色自信心（10=非常自信，1=极度缺乏自信）",
    "relationships": {
      "其他角色名": -10到10的数字（-10=极度敌对，0=中立，10=极度亲密）
    }
  },
  "physical": {
    "health": 1-10的数字，表示角色健康状况（10=非常健康，1=濒死）",
    "injuries": ["列出角色在本章中受到的伤势，如无则写空数组"],
    "location": "角色在本章结尾时的位置",
    "possessions": ["列出角色在本章中获得或持有的重要物品，如无则写空数组"]
  },
  "knowledge": {
    "knownFacts": ["列出角色在本章中了解到的重要事实"],
    "secretsKnown": ["列出角色在本章中发现的秘密"],
    "skills": ["列出角色在本章中展现或学会的技能"],
    "goals": ["列出角色在本章中确立或更新的目标"]
  },
  "summary": "用1-2句话总结角色在本章中的状态变化"
}
\`\`\`

注意事项：
1. 如果某个方面在章节中未提及，请基于角色设定合理推断
2. 所有数值必须在指定范围内
3. 数组字段如无内容请返回空数组
4. relationships只列出在本章中有互动的角色
5. 确保返回的是纯JSON格式，不要包含其他文字`;
  }

  /**
   * 解析LLM响应
   */
  private parseAnalysisResponse(
    characterName: string,
    response: string
  ): CharacterStateAnalysis {
    try {
      // 尝试提取JSON
      const jsonMatch = response.match(/```json\s*([\s\S]*?)\s*```/) ||
                       response.match(/\{[\s\S]*\}/);
      
      if (!jsonMatch) {
        throw new Error('无法提取JSON');
      }

      const jsonStr = jsonMatch[1] || jsonMatch[0];
      const parsed = JSON.parse(jsonStr);

      return {
        characterName,
        emotional: parsed.emotional || this.getDefaultEmotional(),
        physical: parsed.physical || this.getDefaultPhysical(),
        knowledge: parsed.knowledge || this.getDefaultKnowledge(),
        summary: parsed.summary || '状态无明显变化'
      };
    } catch (error) {
      console.error(`[CharacterAnalyzer] 解析响应失败:`, error);
      return this.getDefaultState(characterName);
    }
  }

  /**
   * 获取默认状态
   */
  private getDefaultState(characterName: string): CharacterStateAnalysis {
    return {
      characterName,
      emotional: this.getDefaultEmotional(),
      physical: this.getDefaultPhysical(),
      knowledge: this.getDefaultKnowledge(),
      summary: '状态无变化'
    };
  }

  /**
   * 获取默认情感状态
   */
  private getDefaultEmotional(): any {
    return {
      mood: '平静',
      energy: 5,
      stress: 3,
      confidence: 5,
      relationships: {}
    };
  }

  /**
   * 获取默认生理状态
   */
  private getDefaultPhysical(): any {
    return {
      health: 10,
      injuries: [],
      location: '未知',
      possessions: []
    };
  }

  /**
   * 获取默认知识状态
   */
  private getDefaultKnowledge(): any {
    return {
      knownFacts: [],
      secretsKnown: [],
      skills: [],
      goals: []
    };
  }
}
