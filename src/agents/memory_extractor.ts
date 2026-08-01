// src/agents/memory_extractor.ts
import { BaseAgent, AgentContext, AgentResult } from './base';
import { StoryMemoryManager, ChapterSummary, CharacterState } from '../memory/story_memory';
import { TieredMemoryManager, ChapterMemory } from '../memory/tiered_memory';
import { Character } from '../models/novel';
import { BaseLLMClient } from '../llm/client';

export interface ExtractedMemory {
  chapterSummary: ChapterSummary;
  characterUpdates: Array<{
    character: Character;
    state: CharacterState;
  }>;
  worldStateUpdate: {
    time?: string;
    location?: string;
    atmosphere?: string;
  };
}

/**
 * 记忆提取 Agent - 从生成的章节中提取关键信息
 */
export class MemoryExtractorAgent extends BaseAgent {
  private memoryManager: StoryMemoryManager | TieredMemoryManager;

  constructor(memoryManager: StoryMemoryManager | TieredMemoryManager, llmClient: BaseLLMClient) {
    super(llmClient, { temperature: 0.3, maxTokens: 4000 });
    this.memoryManager = memoryManager;
  }

  async execute(context: AgentContext): Promise<AgentResult> {
    try {
      const chapter = context.chapter;
      const content = context.chapterContent || '';
      const existingCharacters = context.characters || [];

      console.log(`🧠 正在提取第${chapter.chapterNumber}章的记忆...`);

      const extracted = await this.extractMemory(chapter.chapterNumber, content, existingCharacters);

      // 更新记忆
      await this.updateMemory(extracted, existingCharacters);

      return {
        success: true,
        data: extracted
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '未知错误'
      };
    }
  }

  private async extractMemory(
    chapterNumber: number,
    content: string,
    existingCharacters: Character[]
  ): Promise<ExtractedMemory> {
    // 清理内容：移除 Markdown 标记和元数据
    let cleanContent = content;

    // 移除章节标题
    cleanContent = cleanContent.replace(/^# .+?\n\n/, '');

    // 移除 [正文开始] 和 [正文结束]
    cleanContent = cleanContent.replace(/\[正文开始\]\n?/g, '');
    cleanContent = cleanContent.replace(/\n?\[正文结束\]/g, '');

    // 移除结尾的字数统计
    cleanContent = cleanContent.replace(/---\n\*本章字数: .+\*/g, '');

    // 移除分隔线
    cleanContent = cleanContent.replace(/---\n/g, '');

    // 获取已有角色信息，用于关系提取的上下文
    const existingCharacterNames = existingCharacters.map(c => c.name);
    const existingRelationships = this.memoryManager.getAllCharacters().reduce((acc, char) => {
      acc[char.info.name] = char.state.relationships || {};
      return acc;
    }, {} as Record<string, Record<string, string>>);

    const prompt = `你是专业的小说分析师，请分析以下章节内容，提取关键信息并以JSON格式返回。

章节内容：

${cleanContent}

【已存在的角色列表】：
${existingCharacterNames.length > 0 ? existingCharacterNames.join('、') : '（无）'}

【已有的人物关系】：
${this.formatExistingRelationships(existingRelationships)}

请提取以下信息，返回JSON格式：

{
  "chapterSummary": {
    "chapterNumber": ${chapterNumber},
    "title": "章节标题（从内容中提取）",
    "summary": "200-300字的章节摘要",
    "keyEvents": ["关键事件1", "关键事件2"],
    "newCharacters": ["新出现的角色名字"],
    "foreshadowings": ["埋下的伏笔或线索"],
    "cliffhangers": ["结尾的悬念钩子"]
  },
  "characterUpdates": [
    {
      "character": {
        "name": "角色名字（必须与已存在角色列表完全匹配，或者新角色）",
        "age": 年龄,
        "gender": "性别",
        "personality": ["性格特点"],
        "background": "背景故事（如果有新信息）",
        "abilities": ["能力列表"],
        "appearance": "外貌描述（如果有新信息）",
        "role": "main/supporting/minor",
        "relationships": {}
      },
      "state": {
        "name": "角色名字",
        "location": "当前位置",
        "emotions": ["当前情绪"],
        "health": "健康状态",
        "abilities": ["当前掌握的能力"],
        "knowledge": ["知道的新信息"],
        "relationships": {
          "其他角色名": "详细的关系描述，明确说明是父/母、兄/妹、师/徒、敌/友等"
        },
        "lastAppearance": ${chapterNumber}
      }
    }
  ],
  "worldStateUpdate": {
    "time": "当前时间（如果有变化）",
    "location": "主要地点（如果有变化）",
    "atmosphere": "整体氛围（如果有变化）"
  }
}

【严格注意事项】：
1. 只提取本章中出现或状态有变化的角色
2. 角色的名字必须与已存在角色列表完全匹配，不要创建重复角色
3. **重点提取人物关系**：仔细阅读文本，识别角色之间的所有关系，包括：
   - 血缘关系（父、母、子、女、兄、妹、祖父母等）
   - 社会关系（师、徒、友、敌、仇、主仆等）
   - 情感关系（爱慕、暗恋、厌恶、敬畏等）
   - 组织关系（同门、同僚、上下级等）
4. 对于已存在的角色，只更新变化的信息，保留已有的关系
5. **关系描述要具体明确**，不能模糊表述
6. 伏笔和悬念要准确识别
7. **只返回纯JSON，不要有任何其他文字、注释或说明**
8. **确保JSON格式正确，可以被解析**`;

    console.log(`[MemoryExtractor] 开始提取，内容长度: ${cleanContent.length} 字符`);
    console.log(`[MemoryExtractor] 已有角色数: ${existingCharacterNames.length}`);
    console.log(`[MemoryExtractor] 清理后的内容前500字:\n${cleanContent.substring(0, 500)}...`);

    const response = await this.llmClient.chat({
      systemPrompt: '你是专业的小说分析师，擅长从文本中提取关键信息，特别擅长识别人物关系。只返回纯JSON格式的结果，不要有任何其他文字、注释或说明。',
      userPrompt: prompt,
      temperature: 0.3,
      maxTokens: 4000
    });

    console.log(`[MemoryExtractor] LLM 响应长度: ${response.length} 字符`);
    console.log(`[MemoryExtractor] LLM 响应内容:\n${response.substring(0, 1000)}...`);

    return this.parseExtractedMemory(response, chapterNumber);
  }

  /**
   * 格式化已有关系，用于提示词
   */
  private formatExistingRelationships(relationships: Record<string, Record<string, string>>): string {
    let result = '';
    for (const [charName, rels] of Object.entries(relationships)) {
      if (Object.keys(rels).length > 0) {
        result += `\n${charName}:\n`;
        for (const [other, relation] of Object.entries(rels)) {
          result += `  - ${other}: ${relation}\n`;
        }
      }
    }
    return result || '（无）';
  }

  private parseExtractedMemory(text: string, chapterNumber: number): ExtractedMemory {
    console.log(`[MemoryExtractor] 开始解析提取的记忆，文本长度: ${text.length}`);

    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        console.log(`[MemoryExtractor] 找到JSON匹配，长度: ${jsonMatch[0].length}`);
        const parsed = JSON.parse(jsonMatch[0]);
        console.log(`[MemoryExtractor] 解析成功:`, JSON.stringify(parsed, null, 2).substring(0, 500));

        const result = {
          chapterSummary: parsed.chapterSummary || {
            chapterNumber,
            title: '',
            summary: '',
            keyEvents: [],
            newCharacters: [],
            foreshadowings: [],
            cliffhangers: []
          },
          characterUpdates: parsed.characterUpdates || [],
          worldStateUpdate: parsed.worldStateUpdate || {}
        };

        console.log(`[MemoryExtractor] 最终结果 - 摘要标题: "${result.chapterSummary.title}", 关键事件数: ${result.chapterSummary.keyEvents.length}`);
        return result;
      } else {
        console.warn(`[MemoryExtractor] 未找到JSON匹配`);
      }
    } catch (error) {
      console.warn('[MemoryExtractor] 记忆提取JSON解析失败:', error);
    }

    // Fallback
    console.log(`[MemoryExtractor] 使用默认空值`);
    return {
      chapterSummary: {
        chapterNumber,
        title: '',
        summary: '',
        keyEvents: [],
        newCharacters: [],
        foreshadowings: [],
        cliffhangers: []
      },
      characterUpdates: [],
      worldStateUpdate: {}
    };
  }

  private async updateMemory(
    extracted: ExtractedMemory,
    _existingCharacters: Character[]  // 添加下划线前缀表示未使用的参数
  ): Promise<void> {
    console.log(`[MemoryExtractor] 开始更新记忆...`);
    console.log(`[MemoryExtractor] 章节摘要: ${JSON.stringify(extracted.chapterSummary, null, 2)}`);
    console.log(`[MemoryExtractor] 角色更新数: ${extracted.characterUpdates.length}`);
    console.log(`[MemoryExtractor] 世界状态更新: ${JSON.stringify(extracted.worldStateUpdate)}`);

    // 检查是 StoryMemoryManager 还是 TieredMemoryManager
    if (this.memoryManager instanceof (await import('../memory/tiered_memory')).TieredMemoryManager) {
      // 使用 TieredMemoryManager
      const tieredMem = this.memoryManager as any;
      const chapterMemory: ChapterMemory = {
        chapterNumber: extracted.chapterSummary.chapterNumber,
        title: extracted.chapterSummary.title,
        summary: extracted.chapterSummary.summary,
        keyEvents: extracted.chapterSummary.keyEvents,
        newCharacters: extracted.chapterSummary.newCharacters,
        foreshadowings: extracted.chapterSummary.foreshadowings,
        cliffhangers: extracted.chapterSummary.cliffhangers,
        charactersInvolved: extracted.characterUpdates.map(u => u.character.name),
        timestamp: Date.now()
      };
      await tieredMem.addChapterMemory(chapterMemory);
      console.log(`[MemoryExtractor] 章节记忆已添加到 TieredMemoryManager`);
    } else {
      // 使用 StoryMemoryManager
      this.memoryManager.addChapterSummary(extracted.chapterSummary);
      console.log(`[MemoryExtractor] 章节摘要已添加到 StoryMemoryManager`);
    }

    // 更新角色信息
    for (const update of extracted.characterUpdates) {
      // 直接更新角色，不再检查是否已存在
      // upsertCharacter 会自动合并信息
      this.memoryManager.upsertCharacter(update.character, update.state);
      console.log(`[MemoryExtractor] 角色 ${update.character.name} 已更新`);
    }

    // 更新世界状态
    if (Object.keys(extracted.worldStateUpdate).length > 0) {
      this.memoryManager.updateWorldState(extracted.worldStateUpdate);
      console.log(`[MemoryExtractor] 世界状态已更新`);
    }

    // 保存记忆
    await this.memoryManager.save();
    console.log(`✓ 记忆已保存: 章节${extracted.chapterSummary.chapterNumber}, 更新${extracted.characterUpdates.length}个角色`);

    // 验证保存
    const savedChapters = this.memoryManager.getAllSummaries();
    console.log(`[MemoryExtractor] 验证保存 - 当前共有 ${Object.keys(savedChapters).length} 个章节摘要`);
  }

  validateOutput(output: string): boolean {
    return output.length > 100;
  }

  formatOutput(output: string): string {
    return output;
  }
}
