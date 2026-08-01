// src/memory/tiered_memory.ts
import fs from 'fs/promises';
import path from 'path';
import { Character } from '../models/novel';
import { BaseLLMClient } from '../llm/client';

/**
 * 角色状态
 */
export interface CharacterState {
  name: string;
  location: string;
  emotions: string[];
  health: string;
  abilities: string[];
  knowledge: string[];
  relationships: Record<string, string>;
  lastAppearance: number;
}

/**
 * 角色档案
 */
export interface CharacterProfile {
  info: Character;
  state: CharacterState;
  aliases: string[];
}

/**
 * L1 记忆: 完整章节记忆
 */
export interface ChapterMemory {
  chapterNumber: number;
  title: string;
  summary: string;
  keyEvents: string[];
  newCharacters: string[];
  foreshadowings: string[];
  cliffhangers: string[];
  charactersInvolved: string[];
  timestamp: number;
}

/**
 * L2 记忆: 压缩的记忆片段
 */
export interface CompressedMemory {
  id: string;
  type: 'arc_summary' | 'character_arc' | 'plot_thread' | 'world_evolution';
  content: string;
  relatedChapters: number[];
  relatedCharacters: string[];
  createdAt: number;
  lastAccessed: number;
  accessCount: number;
}

/**
 * L3 记忆: 知识图谱节点
 */
export interface KnowledgeNode {
  id: string;
  type: 'character' | 'location' | 'event' | 'item' | 'concept';
  name: string;
  attributes: Record<string, any>;
  connections: Array<{
    targetId: string;
    relationType: string;
    strength: number;
  }>;
}

/**
 * 记忆压缩配置
 */
export interface MemoryCompressionConfig {
  enabled: boolean;
  l1MaxChapters: number;
  l2MaxMemories: number;
  compressionTrigger: 'chapter_count' | 'token_count';
  compressionThreshold: number;
}

/**
 * 智能上下文选择配置
 */
export interface ContextSelectionConfig {
  totalTokenBudget: number;
  recentChaptersWeight: number;
  relevanceWeight: number;
  characterContextWeight: number;
}

/**
 * 增量记忆提取配置
 */
export interface IncrementalExtractionConfig {
  enabled: boolean;
  diffThreshold: number;
}

/**
 * 记忆统计信息
 */
export interface MemoryStats {
  l1ChapterCount: number;
  l2MemoryCount: number;
  l3NodeCount: number;
  totalTokenCount: number;
  compressionCount: number;
  lastCompressionTime: number;
}

/**
 * 分级记忆管理器
 */
export class TieredMemoryManager {
  private l1Memories: Map<number, ChapterMemory>;
  private l2Memories: Map<string, CompressedMemory>;
  private l3Knowledge: Map<string, KnowledgeNode>;
  private characters: Map<string, CharacterProfile>;
  
  private l1Dir: string;
  private l2Dir: string;
  private l3Dir: string;
  private indexFile: string;
  
  private llmClient: BaseLLMClient;
  private compressionConfig: MemoryCompressionConfig;
  private contextConfig: ContextSelectionConfig;
  private incrementalConfig: IncrementalExtractionConfig;
  
  private stats: MemoryStats;

  constructor(
    outputDir: string,
    llmClient: BaseLLMClient,
    options?: {
      compressionConfig?: Partial<MemoryCompressionConfig>;
      contextConfig?: Partial<ContextSelectionConfig>;
      incrementalConfig?: Partial<IncrementalExtractionConfig>;
    }
  ) {
    const dataDir = path.join(outputDir, 'memory_tiered');
    this.l1Dir = path.join(dataDir, 'l1_chapters');
    this.l2Dir = path.join(dataDir, 'l2_compressed');
    this.l3Dir = path.join(dataDir, 'l3_knowledge');
    this.indexFile = path.join(dataDir, 'index.json');
    
    this.llmClient = llmClient;
    this.compressionConfig = {
      enabled: true,
      l1MaxChapters: 20,
      l2MaxMemories: 50,
      compressionTrigger: 'chapter_count',
      compressionThreshold: 10,
      ...options?.compressionConfig
    };
    
    this.contextConfig = {
      totalTokenBudget: 12000,
      recentChaptersWeight: 0.4,
      relevanceWeight: 0.3,
      characterContextWeight: 0.3,
      ...options?.contextConfig
    };
    
    this.incrementalConfig = {
      enabled: true,
      diffThreshold: 100,
      ...options?.incrementalConfig
    };
    
    this.l1Memories = new Map();
    this.l2Memories = new Map();
    this.l3Knowledge = new Map();
    this.characters = new Map();
    
    this.stats = {
      l1ChapterCount: 0,
      l2MemoryCount: 0,
      l3NodeCount: 0,
      totalTokenCount: 0,
      compressionCount: 0,
      lastCompressionTime: 0
    };
  }

  /**
   * 初始化记忆系统
   */
  async initialize(): Promise<void> {
    // 创建目录
    await fs.mkdir(this.l1Dir, { recursive: true });
    await fs.mkdir(this.l2Dir, { recursive: true });
    await fs.mkdir(this.l3Dir, { recursive: true });
    
    // 加载索引
    await this.loadIndex();
    
    // 加载 L1 记忆
    await this.loadL1Memories();
    
    // 加载 L2 记忆
    await this.loadL2Memories();
    
    // 加载 L3 知识
    await this.loadL3Knowledge();
    
    console.log('[TieredMemory] 记忆系统初始化完成');
    console.log(`  L1 记忆: ${this.l1Memories.size} 个章节`);
    console.log(`  L2 记忆: ${this.l2Memories.size} 个压缩片段`);
    console.log(`  L3 知识: ${this.l3Knowledge.size} 个节点`);
  }

  /**
   * 添加 L1 章节记忆
   */
  async addChapterMemory(memory: ChapterMemory): Promise<void> {
    this.l1Memories.set(memory.chapterNumber, memory);
    this.stats.l1ChapterCount = this.l1Memories.size;
    
    // 保存到文件
    const filePath = path.join(this.l1Dir, `ch${memory.chapterNumber}.json`);
    await fs.writeFile(filePath, JSON.stringify(memory, null, 2), 'utf-8');
    
    // 更新角色出现记录
    for (const charName of memory.charactersInvolved) {
      const char = this.characters.get(charName);
      if (char) {
        char.state.lastAppearance = Math.max(char.state.lastAppearance, memory.chapterNumber);
      }
    }
    
    // 检查是否需要压缩
    if (this.compressionConfig.enabled) {
      await this.checkCompression();
    }
    
    // 更新 L3 知识图谱
    await this.updateKnowledgeGraph(memory);
    
    console.log(`[TieredMemory] 添加章节记忆: 第${memory.chapterNumber}章`);
  }

  /**
   * 添加或更新角色
   */
  upsertCharacter(character: Character, state?: Partial<CharacterState>): void {
    const name = character.name;
    
    if (!this.characters.has(name)) {
      this.characters.set(name, {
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
      });
      console.log(`[TieredMemory] 新角色: ${name}`);
      
      // 创建 L3 知识节点
      this.l3Knowledge.set(`char_${name}`, {
        id: `char_${name}`,
        type: 'character',
        name,
        attributes: {
          age: character.age,
          gender: character.gender,
          personality: character.personality,
          background: character.background
        },
        connections: []
      });
    }
    
    // 更新状态
    if (state) {
      const char = this.characters.get(name)!;
      char.state = {
        ...char.state,
        ...state,
        lastAppearance: Math.max(char.state.lastAppearance, state.lastAppearance || 0)
      };
    }
    
    // 更新统计
    this.stats.l3NodeCount = this.l3Knowledge.size;
  }

  /**
   * 智能获取上下文（核心方法）
   */
  async getContext(chapterNumber: number): Promise<{
    characterContext: string;
    storyContext: string;
    tokenStats: {
      characterTokens: number;
      storyTokens: number;
      totalTokens: number;
    };
  }> {
    const budget = this.contextConfig.totalTokenBudget;
    const charBudget = Math.floor(budget * this.contextConfig.characterContextWeight);
    const storyBudget = budget - charBudget;
    
    // 获取角色上下文
    const characterContext = await this.getCharacterContext(charBudget);
    const charTokens = this.estimateTokens(characterContext);
    
    // 获取故事上下文
    const storyContext = await this.getStoryContext(chapterNumber, storyBudget);
    const storyTokens = this.estimateTokens(storyContext);
    
    return {
      characterContext,
      storyContext,
      tokenStats: {
        characterTokens: charTokens,
        storyTokens,
        totalTokens: charTokens + storyTokens
      }
    };
  }

  /**
   * 获取角色上下文（按 Token 预算）
   */
  private async getCharacterContext(tokenBudget: number): Promise<string> {
    const recentChars = Array.from(this.characters.values())
      .sort((a, b) => b.state.lastAppearance - a.state.lastAppearance)
      .slice(0, 10);
    
    let context = '## 角色档案\n\n';
    let currentTokens = 0;
    
    for (const char of recentChars) {
      const charText = this.formatCharacterProfile(char);
      const charTokens = this.estimateTokens(charText);
      
      if (currentTokens + charTokens > tokenBudget) {
        break;
      }
      
      context += charText;
      currentTokens += charTokens;
    }
    
    return context;
  }

  /**
   * 获取故事上下文（按 Token 预算智能选择）
   */
  private async getStoryContext(chapterNumber: number, tokenBudget: number): Promise<string> {
    let context = '';
    let usedTokens = 0;
    
    // 1. 最近 N 章（根据权重）
    const recentCount = 3;
    const recentMemories = Array.from(this.l1Memories.values())
      .filter(m => m.chapterNumber < chapterNumber)
      .sort((a, b) => b.chapterNumber - a.chapterNumber)
      .slice(0, recentCount);
    
    for (const mem of recentMemories) {
      const memText = this.formatChapterMemory(mem);
      const memTokens = this.estimateTokens(memText);
      
      if (usedTokens + memTokens > tokenBudget * this.contextConfig.recentChaptersWeight) {
        break;
      }
      
      context += memText;
      usedTokens += memTokens;
    }
    
    // 2. 相关的 L2 压缩记忆
    const relevantL2 = this.selectRelevantL2Memories(chapterNumber, tokenBudget - usedTokens);
    
    if (relevantL2.length > 0) {
      context += '\n## 历史情节摘要\n\n';
      for (const mem of relevantL2) {
        const memText = `- ${mem.content} (第${mem.relatedChapters.join('-')}章)\n`;
        const memTokens = this.estimateTokens(memText);
        
        if (usedTokens + memTokens > tokenBudget) {
          break;
        }
        
        context += memText;
        usedTokens += memTokens;
      }
    }
    
    // 3. 未解决的伏笔
    const unresolved = this.getUnresolvedForeshadowings();
    if (unresolved.length > 0) {
      const foreshadowText = '\n## 未解决的伏笔\n\n' +
        unresolved.slice(0, 5).map(f => `- ${f}\n`).join('');
      
      const foreshadowTokens = this.estimateTokens(foreshadowText);
      if (usedTokens + foreshadowTokens <= tokenBudget) {
        context += foreshadowText;
      }
    }
    
    return context || '（这是开篇章节）';
  }

  /**
   * 检查并执行记忆压缩
   */
  private async checkCompression(): Promise<void> {
    const shouldCompress = this.compressionConfig.compressionTrigger === 'chapter_count'
      ? this.l1Memories.size >= this.compressionConfig.compressionThreshold
      : this.estimateTotalTokens() >= this.compressionConfig.compressionThreshold;
    
    if (shouldCompress) {
      console.log('[TieredMemory] 触发记忆压缩...');
      await this.compressMemories();
    }
  }

  /**
   * 压缩记忆（L1 -> L2）
   */
  private async compressMemories(): Promise<void> {
    // 选择需要压缩的章节（最早的章节）
    const chaptersToCompress = Array.from(this.l1Memories.values())
      .sort((a, b) => a.chapterNumber - b.chapterNumber)
      .slice(0, 5);
    
    for (const chapter of chaptersToCompress) {
      // 使用 LLM 生成摘要
      const summary = await this.llmClient.chat({
        systemPrompt: '你是一个专业的小说分析师，擅长将章节内容压缩成简洁的摘要。',
        userPrompt: `请将以下章节内容压缩成一个200-300字的摘要，保留关键情节和人物变化：

章节：${chapter.title}
摘要：${chapter.summary}
关键事件：${chapter.keyEvents.join('、')}
伏笔：${chapter.foreshadowings.join('、')}
悬念：${chapter.cliffhangers.join('、')}

请返回纯文本摘要，不要有任何其他说明。`,
        temperature: 0.3,
        maxTokens: 500
      });
      
      // 创建 L2 记忆
      const compressed: CompressedMemory = {
        id: `compressed_${Date.now()}_${chapter.chapterNumber}`,
        type: 'arc_summary',
        content: summary.trim(),
        relatedChapters: [chapter.chapterNumber],
        relatedCharacters: chapter.charactersInvolved,
        createdAt: Date.now(),
        lastAccessed: Date.now(),
        accessCount: 0
      };
      
      this.l2Memories.set(compressed.id, compressed);
      
      // 保存 L2 记忆
      const l2Path = path.join(this.l2Dir, `${compressed.id}.json`);
      await fs.writeFile(l2Path, JSON.stringify(compressed, null, 2), 'utf-8');
      
      // 归档 L1 记忆
      const l1Path = path.join(this.l1Dir, `ch${chapter.chapterNumber}.json`);
      const archivePath = path.join(this.l1Dir, 'archive', `ch${chapter.chapterNumber}.json`);
      await fs.mkdir(path.dirname(archivePath), { recursive: true });
      await fs.rename(l1Path, archivePath);
      
      // 从内存中移除
      this.l1Memories.delete(chapter.chapterNumber);
    }
    
    this.stats.compressionCount++;
    this.stats.lastCompressionTime = Date.now();
    this.stats.l1ChapterCount = this.l1Memories.size;
    this.stats.l2MemoryCount = this.l2Memories.size;
    
    console.log(`[TieredMemory] 压缩完成: ${chaptersToCompress.length} 个章节`);
  }

  /**
   * 更新 L3 知识图谱
   */
  private async updateKnowledgeGraph(memory: ChapterMemory): Promise<void> {
    // 更新事件节点
    for (const event of memory.keyEvents) {
      const eventId = `event_${memory.chapterNumber}_${this.hashString(event)}`;
      this.l3Knowledge.set(eventId, {
        id: eventId,
        type: 'event',
        name: event,
        attributes: {
          chapter: memory.chapterNumber,
          timestamp: memory.timestamp
        },
        connections: []
      });
    }
    
    // 更新人物关系连接
    for (const charName of memory.charactersInvolved) {
      const charId = `char_${charName}`;
      const charNode = this.l3Knowledge.get(charId);
      
      if (charNode) {
        // 连接到事件
        for (const event of memory.keyEvents) {
          const eventId = `event_${memory.chapterNumber}_${this.hashString(event)}`;
          charNode.connections.push({
            targetId: eventId,
            relationType: 'participated_in',
            strength: 1.0
          });
        }
        
        // 更新其他角色关系
        for (const otherName of memory.charactersInvolved) {
          if (otherName !== charName) {
            const otherId = `char_${otherName}`;
            const existingConnection = charNode.connections.find(c => c.targetId === otherId);
            if (existingConnection) {
              existingConnection.strength += 0.1;
            } else {
              charNode.connections.push({
                targetId: otherId,
                relationType: 'related',
                strength: 0.1
              });
            }
          }
        }
      }
    }
    
    // 保存 L3 知识
    const l3Path = path.join(this.l3Dir, `knowledge_${Date.now()}.json`);
    await fs.writeFile(l3Path, JSON.stringify(Array.from(this.l3Knowledge.values()), null, 2), 'utf-8');
    
    this.stats.l3NodeCount = this.l3Knowledge.size;
  }

  /**
   * 获取未解决的伏笔
   */
  getUnresolvedForeshadowings(): string[] {
    const foreshadowings: string[] = [];
    
    for (const mem of this.l1Memories.values()) {
      foreshadowings.push(...mem.foreshadowings);
    }
    
    for (const mem of this.l2Memories.values()) {
      if (mem.type === 'arc_summary') {
        foreshadowings.push(...(mem.content.match(/伏笔[：:]\s*([^。]+)/g) || []));
      }
    }
    
    return foreshadowings;
  }

  /**
   * 选择相关的 L2 记忆
   */
  private selectRelevantL2Memories(chapterNumber: number, tokenBudget: number): CompressedMemory[] {
    const sorted = Array.from(this.l2Memories.values())
      .sort((a, b) => b.lastAccessed - a.lastAccessed)
      .slice(0, 10);
    
    return sorted.filter(mem => {
      const memTokens = this.estimateTokens(mem.content);
      return memTokens <= tokenBudget;
    });
  }

  /**
   * 格式化角色档案
   */
  private formatCharacterProfile(char: CharacterProfile): string {
    let text = `### ${char.info.name}\n`;
    text += `- **身份**: ${char.info.role === 'main' ? '主角' : '配角'}\n`;
    text += `- **年龄**: ${char.info.age || '未知'}\n`;
    text += `- **性格**: ${char.info.personality.join('、')}\n`;
    
    if (char.info.appearance) {
      text += `- **外貌**: ${char.info.appearance}\n`;
    }
    
    if (char.info.background) {
      text += `- **背景**: ${char.info.background}\n`;
    }
    
    if (char.info.abilities.length > 0) {
      text += `- **能力**: ${char.info.abilities.join('、')}\n`;
    }
    
    if (char.state.location !== '未知') {
      text += `- **当前位置**: ${char.state.location}\n`;
    }
    
    if (char.state.emotions.length > 0) {
      text += `- **当前情绪**: ${char.state.emotions.join('、')}\n`;
    }
    
    if (char.state.health !== '正常') {
      text += `- **健康状态**: ${char.state.health}\n`;
    }
    
    if (Object.keys(char.state.relationships).length > 0) {
      text += `- **人际关系**:\n`;
      for (const [other, relation] of Object.entries(char.state.relationships)) {
        text += `  - ${other}: ${relation}\n`;
      }
    }
    
    text += '\n';
    return text;
  }

  /**
   * 格式化章节记忆（压缩到200字以内）
   */
  private formatChapterMemory(mem: ChapterMemory): string {
    // 压缩到200字以内
    const summary = this.compressText(mem.summary, 180);

    let text = `### 第${mem.chapterNumber}章: ${mem.title}\n`;
    text += `${summary}\n`;

    if (mem.cliffhangers.length > 0) {
      // 只取第一个悬念，控制在20字内
      text += `**悬念**: ${mem.cliffhangers[0].substring(0, 20)}...\n`;
    }

    text += '\n';
    return text;
  }

  /**
   * 压缩文本到指定长度
   */
  private compressText(text: string, maxLength: number): string {
    if (!text || text.length <= maxLength) {
      return text;
    }

    // 如果文本较短，直接截断
    if (text.length < 500) {
      return text.substring(0, maxLength - 3) + '...';
    }

    // 使用简单的句子分割和关键信息提取
    const sentences = text.split(/[。！？；\n]/).filter(s => s.trim().length > 0);

    // 按重要性排序：包含关键词的句子优先
    const keywords = ['主要', '核心', '关键', '重要', '目标', '冲突', '结局', '开始', '发展', '转折'];
    const scoredSentences = sentences.map(s => ({
      text: s.trim(),
      score: keywords.reduce((sum, kw) => sum + (s.includes(kw) ? 2 : 0), 0)
    }));

    // 选择高权重句子
    scoredSentences.sort((a, b) => b.score - a.score);
    const selected: string[] = [];
    let currentLength = 0;

    for (const sentence of scoredSentences) {
      if (currentLength + sentence.text.length + 3 > maxLength) {
        break;
      }
      selected.push(sentence.text);
      currentLength += sentence.text.length;
    }

    // 如果没有选中任何句子，取前几句
    if (selected.length === 0) {
      for (const sentence of sentences) {
        if (currentLength + sentence.length + 3 > maxLength) {
          break;
        }
        selected.push(sentence);
        currentLength += sentence.length;
      }
    }

    const result = selected.join('。') + (currentLength < maxLength ? '。' : '...');
    return result;
  }

  /**
   * 估算 Token 数量
   */
  private estimateTokens(text: string): number {
    // 中文大约 1 字 = 1.5 tokens, 英文 1 词 = 1.3 tokens
    const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    const englishWords = (text.match(/[a-zA-Z]+/g) || []).length;
    return Math.floor(chineseChars * 1.5 + englishWords * 1.3);
  }

  /**
   * 估算总 Token 数量
   */
  private estimateTotalTokens(): number {
    let total = 0;
    
    for (const mem of this.l1Memories.values()) {
      total += this.estimateTokens(JSON.stringify(mem));
    }
    
    for (const mem of this.l2Memories.values()) {
      total += this.estimateTokens(JSON.stringify(mem));
    }
    
    return total;
  }

  /**
   * 字符串哈希
   */
  private hashString(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(36);
  }

  /**
   * 加载索引
   */
  private async loadIndex(): Promise<void> {
    try {
      const content = await fs.readFile(this.indexFile, 'utf-8');
      const index = JSON.parse(content);
      this.stats = index.stats || this.stats;
    } catch (error) {
      console.log('[TieredMemory] 索引文件不存在，将创建新索引');
    }
  }

  /**
   * 保存索引
   */
  private async saveIndex(): Promise<void> {
    const index = {
      stats: this.stats,
      lastUpdated: Date.now()
    };
    await fs.writeFile(this.indexFile, JSON.stringify(index, null, 2), 'utf-8');
  }

  /**
   * 加载 L1 记忆
   */
  private async loadL1Memories(): Promise<void> {
    try {
      const files = await fs.readdir(this.l1Dir);
      for (const file of files) {
        if (file.endsWith('.json') && !file.startsWith('archive')) {
          const content = await fs.readFile(path.join(this.l1Dir, file), 'utf-8');
          const memory = JSON.parse(content) as ChapterMemory;
          this.l1Memories.set(memory.chapterNumber, memory);
        }
      }
    } catch (error) {
      console.log('[TieredMemory] L1 记忆目录不存在或为空');
    }
  }

  /**
   * 加载 L2 记忆
   */
  private async loadL2Memories(): Promise<void> {
    try {
      const files = await fs.readdir(this.l2Dir);
      for (const file of files) {
        if (file.endsWith('.json')) {
          const content = await fs.readFile(path.join(this.l2Dir, file), 'utf-8');
          const memory = JSON.parse(content) as CompressedMemory;
          this.l2Memories.set(memory.id, memory);
        }
      }
    } catch (error) {
      console.log('[TieredMemory] L2 记忆目录不存在或为空');
    }
  }

  /**
   * 加载 L3 知识
   */
  private async loadL3Knowledge(): Promise<void> {
    try {
      const files = await fs.readdir(this.l3Dir);
      for (const file of files) {
        if (file.endsWith('.json')) {
          const content = await fs.readFile(path.join(this.l3Dir, file), 'utf-8');
          const nodes = JSON.parse(content) as KnowledgeNode[];
          for (const node of nodes) {
            this.l3Knowledge.set(node.id, node);
          }
        }
      }
    } catch (error) {
      console.log('[TieredMemory] L3 知识目录不存在或为空');
    }
  }

  /**
   * 获取角色
   */
  getCharacter(name: string): CharacterProfile | undefined {
    return this.characters.get(name);
  }

  /**
   * 获取所有角色
   */
  getAllCharacters(): CharacterProfile[] {
    return Array.from(this.characters.values());
  }

  /**
   * 获取统计信息
   */
  getStats(): MemoryStats {
    return { ...this.stats };
  }

  /**
   * 保存所有记忆
   */
  async save(): Promise<void> {
    await this.saveIndex();
    console.log('[TieredMemory] 记忆已保存');
  }

  /**
   * 更新世界状态（兼容 StoryMemoryManager 接口）
   */
  updateWorldState(state: Partial<{ time: string; location: string; atmosphere: string }>): void {
    // L3 知识图谱中存储世界状态
    const worldNode = this.l3Knowledge.get('world_state') || {
      id: 'world_state',
      type: 'concept' as const,
      name: 'World State',
      attributes: { time: '未知', location: '未知', atmosphere: '未知' },
      connections: []
    };

    worldNode.attributes = {
      ...worldNode.attributes,
      ...state
    };

    this.l3Knowledge.set('world_state', worldNode);
  }

  /**
   * 获取所有摘要（兼容 StoryMemoryManager 接口）
   */
  getAllSummaries(): ChapterMemory[] {
    return Array.from(this.l1Memories.values())
      .sort((a, b) => a.chapterNumber - b.chapterNumber);
  }

  /**
   * 获取最近的摘要（兼容 StoryMemoryManager 接口）
   */
  getRecentSummaries(count: number): ChapterMemory[] {
    return Array.from(this.l1Memories.values())
      .sort((a, b) => b.chapterNumber - a.chapterNumber)
      .slice(0, count)
      .reverse();
  }

  /**
   * 清空记忆
   */
  async clear(): Promise<void> {
    this.l1Memories.clear();
    this.l2Memories.clear();
    this.l3Knowledge.clear();
    this.characters.clear();
    
    this.stats = {
      l1ChapterCount: 0,
      l2MemoryCount: 0,
      l3NodeCount: 0,
      totalTokenCount: 0,
      compressionCount: 0,
      lastCompressionTime: 0
    };
    
    await this.save();
    console.log('[TieredMemory] 记忆已清空');
  }
}
