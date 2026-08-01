/**
 * 角色状态追踪系统
 * 记录角色在小说进程中的状态变化
 */

import * as fs from 'fs';
import * as path from 'path';

export interface CharacterEmotionalState {
  mood: string; // 心情：愉快、悲伤、愤怒等
  energy: number; // 精力：1-10
  stress: number; // 压力：1-10
  confidence: number; // 自信：1-10
  relationships: Record<string, number>; // 与他人的关系：-10到10
}

export interface CharacterPhysicalState {
  health: number; // 健康：1-10
  injuries: string[]; // 伤势
  location: string; // 当前位置
  possessions: string[]; // 持有物品
}

export interface CharacterKnowledgeState {
  knownFacts: string[]; // 已知事实
  secretsKnown: string[]; // 知道的秘密
  skills: string[]; // 掌握的技能
  goals: string[]; // 当前目标
}

export interface ChapterCharacterState {
  chapter: number;
  characters: Record<string, {
    emotional: CharacterEmotionalState;
    physical: CharacterPhysicalState;
    knowledge: CharacterKnowledgeState;
    summary: string; // 状态变化摘要
  }>;
}

export interface CharacterStateHistory {
  novelName: string;
  states: ChapterCharacterState[];
  lastUpdated: string;
}

/**
 * 角色状态追踪器
 */
export class CharacterStateTracker {
  private stateHistory: CharacterStateHistory;
  private stateFilePath: string;

  constructor(dataDir: string, novelName: string) {
    this.stateFilePath = path.join(dataDir, 'character_state.json');
    
    // 初始化状态历史
    this.stateHistory = {
      novelName,
      states: [],
      lastUpdated: new Date().toISOString()
    };
  }

  /**
   * 初始化：加载已有状态
   */
  async initialize(): Promise<void> {
    console.log('[CharacterState] 初始化角色状态追踪');
    
    try {
      if (fs.existsSync(this.stateFilePath)) {
        const data = await fs.promises.readFile(this.stateFilePath, 'utf-8');
        this.stateHistory = JSON.parse(data);
        console.log(`[CharacterState] 已加载 ${this.stateHistory.states.length} 个章节的状态`);
      }
    } catch (error) {
      console.warn('[CharacterState] 加载状态失败:', error);
      this.stateHistory = {
        novelName: path.basename(path.dirname(this.stateFilePath)),
        states: [],
        lastUpdated: new Date().toISOString()
      };
    }
  }

  /**
   * 获取章节状态
   */
  getState(chapter: number): ChapterCharacterState | null {
    return this.stateHistory.states.find(s => s.chapter === chapter) || null;
  }

  /**
   * 获取最新状态
   */
  getLatestState(): ChapterCharacterState | null {
    if (this.stateHistory.states.length === 0) {
      return null;
    }
    return this.stateHistory.states[this.stateHistory.states.length - 1];
  }

  /**
   * 更新章节状态
   */
  async updateState(
    chapter: number,
    characterStates: Record<string, any>
  ): Promise<void> {
    console.log(`[CharacterState] 更新第 ${chapter} 章角色状态`);
    
    const chapterState: ChapterCharacterState = {
      chapter,
      characters: characterStates
    };
    
    // 查找是否已有该章的状态
    const existingIndex = this.stateHistory.states.findIndex(s => s.chapter === chapter);
    
    if (existingIndex >= 0) {
      // 更新已有状态
      this.stateHistory.states[existingIndex] = chapterState;
    } else {
      // 添加新状态
      this.stateHistory.states.push(chapterState);
      
      // 按章节排序
      this.stateHistory.states.sort((a, b) => a.chapter - b.chapter);
    }
    
    this.stateHistory.lastUpdated = new Date().toISOString();
    
    // 持久化
    await this.saveState();
    
    console.log(`[CharacterState] 第 ${chapter} 章状态已更新`);
  }

  /**
   * 保存状态到文件
   */
  private async saveState(): Promise<void> {
    try {
      await fs.promises.writeFile(
        this.stateFilePath,
        JSON.stringify(this.stateHistory, null, 2),
        'utf-8'
      );
      console.log('[CharacterState] 状态已保存');
    } catch (error) {
      console.error('[CharacterState] 保存状态失败:', error);
    }
  }

  /**
   * 获取角色在指定章节的状态
   */
  getCharacterState(chapter: number, characterName: string): any | null {
    const chapterState = this.getState(chapter);
    
    if (!chapterState) {
      return null;
    }
    
    return chapterState.characters[characterName] || null;
  }

  /**
   * 获取角色状态变化轨迹
   */
  getCharacterTrajectory(characterName: string): Array<{
    chapter: number;
    state: any;
  }> {
    const trajectory: Array<{ chapter: number; state: any }> = [];
    
    for (const chapterState of this.stateHistory.states) {
      if (characterName in chapterState.characters) {
        trajectory.push({
          chapter: chapterState.chapter,
          state: chapterState.characters[characterName]
        });
      }
    }
    
    return trajectory;
  }

  /**
   * 生成状态报告（Markdown格式）
   */
  generateStateReport(characterName?: string): string {
    let report = '# 角色状态追踪报告\n\n';
    report += `最后更新: ${new Date(this.stateHistory.lastUpdated).toLocaleString('zh-CN')}\n\n`;
    
    const characters = characterName 
      ? [characterName]
      : this.getAllCharacters();
    
    for (const charName of characters) {
      report += `## ${charName}\n\n`;
      
      const trajectory = this.getCharacterTrajectory(charName);
      
      if (trajectory.length === 0) {
        report += '*暂无状态记录*\n\n';
        continue;
      }
      
      report += '### 状态变化轨迹\n\n';
      report += '| 章节 | 心情 | 精力 | 压力 | 自信 | 位置 | 摘要 |\n';
      report += '|------|------|------|------|------|------|------|\n';
      
      for (const { chapter, state } of trajectory) {
        const emotional = state.emotional || {};
        const physical = state.physical || {};
        
        report += `| 第${chapter}章 | ${emotional.mood || '-'} | ${emotional.energy || '-'} | ${emotional.stress || '-'} | ${emotional.confidence || '-'} | ${physical.location || '-'} | ${state.summary || '-'} |\n`;
      }
      
      report += '\n';
    }
    
    return report;
  }

  /**
   * 获取所有角色
   */
  getAllCharacters(): string[] {
    const characterSet = new Set<string>();
    
    for (const chapterState of this.stateHistory.states) {
      Object.keys(chapterState.characters).forEach(name => {
        characterSet.add(name);
      });
    }
    
    return Array.from(characterSet).sort();
  }

  /**
   * 清空状态
   */
  async clear(): Promise<void> {
    this.stateHistory.states = [];
    this.stateHistory.lastUpdated = new Date().toISOString();
    await this.saveState();
    console.log('[CharacterState] 已清空所有状态');
  }

  /**
   * 销毁追踪器
   */
  async destroy(): Promise<void> {
    await this.saveState();
    console.log('[CharacterState] 已保存并关闭');
  }
}
