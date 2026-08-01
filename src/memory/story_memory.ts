// src/memory/story_memory.ts
import fs from 'fs/promises';
import path from 'path';
import { Character } from '../models/novel';

/**
 * 角色状态
 */
export interface CharacterState {
  name: string;
  location: string;           // 当前位置
  emotions: string[];          // 当前情绪
  health: string;             // 健康状态
  abilities: string[];        // 当前掌握的能力
  knowledge: string[];        // 知道的信息
  relationships: Record<string, string>; // 与其他角色的关系
  lastAppearance: number;     // 最后出现的章节号
}

/**
 * 角色档案（完整信息）
 */
export interface CharacterProfile {
  info: Character;
  state: CharacterState;
  aliases: string[];          // 别名（避免同一个人被识别为不同角色）
}

/**
 * 章节摘要
 */
export interface ChapterSummary {
  chapterNumber: number;
  title: string;
  summary: string;
  keyEvents: string[];        // 关键事件
  newCharacters: string[];    // 新出现的角色
  foreshadowings: string[];   // 伏笔
  cliffhangers: string[];     // 悬念钩子
}

/**
 * 里程碑记录
 */
export interface MilestoneRecord {
  arcId: string;
  arcTitle: string;
  chapterNumber: number;
  chapter: number;
  event: string;
  completedAt: string;
}

/**
 * 故事记忆
 */
export interface StoryMemory {
  characters: Record<string, CharacterProfile>;
  chapters: Record<number, ChapterSummary>;
  worldState: {
    time: string;             // 当前时间
    location: string;        // 主要地点
    atmosphere: string;      // 整体氛围
  };
  unresolved: {
    foreshadowings: string[]; // 未回应的伏笔
    conflicts: string[];      // 未解决的冲突
    mysteries: string[];      // 未解的谜团
  };
  milestones?: MilestoneRecord[]; // 已完成的里程碑
}

/**
 * 故事记忆管理器
 */
export class StoryMemoryManager {
  private memory: StoryMemory;
  private memoryPath: string;

  constructor(outputDir: string = './output/novels') {
    this.memoryPath = path.join(outputDir, '.memory.json');
    this.memory = {
      characters: {},
      chapters: {},
      worldState: {
        time: '未知',
        location: '未知',
        atmosphere: '未知'
      },
      unresolved: {
        foreshadowings: [],
        conflicts: [],
        mysteries: []
      },
      milestones: []
    };
  }

  /**
   * 加载记忆
   */
  async load(): Promise<void> {
    try {
      const content = await fs.readFile(this.memoryPath, 'utf-8');
      this.memory = JSON.parse(content);
      console.log('✓ 故事记忆已加载');
    } catch (error) {
      console.log('ℹ️  故事记忆文件不存在，将创建新记忆');
      await this.save();
    }
  }

  /**
   * 保存记忆
   */
  async save(): Promise<void> {
    const dir = path.dirname(this.memoryPath);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(this.memoryPath, JSON.stringify(this.memory, null, 2), 'utf-8');
    console.log(`[StoryMemory] 记忆已保存到: ${this.memoryPath}`);
  }

  /**
   * 添加或更新角色
   */
  upsertCharacter(character: Character, state?: Partial<CharacterState>): void {
    const name = character.name;

    if (!this.memory.characters[name]) {
      // 新角色
      this.memory.characters[name] = {
        info: character,
        state: {
          name,
          location: '未知',
          emotions: [],
          health: '正常',
          abilities: character.abilities || [],
          knowledge: [],
          relationships: character.relationships || {},
          lastAppearance: 0
        },
        aliases: []
      };
      console.log(`  + 新角色: ${name}`);
    }

    // 更新角色信息
    if (state) {
      this.memory.characters[name].state = {
        ...this.memory.characters[name].state,
        ...state,
        lastAppearance: Math.max(
          this.memory.characters[name].state.lastAppearance,
          state.lastAppearance || 0
        )
      };
    }
  }

  /**
   * 获取角色档案
   */
  getCharacter(name: string): CharacterProfile | undefined {
    return this.memory.characters[name];
  }

  /**
   * 获取所有角色
   */
  getAllCharacters(): CharacterProfile[] {
    return Object.values(this.memory.characters);
  }

  /**
   * 添加章节摘要
   */
  addChapterSummary(summary: ChapterSummary): void {
    console.log(`[StoryMemory] 添加章节摘要:`, JSON.stringify(summary, null, 2));
    this.memory.chapters[summary.chapterNumber] = summary;

    // 更新未解决的伏笔
    if (summary.foreshadowings.length > 0) {
      this.memory.unresolved.foreshadowings.push(...summary.foreshadowings);
      console.log(`[StoryMemory] 添加了 ${summary.foreshadowings.length} 个未解决伏笔`);
    }

    console.log(`[StoryMemory] 当前共有 ${Object.keys(this.memory.chapters).length} 个章节摘要`);
  }

  /**
   * 获取前 N 章摘要
   */
  getRecentSummaries(count: number = 3): ChapterSummary[] {
    const chapters = Object.values(this.memory.chapters)
      .sort((a, b) => b.chapterNumber - a.chapterNumber)
      .slice(0, count);

    return chapters.reverse(); // 按章节顺序返回
  }

  /**
   * 获取所有章节摘要
   */
  getAllSummaries(): ChapterSummary[] {
    return Object.values(this.memory.chapters)
      .sort((a, b) => a.chapterNumber - b.chapterNumber);
  }

  /**
   * 获取未解决的伏笔
   */
  getUnresolvedForeshadowings(): string[] {
    return this.memory.unresolved.foreshadowings;
  }

  /**
   * 标记伏笔已回应
   */
  resolveForeshadowing(foreshadowing: string): void {
    this.memory.unresolved.foreshadowings = 
      this.memory.unresolved.foreshadowings.filter(f => f !== foreshadowing);
  }

  /**
   * 更新世界状态
   */
  updateWorldState(state: Partial<StoryMemory['worldState']>): void {
    this.memory.worldState = {
      ...this.memory.worldState,
      ...state
    };
  }

  /**
   * 获取角色上下文（用于创作）
   */
  getCharacterContext(): string {
    const characters = this.getAllCharacters();
    
    if (characters.length === 0) {
      return '（无角色信息）';
    }

    let context = '## 角色档案\n\n';
    
    for (const char of characters) {
      context += `### ${char.info.name}\n`;
      context += `- **身份**: ${char.info.role === 'main' ? '主角' : '配角'}\n`;
      context += `- **年龄**: ${char.info.age || '未知'}\n`;
      context += `- **性格**: ${char.info.personality.join('、')}\n`;
      
      if (char.info.appearance) {
        context += `- **外貌**: ${char.info.appearance}\n`;
      }
      
      if (char.info.background) {
        context += `- **背景**: ${char.info.background}\n`;
      }
      
      if (char.info.abilities.length > 0) {
        context += `- **能力**: ${char.info.abilities.join('、')}\n`;
      }
      
      // 状态信息
      if (char.state.location !== '未知') {
        context += `- **当前位置**: ${char.state.location}\n`;
      }
      
      if (char.state.emotions.length > 0) {
        context += `- **当前情绪**: ${char.state.emotions.join('、')}\n`;
      }
      
      if (char.state.health !== '正常') {
        context += `- **健康状态**: ${char.state.health}\n`;
      }
      
      if (char.state.relationships && Object.keys(char.state.relationships).length > 0) {
        context += `- **人际关系**:\n`;
        for (const [other, relation] of Object.entries(char.state.relationships)) {
          context += `  - ${other}: ${relation}\n`;
        }
      }
      
      context += '\n';
    }

    return context;
  }

  /**
   * 获取前文上下文（用于创作）
   */
  getStoryContext(chapterNumber: number): string {
    const recentSummaries = this.getRecentSummaries(3);
    const unresolved = this.getUnresolvedForeshadowings();

    let context = '';

    // 前几章摘要
    if (recentSummaries.length > 0) {
      context += '## 前几章摘要\n\n';
      
      for (const summary of recentSummaries) {
        context += `### 第${summary.chapterNumber}章: ${summary.title}\n`;
        context += `${summary.summary}\n`;
        
        if (summary.keyEvents.length > 0) {
          context += `**关键事件**: ${summary.keyEvents.join('、')}\n`;
        }
        
        if (summary.cliffhangers.length > 0) {
          context += `**悬念**: ${summary.cliffhangers.join('、')}\n`;
        }
        
        context += '\n';
      }
    }

    // 未解决的伏笔
    if (unresolved.length > 0) {
      context += '## 未解决的伏笔\n\n';
      context += '以下伏笔尚未在后续章节中回应：\n';
      for (const foreshadowing of unresolved) {
        context += `- ${foreshadowing}\n`;
      }
      context += '\n';
    }

    return context || '（这是开篇章节）';
  }

  /**
   * 清空记忆
   */
  async clear(): Promise<void> {
    this.memory = {
      characters: {},
      chapters: {},
      worldState: {
        time: '未知',
        location: '未知',
        atmosphere: '未知'
      },
      unresolved: {
        foreshadowings: [],
        conflicts: [],
        mysteries: []
      },
      milestones: []
    };
    await this.save();
  }

  /**
   * 添加里程碑记录
   */
  async addMilestone(milestoneData: {
    arcId: string;
    arcTitle: string;
    chapterNumber: number;
    chapter: number;
    event: string;
  }): Promise<void> {
    if (!this.memory.milestones) {
      this.memory.milestones = [];
    }

    const milestoneRecord: MilestoneRecord = {
      ...milestoneData,
      completedAt: new Date().toISOString()
    };

    this.memory.milestones.push(milestoneRecord);
    
    console.log(`🎯 里程碑已记录: [${milestoneData.arcTitle}] ${milestoneData.event} (第${milestoneData.chapterNumber}章)`);
    
    await this.save();
  }

  /**
   * 获取所有里程碑记录
   */
  getMilestones(): MilestoneRecord[] {
    return this.memory.milestones || [];
  }

  /**
   * 获取特定分卷的里程碑
   */
  getArcMilestones(arcId: string): MilestoneRecord[] {
    return (this.memory.milestones || []).filter(m => m.arcId === arcId);
  }
}
