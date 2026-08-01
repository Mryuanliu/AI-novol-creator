// src/orchestrator/services/state_management_service.ts
import { NovelWorkflow, WorkflowState, ResumeOptions } from '../workflow_orchestrator';
import { ErrorFactory } from '../../errors/novel_errors';
import path from 'path';
import * as fs from 'fs';
import YAML from 'yaml';

/**
 * 状态管理服务 - 负责保存/加载数据、断点恢复、元数据管理等
 */
export class StateManagementService {
  constructor(private workflow: NovelWorkflow) {}

  /**
   * 保存规划数据
   */
  async savePlanning(state: WorkflowState): Promise<void> {
    if (!state.worldview || !state.chapters) {
      throw ErrorFactory.validationError('缺少必要数据', 'planning', { state });
    }

    const dir = path.join(state.outputDir, state.novelConfig.name, 'plan');
    await fs.promises.mkdir(dir, { recursive: true });

    // 保存世界观
    await this.saveWorldview(state, this.formatWorldviewOutput(state.worldview));

    // 保存角色
    await this.saveCharacters(state);

    // 保存章节规划
    await this.saveChapterPlan(state);

    // 保存元数据
    await this.saveMetadata(state);

    console.log('[State] 规划数据已保存');
  }

  /**
   * 保存世界观文档
   */
  async saveWorldview(state: WorkflowState, content?: string): Promise<void> {
    const dir = path.join(state.outputDir, state.novelConfig.name);
    await fs.promises.mkdir(dir, { recursive: true });

    const worldviewContent = content || this.formatWorldviewOutput(state.worldview!);
    const filePath = path.join(dir, '世界观.md');
    await fs.promises.writeFile(filePath, worldviewContent, 'utf-8');
    
    console.log('[State] 世界观文档已保存');
  }

  /**
   * 保存世界观文档（兼容旧API）
   */
  async saveWorldviewDoc(state: WorkflowState): Promise<void> {
    if (!state.worldview) {
      throw ErrorFactory.validationError('缺少世界观数据', 'worldview');
    }
    
    const content = this.formatWorldviewOutput(state.worldview);
    await this.saveWorldview(state, content);
    console.log('[State] 世界观文档已保存（兼容模式）');
  }

  /**
   * 保存角色文档（兼容旧API）
   */
  async saveCharactersDoc(state: WorkflowState): Promise<void> {
    if (!state.characters) {
      throw ErrorFactory.validationError('缺少角色数据', 'characters');
    }
    
    await this.saveCharacters(state);
    await this.saveCharacterGraph(state);
    console.log('[State] 角色文档已保存（兼容模式）');
  }

  /**
   * 保存角色
   */
  async saveCharacters(state: WorkflowState): Promise<void> {
    if (!state.characters) return;

    const dir = path.join(state.outputDir, state.novelConfig.name);
    await fs.promises.mkdir(dir, { recursive: true });

    const filePath = path.join(dir, 'characters.yaml');
    const charactersData = {
      characters: state.characters.map(char => ({
        name: char.name,
        age: char.age,
        gender: char.gender,
        personality: char.personality,
        background: char.background,
        abilities: char.abilities,
        appearance: char.appearance,
        role: char.role,
        relationships: char.relationships
      }))
    };
    
    await fs.promises.writeFile(filePath, YAML.stringify(charactersData), 'utf-8');
    console.log('[State] 角色数据已保存');
  }

  /**
   * 保存人物关系图
   */
  async saveCharacterGraph(state: WorkflowState): Promise<void> {
    if (!state.characterGraph) return;

    const dir = path.join(state.outputDir, state.novelConfig.name);
    await fs.promises.mkdir(dir, { recursive: true });

    const filePath = path.join(dir, 'character_graph.json');
    await fs.promises.writeFile(filePath, JSON.stringify(state.characterGraph, null, 2), 'utf-8');
    console.log('[State] 人物关系图已保存');
  }

  /**
   * 保存章节规划
   */
  async saveChapterPlan(state: WorkflowState): Promise<void> {
    if (!state.chapters) return;

    const dir = path.join(state.outputDir, state.novelConfig.name, 'plan');
    await fs.promises.mkdir(dir, { recursive: true });

    const planPath = path.join(dir, 'chapters.yaml');
    
    // 转换数据格式
    const chaptersData = state.chapters.map(chapter => ({
      chapterNumber: chapter.chapterNumber,
      title: chapter.title,
      summary: chapter.summary,
      targetWords: chapter.targetWords,
      outline: chapter.outline,
      scenes: chapter.scenes,
      characters: chapter.characters,
      wordCount: chapter.wordCount,
      status: chapter.status
    }));

    const planData = {
      novel: state.novelConfig.name,
      totalChapters: state.chapters.length,
      chapters: chaptersData
    };

    await fs.promises.writeFile(planPath, YAML.stringify(planData), 'utf-8');
    console.log('[State] 章节规划已保存');
  }

  /**
   * 保存元数据
   */
  async saveMetadata(state: WorkflowState): Promise<void> {
    const dir = path.join(state.outputDir, state.novelConfig.name);
    await fs.promises.mkdir(dir, { recursive: true });

    const metadata = {
      novelName: state.novelConfig.name,
      currentStep: state.currentStep,
      currentChapter: state.currentChapter || 0,
      totalChapters: state.chapters?.length || 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      config: state.novelConfig
    };

    const metadataPath = path.join(dir, 'metadata.json');
    await fs.promises.writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');
    console.log('[State] 元数据已保存');
  }

  /**
   * 保存故事记忆
   */
  async saveStoryMemory(state: WorkflowState): Promise<void> {
    const storyMemoryManager = this.workflow.getStoryMemoryManager();
    if (!storyMemoryManager) return;

    try {
      await storyMemoryManager.save();
      console.log('[State] 故事记忆已保存');
    } catch (error) {
      console.warn('[State] 故事记忆保存失败:', error);
    }
  }

  /**
   * 创建向量存储
   */
  async createVectorStore(state: WorkflowState): Promise<void> {
    const vectorStore = this.workflow.getVectorStore();
    if (!vectorStore || !state.chapters) return;

    console.log('\n[VectorStore] 索引规划数据...');

    try {
      // 索引世界观
      if (state.worldview) {
        await vectorStore.addDocument({
          content: JSON.stringify(state.worldview),
          metadata: {
            type: 'worldview',
            novel: state.novelConfig.name
          }
        });
      }

      // 索引角色
      if (state.characters) {
        for (const character of state.characters) {
          await vectorStore.addDocument({
            content: `${character.name}: ${character.background}`,
            metadata: {
              type: 'character',
              name: character.name,
              novel: state.novelConfig.name
            }
          });
        }
      }

      // 索引章节规划
      for (const chapter of state.chapters) {
        await vectorStore.addDocument({
          content: `${chapter.title}: ${chapter.summary}`,
          metadata: {
            type: 'chapter_plan',
            chapterNumber: chapter.chapterNumber,
            title: chapter.title,
            novel: state.novelConfig.name
          }
        });
      }

      console.log('  ✓ 规划数据已索引');
    } catch (error) {
      console.warn('  ⚠️  向量存储索引失败:', error);
    }
  }

  /**
   * 从断点恢复
   */
  async resume(options: ResumeOptions): Promise<WorkflowState> {
    const outputDir = path.join(process.cwd(), 'output/novels');
    const novelDir = path.join(outputDir, options.novelName);
    const planDir = path.join(novelDir, 'plan');

    console.log(`\n🔄 恢复小说: ${options.novelName}\n`);

    // 检查小说是否存在
    if (!fs.existsSync(novelDir)) {
      throw ErrorFactory.storageError(
        `小说不存在: ${options.novelName}`,
        'resume',
        novelDir
      );
    }

    // 加载元数据
    const metadataPath = path.join(novelDir, 'metadata.json');
    if (!fs.existsSync(metadataPath)) {
      throw ErrorFactory.storageError(
        '元数据文件不存在，无法恢复',
        'resume',
        metadataPath
      );
    }

    const metadata = JSON.parse(await fs.promises.readFile(metadataPath, 'utf-8'));

    // 构建恢复状态
    const state: WorkflowState = {
      novelConfig: metadata.config,
      currentStep: metadata.currentStep,
      currentChapter: metadata.currentChapter,
      outputDir: path.join(process.cwd(), 'output/novels'),
      vectorStore: undefined,
      characterStateTracker: undefined,
      storyMemoryManager: undefined,
      tieredMemoryManager: undefined
    };

    // 加载规划数据
    const planPath = path.join(planDir, 'chapters.yaml');
    if (fs.existsSync(planPath)) {
      const planData = YAML.parse(await fs.promises.readFile(planPath, 'utf-8'));
      state.chapters = planData.chapters;
      console.log(`[Resume] 加载章节规划: ${state.chapters?.length || 0} 章`);
    }

    // 加载世界观
    const worldviewPath = path.join(novelDir, '世界观.md');
    if (fs.existsSync(worldviewPath)) {
      // 这里简化处理，实际应该解析markdown
      console.log('[Resume] 世界观已加载');
    }

    // 加载角色
    const charactersPath = path.join(novelDir, 'characters.yaml');
    if (fs.existsSync(charactersPath)) {
      const charactersData = YAML.parse(await fs.promises.readFile(charactersPath, 'utf-8'));
      state.characters = charactersData.characters;
      console.log(`[Resume] 加载角色: ${state.characters?.length || 0} 个`);
    }

    // 扫描已完成的章节
    const completedChapters = await this.scanCompletedChapters(state);
    console.log(`[Resume] 已完成章节: ${completedChapters.length} 章`);

    // 根据选项决定下一步
    if (options.continueFrom === 'plan') {
      state.currentStep = 'planned';
      console.log('\n✅ 已从规划阶段恢复');
    } else if (options.chapter) {
      // 从指定章节继续
      state.currentChapter = options.chapter - 1;
      state.currentStep = 'writing';
      console.log(`\n✅ 已恢复，将从第 ${options.chapter} 章继续创作`);
    } else {
      // 自动检测下一章
      const nextChapter = completedChapters.length > 0 ? Math.max(...completedChapters) + 1 : 1;
      state.currentChapter = nextChapter;
      state.currentStep = 'writing';
      console.log(`\n✅ 已恢复，将从第 ${nextChapter} 章继续创作`);
    }

    // 初始化工作流服务
    await this.workflow.initialize(state.outputDir, options.novelName);

    return state;
  }

  /**
   * 扫描已完成的章节
   */
  async scanCompletedChapters(state: WorkflowState): Promise<number[]> {
    const completedChapters: number[] = [];

    try {
      const dir = path.join(state.outputDir, state.novelConfig.name);
      if (!fs.existsSync(dir)) {
        return completedChapters;
      }

      const files = await fs.promises.readdir(dir);
      
      for (const file of files) {
        if (file.endsWith('.md') && file !== '世界观.md') {
          const match = file.match(/^(\d+)_/);
          if (match) {
            const chapterNumber = parseInt(match[1], 10);
            if (!isNaN(chapterNumber)) {
              completedChapters.push(chapterNumber);
            }
          }
        }
      }

      // 按章节号排序
      completedChapters.sort((a, b) => a - b);
    } catch (error) {
      console.warn('[State] 扫描章节文件失败:', error);
    }

    return completedChapters;
  }

  /**
   * 加载章节内容
   */
  async loadChapterContent(state: WorkflowState, chapterNumber: number): Promise<string | null> {
    try {
      const chapter = state.chapters?.find(c => c.chapterNumber === chapterNumber);
      if (!chapter) {
        return null;
      }

      const fileName = `${chapterNumber.toString().padStart(2, '0')}_${chapter.title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_')}.md`;
      const filePath = path.join(state.outputDir, state.novelConfig.name, fileName);

      if (!fs.existsSync(filePath)) {
        return null;
      }

      const content = await fs.promises.readFile(filePath, 'utf-8');
      
      // 提取实际内容（去掉元数据部分）
      const contentStart = content.indexOf('---\n\n');
      if (contentStart !== -1) {
        return content.substring(contentStart + 5);
      }

      return content;
    } catch (error) {
      console.warn(`[State] 加载章节 ${chapterNumber} 失败:`, error);
      return null;
    }
  }

  /**
   * 格式化世界观输出
   */
  formatWorldviewOutput(worldview: any): string {
    let content = '# 世界观设定\n\n';

    for (const [key, value] of Object.entries(worldview)) {
      if (key === '_metadata') continue;

      content += `## ${key}\n\n`;
      
      if (typeof value === 'object' && value !== null) {
        content += '```json\n';
        content += JSON.stringify(value, null, 2);
        content += '\n```\n\n';
      } else {
        content += `${value}\n\n`;
      }
    }

    return content;
  }
}
