// src/orchestrator/workflow.ts
import { BaseAgent } from '../agents/base';
import { NovelConfig, Worldview, Character, Chapter, Scene } from '../models/novel';
import fs from 'fs/promises';
import path from 'path';
import { VectorStore } from '../knowledge/vector_store';
import { CharacterStateTracker } from '../knowledge/character_state';
import { CharacterStateAnalyzer } from '../knowledge/character_state_analyzer';
import { getLLMConfig, loadConfig } from '../utils/config';
import { ChunkedCreativeAgent } from '../generators/chunked_creative';
import { CheckpointManager } from '../progress/checkpoint_manager';
import { ProgressTracker } from '../progress/progress_tracker';
import { StoryMemoryManager, StoryMemory } from '../memory/story_memory';
import { TieredMemoryManager, ChapterMemory } from '../memory/tiered_memory';
import { MemoryExtractorAgent } from '../agents/memory_extractor';
import { RelationshipValidatorAgent } from '../agents/relationship_validator';
import { NovelResumer, ResumeOptions } from '../resume/novel_resumer';
import { ArcPlannerAgent } from '../agents/arc_planner';
import { NovelArc, NovelOutline } from '../models/arc';
import { ContextSelector, TokenEstimator } from '../utils/token_optimizer';
import { PlanManager } from '../plan/plan_manager';

export interface WorkflowState {
  novelConfig: NovelConfig;
  worldview?: Worldview;
  characters?: Character[];
  characterGraph?: any;
  chapters?: Chapter[];
  arcs?: NovelArc[];  // 新增：分卷列表
  arcOutline?: NovelOutline;  // 新增：全局大纲
  scenes?: Scene[];
  currentStep: string;
  chapterContent?: string;
  chapterPlans?: Chapter[];
  currentChapter?: number;
  currentChapterData?: Chapter;
  currentArc?: NovelArc;  // 新增：当前卷
  newCharacters?: string[];
  userConfirmed?: boolean;
  outputDir: string;
  vectorStore?: VectorStore;
  characterStateTracker?: CharacterStateTracker;
  storyMemoryManager?: StoryMemoryManager;
  tieredMemoryManager?: TieredMemoryManager;  // 新增：分级记忆管理器
}

export class NovelWorkflow {
  private agents: Map<string, BaseAgent>;
  private vectorStore?: VectorStore;
  private characterStateTracker?: CharacterStateTracker;
  private characterStateAnalyzer?: CharacterStateAnalyzer;
  private llmConfig: any;
  private config: any;
  private chunkedCreativeAgent?: ChunkedCreativeAgent;
  private progressTracker?: ProgressTracker;
  private storyMemoryManager?: StoryMemoryManager;
  private tieredMemoryManager?: TieredMemoryManager;  // 新增：分级记忆管理器
  private memoryExtractorAgent?: MemoryExtractorAgent;
  private relationshipValidatorAgent?: RelationshipValidatorAgent;
  private arcPlannerAgent?: ArcPlannerAgent;  // 新增：分卷规划 Agent
  private contextSelector?: ContextSelector;  // 新增：上下文选择器

  constructor(agents: Map<string, BaseAgent>, options?: {
    enableVectorStore?: boolean;
    enableCharacterState?: boolean;
  }) {
    this.agents = agents;
    this.llmConfig = getLLMConfig();
    this.config = getLLMConfig();

    // 从 agents Map 中提取 arc agent（如果存在）
    const arcAgent = agents.get('arc');
    if (arcAgent) {
      this.arcPlannerAgent = arcAgent as any;
      console.log('[Workflow] 分卷规划 Agent 已加载');
    }
  }

  /**
   * 初始化辅助服务
   */
  async initialize(outputDir: string, novelName: string): Promise<void> {
    const dataDir = path.join(outputDir, novelName);

    // 加载配置
    const config = await loadConfig();

    // 初始化向量存储（如果启用）
    if (config.vector_store?.enabled !== false) {
      try {
        this.vectorStore = new VectorStore({
          embeddingOptions: {
            provider: config.embedding?.provider || 'hybrid',
            model: config.embedding?.model || 'nomic-embed-text',
            api_key: config.embedding?.api_key || '',
            fallback_api_key: config.embedding?.fallback_api_key || '',
            baseURL: config.embedding?.base_url || 'http://localhost:11434'
          },
          dataDir,
          chunkSize: config.embedding?.chunk_size || 500,
          retrievalK: config.embedding?.retrieval_k || 3,
          persistDir: path.join(dataDir, 'vector_store')
        });
        await this.vectorStore.initialize();
        console.log('[Workflow] 向量存储已初始化');
      } catch (error) {
        console.warn('[Workflow] 向量存储初始化失败:', error);
      }
    } else {
      console.log('[Workflow] 向量存储已禁用');
    }

    // 初始化角色状态追踪
    try {
      this.characterStateTracker = new CharacterStateTracker(dataDir, novelName);
      await this.characterStateTracker.initialize();
      console.log('[Workflow] 角色状态追踪已初始化');
    } catch (error) {
      console.warn('[Workflow] 角色状态追踪初始化失败:', error);
    }

    // 初始化角色状态分析器
    try {
      const { LLMClientFactory } = await import('../llm/client');
      const llmClient = LLMClientFactory.createClient(
        this.llmConfig.provider,
        this.llmConfig.apiKey,
        this.llmConfig.model,
        this.llmConfig.baseURL
      );
      this.characterStateAnalyzer = new CharacterStateAnalyzer(llmClient);
      console.log('[Workflow] 角色状态分析器已初始化');
    } catch (error) {
      console.warn('[Workflow] 角色状态分析器初始化失败:', error);
    }

    // 初始化分级记忆系统（如果启用）
    if (config.tiered_memory?.enabled !== false) {
      try {
        const { LLMClientFactory } = await import('../llm/client');
        const llmClient = LLMClientFactory.createClient(
          this.llmConfig.provider,
          this.llmConfig.apiKey,
          this.llmConfig.model,
          this.llmConfig.baseURL
        );

        // 传递配置参数
        this.tieredMemoryManager = new TieredMemoryManager(
          dataDir,
          llmClient,
          {
            compressionConfig: {
              enabled: config.tiered_memory?.compression_enabled ?? true,
              l1MaxChapters: config.tiered_memory?.l1_max_chapters ?? 20,
              l2MaxMemories: config.tiered_memory?.l2_max_memories ?? 50,
              compressionTrigger: 'chapter_count',
              compressionThreshold: config.tiered_memory?.compression_threshold ?? 10
            },
            contextConfig: {
              totalTokenBudget: config.tiered_memory?.context_token_budget ?? 12000,
              recentChaptersWeight: 0.4,
              relevanceWeight: 0.3,
              characterContextWeight: 0.3
            }
          }
        );

        await this.tieredMemoryManager.initialize();
        console.log('[Workflow] ✅ 三级记忆系统已启用并初始化');
      } catch (error) {
        console.warn('[Workflow] ⚠️ 三级记忆系统初始化失败，将使用单层记忆:', error);
      }
    } else {
      console.log('[Workflow] 三级记忆系统已禁用');
    }

    // 初始化记忆提取Agent（依赖三级记忆系统）
    try {
      if (this.tieredMemoryManager) {
        const { LLMClientFactory } = await import('../llm/client');
        const llmClient = LLMClientFactory.createClient(
          this.llmConfig.provider,
          this.llmConfig.apiKey,
          this.llmConfig.model,
          this.llmConfig.baseURL
        );
        this.memoryExtractorAgent = new MemoryExtractorAgent(this.tieredMemoryManager, llmClient);
        console.log('[Workflow] ✅ 记忆提取Agent已初始化');

        // 初始化人物关系验证Agent
        this.relationshipValidatorAgent = new RelationshipValidatorAgent(this.tieredMemoryManager, llmClient);
        console.log('[Workflow] ✅ 人物关系验证Agent已初始化');
      }
    } catch (error) {
      console.warn('[Workflow] ⚠️ 记忆提取Agent初始化失败:', error);
    }

    // 初始化分卷规划 Agent（如果启用）
    if (config.arc_structure?.enabled) {
      try {
        const { LLMClientFactory } = await import('../llm/client');
        const llmClient = LLMClientFactory.createClient(
          this.llmConfig.provider,
          this.llmConfig.apiKey,
          this.llmConfig.model,
          this.llmConfig.baseURL
        );
        this.arcPlannerAgent = new ArcPlannerAgent(llmClient, this.llmConfig);
        console.log('[Workflow] 分卷规划 Agent 已初始化');
      } catch (error) {
        console.warn('[Workflow] 分卷规划 Agent 初始化失败:', error);
      }
    }

    // 初始化上下文选择器（Token 优化）
    try {
      if (config.token_optimization?.context_selector?.enabled) {
        this.contextSelector = new ContextSelector({
          maxTotalTokens: config.token_optimization.context_selector.max_context_tokens || 12000,
          characterContextWeight: 0.3,
          storyContextWeight: 0.7,
          recentChaptersWeight: 0.4
        });
        console.log('[Workflow] 上下文选择器已初始化');
      }
    } catch (error) {
      console.warn('[Workflow] 上下文选择器初始化失败:', error);
    }

    // 初始化分块生成（如果启用）
    if (config.chunked_generation?.enabled) {
      try {
        const { LLMClientFactory } = await import('../llm/client');
        const llmClient = LLMClientFactory.createClient(
          this.llmConfig.provider,
          this.llmConfig.apiKey,
          this.llmConfig.model,
          this.llmConfig.baseURL
        );

        // 创建进度追踪器
        const progressTracker = new ProgressTracker();
        progressTracker.on('chunk:start', (data) => {
          console.log(`[进度] 开始生成分块 ${data.chunkIndex + 1}/${data.totalChunks}`);
        });
        progressTracker.on('chunk:complete', (data) => {
          console.log(`[进度] 分块 ${data.chunkIndex + 1}/${data.totalChunks} 生成完成 (${data.wordCount} 字)`);
        });
        progressTracker.on('chunk:retry', (data) => {
          console.warn(`[进度] 分块 ${data.chunkIndex + 1} 重试 (${data.attempt}/${config.chunked_generation.retry_times})`);
        });
        progressTracker.on('chapter:progress', (data) => {
          const percent = Math.round((data.completedChunks / data.totalChunks) * 100);
          console.log(`[进度] 章节进度: ${percent}% (${data.completedChunks}/${data.totalChunks} 分块)`);
        });

        this.progressTracker = progressTracker;

        // 创建检查点管理器
        const checkpointDir = path.join(dataDir, 'checkpoints');
        const checkpointManager = new CheckpointManager(checkpointDir);

        // 创建分块生成Agent
        this.chunkedCreativeAgent = new ChunkedCreativeAgent(
          llmClient,
          config,
          checkpointManager,
          progressTracker,
          config.chunked_generation,
          this.tieredMemoryManager
        );

        console.log('[Workflow] 分块生成已启用');
      } catch (error) {
        console.warn('[Workflow] 分块生成初始化失败:', error);
      }
    } else {
      console.log('[Workflow] 分块生成未启用');
    }
  }

  /**
   * 清理资源
   */
  async cleanup(): Promise<void> {
    if (this.vectorStore) {
      await this.vectorStore.destroy();
    }
    if (this.characterStateTracker) {
      await this.characterStateTracker.destroy();
    }
  }

  /**
   * 规划阶段 - 只生成规划，不创作章节
   */
  async plan(initialState: Partial<WorkflowState>): Promise<WorkflowState> {
    let state: WorkflowState = {
      currentStep: 'init',
      outputDir: './output/novels',
      ...initialState
    } as WorkflowState;

    console.log('\n📋 开始生成小说规划...\n');

    try {
      // 步骤1: 构建世界观
      state = await this.buildWorldview(state);
      if (!state.worldview) {
        console.error('❌ 世界观构建失败');
        return state;
      }

      // 步骤2: 创建角色
      state = await this.createCharacters(state);
      if (!state.characters) {
        console.error('❌ 角色创建失败');
        return state;
      }

      // 步骤2.5: 规划分卷（如果启用）
      if (this.arcPlannerAgent) {
        try {
          state = await this.planArcs(state);
        } catch (error) {
          console.warn('⚠️  分卷规划失败:', error instanceof Error ? error.message : error);
          console.log('📋 降级到传统章节规划模式...');
          state.arcs = [];
        }
      }

      // 步骤3: 规划章节（如果没有分卷，或者分卷规划失败）
      if (!state.arcs || state.arcs.length === 0) {
        state = await this.planChapters(state);
        if (!state.chapters) {
          console.error('❌ 章节规划失败');
          return state;
        }
      } else {
        // 有分卷，为每一卷规划章节
        for (const arc of state.arcs) {
          if (!state.chapters) {
            state.chapters = [];
          }
          await this.planChaptersForArc(state, arc);
        }
      }

      state.currentStep = 'planned';

      console.log('\n✓ 规划生成完成！\n');
      console.log('规划内容:');
      console.log('  ✓ 世界观设定');
      console.log('  ✓ 角色设定');
      console.log(`  ✓ ${state.arcs && state.arcs.length > 0 ? '分卷规划' : '章节规划'}`);
      console.log(`  ✓ ${state.chapters?.length || 0} 个章节`);

      return state;
    } catch (error) {
      console.error('❌ 规划生成失败:', error);
      throw error;
    }
  }

  /**
   * 创作阶段 - 基于规划开始创作
   */
  async write(initialState: Partial<WorkflowState>, fromChapter: number = 1): Promise<WorkflowState> {
    let state: WorkflowState = {
      currentStep: 'init',
      outputDir: './output/novels',
      ...initialState
    } as WorkflowState;

    console.log('\n🚀 开始创作小说...\n');

    try {
      // 验证规划数据
      if (!state.worldview) {
        console.error('❌ 缺少世界观数据，请先运行 plan 命令');
        return state;
      }
      if (!state.characters) {
        console.error('❌ 缺少角色数据，请先运行 plan 命令');
        return state;
      }
      if (!state.chapters || state.chapters.length === 0) {
        console.error('❌ 缺少章节规划，请先运行 plan 命令');
        return state;
      }

      // 扫描已完成的章节
      const completedChapters = await this.scanCompletedChapters(state);
      
      if (completedChapters.length > 0) {
        console.log(`\n检测到已完成的 ${completedChapters.length} 个章节，将跳过这些章节\n`);
      }

      // 如果有分卷，使用分卷模式创作
      if (state.arcs && state.arcs.length > 0) {
        for (const arc of state.arcs) {
          state = await this.processArc(state, arc, completedChapters);
        }
      } else {
        // 传统模式：逐章创作
        const chaptersToWrite = state.chapters.filter(ch => ch.chapterNumber >= fromChapter);

        for (const chapter of chaptersToWrite) {
          // 跳过已完成的章节
          if (completedChapters.includes(chapter.chapterNumber)) {
            console.log(`\n⊘ 跳过章节 ${chapter.chapterNumber}: ${chapter.title}（已完成）\n`);
            continue;
          }

          state.currentChapterData = chapter;
          state.currentChapter = chapter.chapterNumber;
          console.log(`\n========== 章节 ${chapter.chapterNumber}: ${chapter.title} ==========`);

          // 构建场景（已禁用）
          // state = await this.buildScenes(state);
          // if (!state.scenes) {
          //   console.error(`❌ 章节${chapter.chapterNumber}场景构建失败`);
          //   continue;
          // }

          // 创作章节
          state = await this.writeChapter(state);

          // 提取记忆
          if (this.memoryExtractorAgent && this.tieredMemoryManager && state.currentChapterData) {
            console.log('[Workflow] 提取章节记忆...');
            try {
              await this.memoryExtractorAgent.execute({
                chapter: state.currentChapterData,
                chapterContent: state.chapterContent,
                characters: state.characters
              });
              console.log('[Workflow] 记忆提取完成');
            } catch (error) {
              console.warn('[Workflow] 记忆提取失败:', error);
            }
          }

          // 验证人物关系一致性
          if (this.relationshipValidatorAgent && this.tieredMemoryManager && state.currentChapterData && state.chapterContent) {
            console.log('[Workflow] 验证人物关系一致性...');
            try {
              const validationResult = await this.relationshipValidatorAgent.execute({
                chapter: state.currentChapterData,
                chapterContent: state.chapterContent,
                characters: state.characters
              });

              if (validationResult.success && validationResult.data) {
                const result = validationResult.data as any;
                console.log(`[Workflow] 人物关系验证: ${result.summary.total} 个问题`);

                if (result.summary.critical > 0) {
                  console.warn(`⚠️  发现 ${result.summary.critical} 个严重的人物关系问题！`);
                  await this.saveRelationshipValidationReport(state, result);
                } else if (result.summary.total > 0) {
                  console.log(`[Workflow] 人物关系验证通过，有 ${result.summary.total} 个轻微问题`);
                } else {
                  console.log(`[Workflow] ✓ 人物关系验证完全通过`);
                }
              }
            } catch (error) {
              console.warn('[Workflow] 人物关系验证失败:', error);
            }
          }

          // 更新角色状态
          if (state.chapterContent && this.characterStateTracker && this.characterStateAnalyzer) {
            await this.updateCharacterStates(state);
          }

          // 保存章节内容
          await this.saveChapter(state);

          console.log(`✓ 章节 ${chapter.chapterNumber} 完成\n`);
        }
      }

      state.currentStep = 'completed';
      console.log('\n✓ 小说创作完成！\n');

      return state;
    } catch (error) {
      console.error('❌ 创作失败:', error);
      throw error;
    }
  }

  /**
   * 运行完整工作流
   */
  async run(initialState: Partial<WorkflowState>): Promise<WorkflowState> {
    let state: WorkflowState = {
      currentStep: 'init',
      outputDir: './output/novels',
      ...initialState
    } as WorkflowState;

    console.log('\n🚀 开始小说创作流程...\n');

    try {
      // 步骤1: 构建世界观
      state = await this.buildWorldview(state);
      if (!state.worldview) {
        console.error('❌ 世界观构建失败');
        return state;
      }

      // 步骤2: 创建角色
      state = await this.createCharacters(state);
      if (!state.characters) {
        console.error('❌ 角色创建失败');
        return state;
      }

      // 步骤2.5: 规划分卷（如果启用）
      if (this.arcPlannerAgent) {
        try {
          state = await this.planArcs(state);
        } catch (error) {
          console.warn('⚠️  分卷规划失败:', error instanceof Error ? error.message : error);
          console.log('📋 降级到传统章节规划模式...');
          state.arcs = [];
        }
      }

      // 步骤3: 规划章节（如果没有分卷，或者分卷规划失败）
      if (!state.arcs || state.arcs.length === 0) {
        state = await this.planChapters(state);
        if (!state.chapters) {
          console.error('❌ 章节规划失败');
          return state;
        }
      }

      // 步骤4-5: 分卷或逐章创作
      if (state.arcs && state.arcs.length > 0) {
        // 分卷模式
        for (const arc of state.arcs) {
          state = await this.processArc(state, arc);
        }
      } else {
        // 传统模式
        for (const chapter of state.chapters!) {
          state.currentChapterData = chapter;
          state.currentChapter = chapter.chapterNumber;
          console.log(`\n========== 章节 ${chapter.chapterNumber}: ${chapter.title} ==========`);

          // 构建场景（已禁用）
          // state = await this.buildScenes(state);
          // if (!state.scenes) {
          //   console.error(`❌ 章节${chapter.chapterNumber}场景构建失败`);
          //   continue;
          // }

          // 创作章节
          state = await this.writeChapter(state);

        // 提取记忆（在创作后）
        if (this.memoryExtractorAgent && this.tieredMemoryManager && state.currentChapterData) {
          console.log('[Workflow] 提取章节记忆...');
          try {
            await this.memoryExtractorAgent.execute({
              chapter: state.currentChapterData,
              chapterContent: state.chapterContent,
              characters: state.characters
            });
            console.log('[Workflow] 记忆提取完成');
          } catch (error) {
            console.warn('[Workflow] 记忆提取失败:', error);
          }
        }

        // 验证人物关系一致性（在记忆提取后）
        if (this.relationshipValidatorAgent && this.tieredMemoryManager && state.currentChapterData && state.chapterContent) {
          console.log('[Workflow] 验证人物关系一致性...');
          try {
            const validationResult = await this.relationshipValidatorAgent.execute({
              chapter: state.currentChapterData,
              chapterContent: state.chapterContent,
              characters: state.characters
            });

            if (validationResult.success && validationResult.data) {
              const result = validationResult.data as any;
              console.log(`[Workflow] 人物关系验证: ${result.summary.total} 个问题`);

              if (result.summary.critical > 0) {
                console.warn(`⚠️  发现 ${result.summary.critical} 个严重的人物关系问题！`);
                // 保存验证报告
                await this.saveRelationshipValidationReport(state, result);
              } else if (result.summary.total > 0) {
                console.log(`[Workflow] 人物关系验证通过，有 ${result.summary.total} 个轻微问题`);
              } else {
                console.log(`[Workflow] ✓ 人物关系验证完全通过`);
              }
            }
          } catch (error) {
            console.warn('[Workflow] 人物关系验证失败:', error);
          }
        }

        // 章节完成后，更新角色状态
        if (state.chapterContent && this.characterStateTracker && this.characterStateAnalyzer) {
          await this.updateCharacterStates(state);
        }

        // 添加到向量存储
        if (state.chapterContent && this.vectorStore) {
          await this.addToVectorStore(state);
        }

        // 一致性检查（如果启用）
        const consistencyAgent = this.agents.get('consistency');
        if (consistencyAgent && state.chapterContent) {
          await this.runConsistencyCheck(state);
        }
        }
      }

      state.currentStep = 'completed';
      console.log('\n🎉 小说创作完成！\n');

      // 保存元数据
      await this.saveMetadata(state);

      // 保存故事记忆备份
      await this.saveStoryMemory(state);

    } catch (error) {
      console.error('❌ 工作流执行出错:', error instanceof Error ? error.message : '未知错误');
      state.currentStep = 'error';
    }

    return state;
  }

  /**
   * 构建世界观
   */
  public async buildWorldview(state: WorkflowState): Promise<WorkflowState> {
    console.log('📝 步骤 1/5: 构建世界观');

    const worldviewAgent = this.agents.get('worldview');
    if (!worldviewAgent) {
      throw new Error('Worldview agent not found');
    }

    const result = await worldviewAgent.execute({
      novelConfig: state.novelConfig
    });

    if (result.success && result.data) {
      state.worldview = result.data.worldview;
      state.currentStep = 'worldview';

      // 保存世界观文档
      await this.saveWorldview(state, result.data.worldviewText);

      console.log('✓ 世界观构建完成\n');
    } else {
      throw new Error(result.error || '世界观构建失败');
    }

    return state;
  }

  /**
   * 创建角色
   */
  public async createCharacters(state: WorkflowState): Promise<WorkflowState> {
    console.log('👥 步骤 2/5: 创建角色');

    const characterAgent = this.agents.get('character');
    if (!characterAgent) {
      throw new Error('Character agent not found');
    }

    const characterRequests = [
      JSON.stringify(state.novelConfig.protagonist),
      // 可以添加更多角色需求
    ];

    const result = await characterAgent.execute({
      worldview: state.worldview,
      characterRequests
    });

    if (result.success && result.data) {
      state.characters = result.data.characters;
      state.characterGraph = result.data.graph;
      state.currentStep = 'characters';

      // 添加角色到分级记忆系统
      if (this.tieredMemoryManager && state.characters) {
        console.log('[Workflow] 添加角色到分级记忆系统...');
        for (const character of state.characters) {
          this.tieredMemoryManager.upsertCharacter(character);
        }
        await this.tieredMemoryManager.save();
        console.log('[Workflow] 角色已添加到记忆系统');
      }

      // 保存人物关系图
      await this.saveCharacterGraph(state);

      console.log(`✓ 角色创建完成，共 ${state.characters?.length || 0} 个角色\n`);
    } else {
      throw new Error(result.error || '角色创建失败');
    }

    return state;
  }

  /**
   * 规划章节
   */
  public async planChapters(state: WorkflowState): Promise<WorkflowState> {
    console.log('📋 步骤 3/5: 规划章节');

    const chapterAgent = this.agents.get('chapter');
    if (!chapterAgent) {
      throw new Error('Chapter agent not found');
    }

    const targetChapters = Math.ceil(state.novelConfig.targetWordCount / 3000);

    const result = await chapterAgent.execute({
      worldview: state.worldview,
      characters: state.characters,
      targetChapters,
      novelConfig: state.novelConfig
    });

    if (result.success && result.data) {
      state.chapters = result.data.chapters;
      state.currentStep = 'chapters';

      // 保存章节规划
      await this.saveChapterPlan(state);

      console.log(`✓ 章节规划完成，共 ${state.chapters?.length || 0} 章\n`);
    } else {
      throw new Error(result.error || '章节规划失败');
    }

    return state;
  }

  /**
   * 构建场景（已禁用）
   */
  // private async buildScenes(state: WorkflowState): Promise<WorkflowState> {
  //   console.log('🎬 步骤 4/5: 构建场景');

  //   const sceneAgent = this.agents.get('scene');
  //   if (!sceneAgent) {
  //     throw new Error('Scene agent not found');
  //   }

  //   const result = await sceneAgent.execute({
  //     chapter: state.currentChapterData, // 修复: 传递完整的Chapter对象而不是章节号
  //     worldview: state.worldview,
  //     characters: state.characters
  //   });

  //   if (result.success && result.data) {
  //     state.scenes = result.data.scenes;
  //     console.log(`✓ 场景构建完成，共 ${state.scenes?.length || 0} 个场景\n`);
  //   } else {
  //     throw new Error(result.error || '场景构建失败');
  //   }

  //   return state;
  // }

  /**
   * 创作章节
   */
  private async writeChapter(state: WorkflowState): Promise<WorkflowState> {
    console.log('✍️  步骤 5/5: 创作章节');

    // 判断是否使用分块生成
    if (this.chunkedCreativeAgent && state.currentChapterData) {
      console.log('[Workflow] 使用分块生成模式\n');
      return this.writeChapterChunked(state);
    }

    // 使用传统的创作Agent
    const creativeAgent = this.agents.get('creative');
    if (!creativeAgent) {
      throw new Error('Creative agent not found');
    }

    // 将记忆管理器设置到creativeAgent
    if (this.tieredMemoryManager) {
      if ((creativeAgent as any).setMemoryManager) {
        (creativeAgent as any).setMemoryManager(this.tieredMemoryManager);
        console.log('[Workflow] 记忆管理器已设置到 creativeAgent');
      } else {
        console.warn('[Workflow] creativeAgent 没有 setMemoryManager 方法');
      }
    } else {
      console.warn('[Workflow] tieredMemoryManager 未初始化');
    }

    // 获取相关上下文（如果启用向量检索）
    let context = '';
    if (this.vectorStore && state.currentChapter && state.currentChapter > 1) {
      try {
        context = await this.vectorStore.getContextForChapter(state.currentChapter);
        console.log('[Workflow] 已获取相关上下文');
      } catch (error) {
        console.warn('[Workflow] 获取上下文失败:', error);
      }
    }

    const result = await creativeAgent.execute({
      chapter: state.currentChapterData,
      scenes: state.scenes,
      worldview: state.worldview,
      characters: state.characters,
      outputDir: state.outputDir,
      novelConfig: state.novelConfig,
      context // 添加上下文
    });

    if (result.success) {
      state.currentStep = 'writing';
      // 保存章节内容
      if (result.data?.content) {
        state.chapterContent = result.data.content;
      }

      // 提取记忆（生成后）
      if (this.memoryExtractorAgent && this.storyMemoryManager && state.currentChapterData) {
        console.log('[Workflow] 提取章节记忆...');
        try {
          await this.memoryExtractorAgent.execute({
            chapter: state.currentChapterData,
            chapterContent: state.chapterContent,
            characters: state.characters
          });
          console.log('[Workflow] 记忆提取完成');
        } catch (error) {
          console.warn('[Workflow] 记忆提取失败:', error);
        }
      }

      // 验证人物关系一致性（在记忆提取后）
      if (this.relationshipValidatorAgent && this.storyMemoryManager && state.currentChapterData && state.chapterContent) {
        console.log('[Workflow] 验证人物关系一致性...');
        try {
          const validationResult = await this.relationshipValidatorAgent.execute({
            chapter: state.currentChapterData,
            chapterContent: state.chapterContent,
            characters: state.characters
          });

          if (validationResult.success && validationResult.data) {
            const result = validationResult.data as any;
            console.log(`[Workflow] 人物关系验证: ${result.summary.total} 个问题`);

            if (result.summary.critical > 0) {
              console.warn(`⚠️  发现 ${result.summary.critical} 个严重的人物关系问题！`);
              // 保存验证报告
              await this.saveRelationshipValidationReport(state, result);
            } else if (result.summary.total > 0) {
              console.log(`[Workflow] 人物关系验证通过，有 ${result.summary.total} 个轻微问题`);
            } else {
              console.log(`[Workflow] ✓ 人物关系验证完全通过`);
            }
          }
        } catch (error) {
          console.warn('[Workflow] 人物关系验证失败:', error);
        }
      }
    } else {
      console.error(`❌ 章节创作失败: ${result.error}`);
    }

    console.log('');
    return state;
  }

  /**
   * 使用分块生成模式创作章节
   */
  private async writeChapterChunked(state: WorkflowState): Promise<WorkflowState> {
    const chapter = state.currentChapterData!;
    console.log(`\n[分块生成] 章节目标字数: ${chapter.targetWords}`);

    try {
      // 获取相关上下文
      let context = '';
      if (this.vectorStore && state.currentChapter && state.currentChapter > 1) {
        try {
          context = await this.vectorStore.getContextForChapter(state.currentChapter);
          console.log('[Workflow] 已获取相关上下文');
        } catch (error) {
          console.warn('[Workflow] 获取上下文失败:', error);
        }
      }

      // 调用分块生成Agent
      const result = await this.chunkedCreativeAgent!.generateChapter({
        chapter: chapter,
        worldview: state.worldview,
        characters: state.characters,
        scenes: state.scenes,
        context: context,
        outputDir: state.outputDir,
        novelConfig: state.novelConfig
      });

      if (result.success) {
        state.currentStep = 'writing';
        if (result.data?.content) {
          state.chapterContent = result.data.content;
          console.log(`\n[分块生成] 章节创作完成，总字数: ${result.data.content.length}`);
        }

      // 提取记忆（生成后）
      if (this.memoryExtractorAgent && this.tieredMemoryManager) {
        console.log('[Workflow] 提取章节记忆...');
        try {
          await this.memoryExtractorAgent.execute({
            chapter: chapter,
            chapterContent: state.chapterContent,
            characters: state.characters
          });
          console.log('[Workflow] 记忆提取完成');
        } catch (error) {
          console.warn('[Workflow] 记忆提取失败:', error);
        }
      }
      } else {
        console.error(`❌ 分块生成失败: ${result.error}`);
      }

    } catch (error) {
      console.error('[分块生成] 发生错误:', error instanceof Error ? error.message : '未知错误');
      throw error;
    }

    console.log('');
    return state;
  }

  /**
   * 更新角色状态
   */
  private async updateCharacterStates(state: WorkflowState): Promise<void> {
    if (!this.characterStateTracker || !this.characterStateAnalyzer) {
      return;
    }

    console.log('[Workflow] 更新角色状态...');

    try {
      const chapterNum = state.currentChapter || 1;
      const chapter = state.chapters?.[chapterNum - 1];
      const title = chapter?.title || `第${chapterNum}章`;

      // 转换角色数据格式
      const characterDescriptions = state.characters!.map(char => ({
        name: char.name,
        description: char.background || char.name
      }));

      // 分析章节中的角色状态变化
      const analysis = await this.characterStateAnalyzer!.analyzeChapter(
        chapterNum,
        title,
        state.chapterContent!,
        characterDescriptions
      );

      // 更新状态
      await this.characterStateTracker.updateState(chapterNum, analysis.characters);

      console.log(`[Workflow] 角色状态已更新: ${Object.keys(analysis.characters).length} 个角色`);
    } catch (error) {
      console.warn('[Workflow] 更新角色状态失败:', error);
    }
  }

  /**
   * 添加到向量存储
   */
  private async addToVectorStore(state: WorkflowState): Promise<void> {
    if (!this.vectorStore) {
      return;
    }

    console.log('[Workflow] 添加到向量存储...');

    try {
      const chapterNum = state.currentChapter || 1;
      const chapter = state.chapters?.[chapterNum - 1];
      const title = chapter?.title || `第${chapterNum}章`;

      await this.vectorStore.addChapter(chapterNum, title, state.chapterContent!);
      console.log('[Workflow] 已添加到向量存储');
    } catch (error) {
      console.warn('[Workflow] 添加到向量存储失败:', error);
    }
  }

  /**
   * 运行一致性检查
   */
  private async runConsistencyCheck(state: WorkflowState): Promise<void> {
    const consistencyAgent = this.agents.get('consistency');
    if (!consistencyAgent) {
      return;
    }

    console.log('[Workflow] 运行一致性检查...');

    try {
      const result = await consistencyAgent.execute({
        state,
        chapterContent: state.chapterContent,
        worldview: state.worldview,
        characters: state.characters,
        currentChapter: state.currentChapter
      });

      if (result.data && typeof result.data === 'object' && 'passed' in result.data) {
        const checkResult = result.data as any;
        
        console.log(`[Workflow] 一致性检查完成: ${checkResult.summary.total} 个问题`);
        
        if (checkResult.summary.critical > 0) {
          console.warn(`⚠️  发现 ${checkResult.summary.critical} 个严重问题！`);
        }
        
        // 保存一致性检查报告
        await this.saveConsistencyReport(state, checkResult);
      }
    } catch (error) {
      console.warn('[Workflow] 一致性检查失败:', error);
    }
  }

  /**
   * 保存一致性检查报告
   */
  private async saveConsistencyReport(state: WorkflowState, result: any): Promise<void> {
    try {
      const dir = path.join(state.outputDir, state.novelConfig.name);
      const chapterNum = state.currentChapter || 1;

      // JSON报告
      const jsonPath = path.join(dir, `consistency_check_ch${chapterNum}.json`);
      await fs.writeFile(jsonPath, JSON.stringify(result, null, 2), 'utf-8');

      // Markdown报告
      const mdPath = path.join(dir, `consistency_check_ch${chapterNum}.md`);
      const mdContent = this.generateConsistencyReportMarkdown(result);
      await fs.writeFile(mdPath, mdContent, 'utf-8');

      console.log(`[Workflow] 一致性检查报告已保存`);
    } catch (error) {
      console.warn('[Workflow] 保存一致性检查报告失败:', error);
    }
  }

  /**
   * 保存人物关系验证报告
   */
  private async saveRelationshipValidationReport(state: WorkflowState, result: any): Promise<void> {
    try {
      const dir = path.join(state.outputDir, state.novelConfig.name);
      const chapterNum = state.currentChapter || 1;

      // JSON报告
      const jsonPath = path.join(dir, `relationship_validation_ch${chapterNum}.json`);
      await fs.writeFile(jsonPath, JSON.stringify(result, null, 2), 'utf-8');

      // Markdown报告
      const mdPath = path.join(dir, `relationship_validation_ch${chapterNum}.md`);
      const mdContent = this.generateRelationshipValidationReportMarkdown(state, result);
      await fs.writeFile(mdPath, mdContent, 'utf-8');

      console.log(`[Workflow] 人物关系验证报告已保存`);
    } catch (error) {
      console.warn('[Workflow] 保存人物关系验证报告失败:', error);
    }
  }

  /**
   * 生成人物关系验证Markdown报告
   */
  private generateRelationshipValidationReportMarkdown(state: WorkflowState, result: any): string {
    let content = '# 人物关系验证报告\n\n';
    content += `章节: 第${state.currentChapter || 1}章\n\n`;
    content += `检查时间: ${new Date().toLocaleString('zh-CN')}\n\n`;
    content += `结果: ${result.passed ? '✅ 通过' : '❌ 未通过'}\n\n`;

    content += '## 问题统计\n\n';
    content += `- 总计: ${result.summary.total}\n`;
    content += `- 严重: ${result.summary.critical}\n`;
    content += `- 重要: ${result.summary.major}\n`;
    content += `- 轻微: ${result.summary.minor}\n\n`;

    if (result.violations.length > 0) {
      content += '## 详细问题\n\n';

      for (const violation of result.violations) {
        const severityIcon = {
          critical: '🔴',
          major: '🟡',
          minor: '🟢'
        }[violation.severity];

        const typeText = {
          contradiction: '矛盾',
          inconsistency: '不一致',
          ambiguity: '模糊'
        }[violation.type];

        content += `### ${severityIcon} ${typeText}\n\n`;
        content += `**严重程度**: ${violation.severity}\n\n`;
        content += `**涉及角色**: ${violation.character1} ↔ ${violation.character2}\n\n`;
        content += `**预期关系**: ${violation.expectedRelation}\n\n`;
        content += `**问题描述**: ${violation.description}\n\n`;

        if (violation.foundContent) {
          content += `**相关内容**: ${violation.foundContent}\n\n`;
        }

        content += '---\n\n';
      }
    } else {
      content += '## ✅ 未发现问题\n\n';
      content += '本章的人物关系完全符合既有设定。\n\n';
    }

    return content;
  }

  /**
   * 生成一致性检查Markdown报告
   */
  private generateConsistencyReportMarkdown(result: any): string {
    let content = '# 一致性检查报告\n\n';
    content += `章节: 第${result.chapter}章\n\n`;
    content += `检查时间: ${new Date().toLocaleString('zh-CN')}\n\n`;
    content += `结果: ${result.passed ? '✅ 通过' : '❌ 未通过'}\n\n`;
    
    content += '## 问题统计\n\n';
    content += `- 总计: ${result.summary.total}\n`;
    content += `- 严重: ${result.summary.critical}\n`;
    content += `- 重要: ${result.summary.major}\n`;
    content += `- 轻微: ${result.summary.minor}\n\n`;
    
    if (result.issues.length > 0) {
      content += '## 详细问题\n\n';
      
      for (const issue of result.issues) {
        const severityIcon = {
          critical: '🔴',
          major: '🟡',
          minor: '🟢'
        }[issue.severity];
        
        content += `### ${severityIcon} ${issue.type.toUpperCase()}\n\n`;
        content += `**严重程度**: ${issue.severity}\n\n`;
        content += `**描述**: ${issue.description}\n\n`;
        
        if (issue.location) {
          content += `**位置**: ${issue.location}\n\n`;
        }
        
        if (issue.suggestion) {
          content += `**建议**: ${issue.suggestion}\n\n`;
        }
        
        content += '---\n\n';
      }
    } else {
      content += '## ✅ 未发现问题\n\n';
      content += '本章内容符合一致性要求。\n\n';
    }
    
    return content;
  }

  /**
   * 保存世界观文档
   */
  private async saveWorldview(state: WorkflowState, content: string): Promise<void> {
    const dir = path.join(state.outputDir, state.novelConfig.name);
    await fs.mkdir(dir, { recursive: true });

    const filePath = path.join(dir, '世界观.md');
    await fs.writeFile(filePath, content, 'utf-8');
  }

  /**
   * 公开方法：保存世界观文档
   */
  async saveWorldviewDoc(state: WorkflowState): Promise<void> {
    const content = this.formatWorldviewOutput(state.worldview!);
    await this.saveWorldview(state, content);
    console.log('[Workflow] 世界观文档已保存');
  }

  /**
   * 公开方法：保存角色文档
   */
  async saveCharactersDoc(state: WorkflowState): Promise<void> {
    const content = this.formatCharactersOutput(state.characters!);
    await this.saveCharacters(state);
    await this.saveCharacterGraph(state);
    console.log('[Workflow] 角色文档已保存');
  }

  /**
   * 保存章节
   */
  async saveChapter(state: WorkflowState): Promise<void> {
    if (!state.chapterContent || !state.currentChapterData) return;

    const dir = path.join(state.outputDir, state.novelConfig.name);
    await fs.mkdir(dir, { recursive: true });

    const fileName = `${state.currentChapterData.chapterNumber.toString().padStart(2, '0')}_${state.currentChapterData.title}.md`;
    const filePath = path.join(dir, fileName);

    await fs.writeFile(filePath, state.chapterContent, 'utf-8');
    console.log(`[Workflow] 章节已保存: ${fileName}`);
  }

  /**
   * 格式化世界观输出
   */
  private formatWorldviewOutput(worldview: Worldview): string {
    let content = '# 世界观设定\n\n';

    for (const [key, value] of Object.entries(worldview)) {
      if (key === '_metadata') continue;

      content += `## ${key}\n\n`;

      if (typeof value === 'string') {
        content += `${value}\n\n`;
      } else if (Array.isArray(value)) {
        content += value.map(v => `- ${v}`).join('\n');
        content += '\n\n';
      } else if (typeof value === 'object' && value !== null) {
        for (const [subKey, subValue] of Object.entries(value)) {
          content += `**${subKey}**: ${subValue}\n`;
        }
        content += '\n';
      }
    }

    return content;
  }

  /**
   * 格式化角色输出
   */
  private formatCharactersOutput(characters: Character[]): string {
    let content = '# 角色设定\n\n';

    for (const char of characters) {
      content += `## ${char.name}\n\n`;
      content += `**角色**: ${char.role || '未知'}\n`;
      content += `**年龄**: ${char.age || '未知'}\n`;
      content += `**性格**: ${Array.isArray(char.personality) ? char.personality.join(', ') : char.personality}\n`;
      if (char.background) {
        content += `**背景**: ${char.background}\n`;
      }
      if (char.abilities && char.abilities.length > 0) {
        content += `**能力**: ${char.abilities.join(', ')}\n`;
      }
      content += '\n';
    }

    return content;
  }

  /**
   * 保存角色列表
   */
  private async saveCharacters(state: WorkflowState): Promise<void> {
    if (!state.characters) return;

    const dir = path.join(state.outputDir, state.novelConfig.name);
    await fs.mkdir(dir, { recursive: true });

    const filePath = path.join(dir, '角色列表.md');
    const content = this.formatCharactersOutput(state.characters);

    await fs.writeFile(filePath, content, 'utf-8');
  }

  /**
   * 保存人物关系图
   */
  private async saveCharacterGraph(state: WorkflowState): Promise<void> {
    if (!state.characterGraph) return;

    const dir = path.join(state.outputDir, state.novelConfig.name);
    const filePath = path.join(dir, '人物关系.md');

    const content = state.characterGraph.exportMarkdown();
    await fs.writeFile(filePath, content, 'utf-8');
  }

  /**
   * 保存章节规划
   */
  private async saveChapterPlan(state: WorkflowState): Promise<void> {
    if (!state.chapters) return;

    const dir = path.join(state.outputDir, state.novelConfig.name);
    const filePath = path.join(dir, '章节规划.md');

    let content = '# 章节规划\n\n';
    for (const chapter of state.chapters) {
      content += `## 第${chapter.chapterNumber}章: ${chapter.title}\n\n`;
      content += `**简介**: ${chapter.summary}\n\n`;
      content += `**目标字数**: ${chapter.targetWords}\n\n`;
      content += `**概要**: ${chapter.outline}\n\n`;
      content += `**场景**: ${chapter.scenes.join(', ') || '无'}\n\n`;
      content += `**出场角色**: ${chapter.characters.join(', ') || '无'}\n\n`;
      content += '---\n\n';
    }

    await fs.writeFile(filePath, content, 'utf-8');
  }

  /**
   * 保存元数据
   */
  private async saveMetadata(state: WorkflowState): Promise<void> {
    const dir = path.join(state.outputDir, state.novelConfig.name);
    const filePath = path.join(dir, 'metadata.json');

    const metadata = {
      novelConfig: state.novelConfig,
      worldview: state.worldview,
      chapters: state.chapters,
      status: state.currentStep,
      createdAt: new Date().toISOString()
    };

    await fs.writeFile(filePath, JSON.stringify(metadata, null, 2), 'utf-8');
  }

  /**
   * 保存故事记忆（额外备份）
   */
  private async saveStoryMemory(state: WorkflowState): Promise<void> {
    if (!this.storyMemoryManager) {
      return;
    }

    try {
      const dir = path.join(state.outputDir, state.novelConfig.name);
      const filePath = path.join(dir, 'story_memory_backup.json');

      const memory = {
        characters: this.storyMemoryManager.getAllCharacters(),
        chapters: this.storyMemoryManager.getAllSummaries(),
        unresolved: this.storyMemoryManager.getUnresolvedForeshadowings(),
        exportedAt: new Date().toISOString()
      };

      await fs.writeFile(filePath, JSON.stringify(memory, null, 2), 'utf-8');
      console.log('[Workflow] 故事记忆备份已保存');
    } catch (error) {
      console.warn('[Workflow] 保存故事记忆备份失败:', error);
    }
  }

  /**
   * 继续创作小说
   */
  async resume(options: ResumeOptions): Promise<WorkflowState> {
    const outputDir = path.join(process.cwd(), 'output/novels');
    const resumer = new NovelResumer(outputDir);

    console.log('\n📖 继续创作模式');

    // 恢复创作数据
    const resumeData = await resumer.resume(options);

    // 构建工作流状态
    let workflowState: WorkflowState = {
      novelConfig: resumeData.novelConfig,
      worldview: resumeData.worldview,
      characters: resumeData.characters,
      chapters: resumeData.chapters,
      outputDir,
      currentStep: 'resuming',
      storyMemoryManager: undefined
    };

    // 确定起始章节
    const startChapter = options.fromChapter || await resumer.getNextChapter(options.novelName);

    console.log(`\n  ✓ 从第 ${startChapter} 章开始创作`);
    console.log(`  ✓ 已跳过 ${resumeData.completedChapters.length} 个已完成章节\n`);

    // 初始化辅助服务
    await this.initialize(outputDir, resumeData.novelConfig.name);

    // 加载故事记忆
    if (this.storyMemoryManager && resumeData.storyMemory) {
      await this.loadStoryMemoryToManager(resumeData.storyMemory);
    }

    // 如果没有世界观，生成世界观
    if (!resumeData.worldview) {
      console.log('\n📝 生成世界观...');
      workflowState = await this.buildWorldview(workflowState);
      if (!workflowState.worldview) {
        console.error('❌ 世界观构建失败');
        return workflowState;
      }
    }

    // 如果没有角色，生成角色
    if (!resumeData.characters) {
      console.log('\n👥 生成角色...');
      workflowState = await this.createCharacters(workflowState);
      if (!workflowState.characters) {
        console.error('❌ 角色创建失败');
        return workflowState;
      }
    }

    // 如果没有章节规划，生成章节规划
    if (!resumeData.chapters) {
      console.log('\n📋 生成章节规划...');
      workflowState = await this.planChapters(workflowState);
      if (!workflowState.chapters) {
        console.error('❌ 章节规划失败');
        return workflowState;
      }
    }

    // 从指定章节开始创作
    const chapters = workflowState.chapters || [];
    for (const chapter of chapters) {
      if (chapter.chapterNumber < startChapter) {
        console.log(`⊘ 跳过第 ${chapter.chapterNumber} 章（已完成）`);
        continue;
      }

      workflowState.currentChapterData = chapter;
      workflowState.currentChapter = chapter.chapterNumber;
      console.log(`\n========== 章节 ${chapter.chapterNumber}: ${chapter.title} ==========`);

      // 构建场景（已禁用）
      // workflowState = await this.buildScenes(workflowState);
      // if (!workflowState.scenes) {
      //   console.error(`❌ 章节${chapter.chapterNumber}场景构建失败`);
      //   continue;
      // }

      // 创作章节
      workflowState = await this.writeChapter(workflowState);

      // 章节完成后，更新角色状态
      if (workflowState.chapterContent && this.characterStateTracker && this.characterStateAnalyzer) {
        await this.updateCharacterStates(workflowState);
      }

      // 添加到向量存储
      if (workflowState.chapterContent && this.vectorStore) {
        await this.addToVectorStore(workflowState);
      }

      // 一致性检查（如果启用）
      const consistencyAgent = this.agents.get('consistency');
      if (consistencyAgent && workflowState.chapterContent) {
        await this.runConsistencyCheck(workflowState);
      }
    }

    workflowState.currentStep = 'completed';
    console.log('\n🎉 继续创作完成！\n');

    // 保存元数据
    await this.saveMetadata(workflowState);

    // 保存故事记忆备份
    await this.saveStoryMemory(workflowState);

    // 清理资源
    await this.cleanup();

    return workflowState;
  }

  /**
   * 将故事记忆加载到管理器
   */
  private async loadStoryMemoryToManager(memory: StoryMemory): Promise<void> {
    if (!this.storyMemoryManager) {
      return;
    }

    try {
      // 加载章节摘要
      for (const [chapterNum] of Object.entries(memory.chapters)) {
        // storyMemoryManager 的内部存储格式可能不同
        // 这里需要根据实际实现调整
        console.log(`[Workflow] 加载章节 ${chapterNum} 的记忆`);
      }

      // 加载角色信息
      for (const [charName] of Object.entries(memory.characters)) {
        console.log(`[Workflow] 加载角色 ${charName} 的记忆`);
      }

      console.log('[Workflow] 故事记忆加载完成');
    } catch (error) {
      console.warn('[Workflow] 加载故事记忆失败:', error);
    }
  }

  /**
   * 规划分卷
   */
  public async planArcs(state: WorkflowState): Promise<WorkflowState> {
    console.log('📋 步骤 2.5: 规划分卷');

    // 检查是否已存在 novel_outline.json
    const novelDir = path.join(state.outputDir, state.novelConfig.name);
    const outlinePath = path.join(novelDir, 'novel_outline.json');

    try {
      const outlineExists = await fs.access(outlinePath).then(() => true).catch(() => false);
      if (outlineExists) {
        console.log('[Workflow] 检测到已存在的 novel_outline.json，直接加载...');
        const outlineContent = await fs.readFile(outlinePath, 'utf-8');
        const outline = JSON.parse(outlineContent);

        if (outline.arcs && outline.arcs.length > 0) {
          state.arcs = outline.arcs;
          state.arcOutline = outline;
          state.currentStep = 'arcs_planned';

          console.log(`✓ 已加载现有分卷规划，共 ${state.arcs.length} 卷\n`);

          // 打印分卷概要
          state.arcs.forEach((arc, index) => {
            console.log(`  卷 ${index + 1}: ${arc.title}`);
            console.log(`    核心冲突: ${arc.summary}`);
            console.log(`    目标章节: ${arc.targetChapters} 章`);
          });
          console.log();

          return state;
        }
      }
    } catch (error) {
      console.warn('[Workflow] 加载现有 novel_outline.json 失败，将重新生成:', error);
    }

    // 不存在或加载失败，则重新生成
    if (!this.arcPlannerAgent) {
      throw new Error('ArcPlannerAgent not initialized');
    }

    const result = await this.arcPlannerAgent.execute({
      novelConfig: state.novelConfig,
      arcStrategy: 'by_plot' // 可配置
    });

    if (result.success && result.data && result.data.outline && result.data.outline.arcs) {
      state.arcs = result.data.outline.arcs;
      state.arcOutline = result.data.outline;
      state.currentStep = 'arcs_planned';

      // 保存大纲
      await this.saveNovelOutline(state);

      console.log(`✓ 分卷规划完成，共 ${state.arcs.length} 卷\n`);

      // 打印分卷概要
      state.arcs.forEach((arc, index) => {
        console.log(`  卷 ${index + 1}: ${arc.title}`);
        console.log(`    核心冲突: ${arc.summary}`);
        console.log(`    目标章节: ${arc.targetChapters} 章`);
      });
      console.log();
    } else {
      throw new Error(result.error || '分卷规划返回数据格式不正确');
    }

    return state;
  }

  /**
   * 处理单个卷
   */
  private async processArc(state: WorkflowState, arc: NovelArc, completedChapters: number[] = []): Promise<WorkflowState> {
    console.log(`\n📚 ========== 卷 ${arc.arcNumber}: ${arc.title} ==========`);
    console.log(`  核心冲突: ${arc.summary}`);
    console.log(`  目标章节: ${arc.targetChapters} 章 (${arc.targetWords} 字)`);

    state.currentArc = arc;

    // 如果没有章节规划，为当前卷生成章节
    if (!state.chapters) {
      await this.planChaptersForArc(state, arc);
    }

    // 获取卷内的章节
    const arcChapters = state.chapters?.filter(
      c => c.chapterNumber >= arc.startChapter &&
           c.chapterNumber <= (arc.endChapter || arc.startChapter + arc.targetChapters - 1)
    ) || [];

    console.log(`\n  卷内章节: ${arcChapters.length} 章`);

    // 生成卷内章节
    for (const chapter of arcChapters) {
      // 跳过已完成的章节
      if (completedChapters.includes(chapter.chapterNumber)) {
        console.log(`\n⊘ 跳过章节 ${chapter.chapterNumber}: ${chapter.title}（已完成）\n`);
        continue;
      }

          state.currentChapterData = chapter;
          state.currentChapter = chapter.chapterNumber;
          console.log(`\n--- 章节 ${chapter.chapterNumber}/${arc.endChapter || arc.targetChapters} ---`);

          // 构建场景（已禁用）
          // state = await this.buildScenes(state);
          // if (!state.scenes) {
          //   console.error(`❌ 章节${chapter.chapterNumber}场景构建失败`);
          //   continue;
          // }

          // 创作章节
          state = await this.writeChapter(state);

      // 检查是否达到里程碑
      await this.checkMilestones(state, arc, chapter);

      // 提取记忆（在创作后）
      if (this.memoryExtractorAgent && this.tieredMemoryManager && state.currentChapterData) {
        console.log('[Workflow] 提取章节记忆...');
        try {
          await this.memoryExtractorAgent.execute({
            chapter: state.currentChapterData,
            chapterContent: state.chapterContent,
            characters: state.characters
          });
          console.log('[Workflow] 记忆提取完成');
        } catch (error) {
          console.warn('[Workflow] 记忆提取失败:', error);
        }
      }

      // 验证人物关系一致性（在记忆提取后）
      if (this.relationshipValidatorAgent && this.tieredMemoryManager && state.currentChapterData && state.chapterContent) {
        console.log('[Workflow] 验证人物关系一致性...');
        try {
          const validationResult = await this.relationshipValidatorAgent.execute({
            chapter: state.currentChapterData,
            chapterContent: state.chapterContent,
            characters: state.characters
          });

          if (validationResult.success && validationResult.data) {
            const result = validationResult.data as any;
            console.log(`[Workflow] 人物关系验证: ${result.summary.total} 个问题`);

            if (result.summary.critical > 0) {
              console.warn(`⚠️  发现 ${result.summary.critical} 个严重的人物关系问题！`);
              await this.saveRelationshipValidationReport(state, result);
            } else if (result.summary.total > 0) {
              console.log(`[Workflow] 人物关系验证通过，有 ${result.summary.total} 个轻微问题`);
            } else {
              console.log(`[Workflow] ✓ 人物关系验证完全通过`);
            }
          }
        } catch (error) {
          console.warn('[Workflow] 人物关系验证失败:', error);
        }
      }

      // 章节完成后，更新角色状态
      if (state.chapterContent && this.characterStateTracker && this.characterStateAnalyzer) {
        await this.updateCharacterStates(state);
      }

      // 添加到向量存储
      if (state.chapterContent && this.vectorStore) {
        await this.addToVectorStore(state);
      }

      // 一致性检查（如果启用）
      const consistencyAgent = this.agents.get('consistency');
      if (consistencyAgent && state.chapterContent) {
        await this.runConsistencyCheck(state);
      }
    }

    // 卷完成：压缩记忆（如果使用分级记忆）
    if (this.tieredMemoryManager) {
      console.log(`[Workflow] 卷 ${arc.arcNumber} 完成，记忆已自动管理`);
    }

    arc.status = 'completed';
    arc.completedAt = new Date();

    console.log(`\n✓ 卷 ${arc.arcNumber}: ${arc.title} 完成\n`);

    return state;
  }

  /**
   * 为当前卷规划章节
   */
  public async planChaptersForArc(state: WorkflowState, arc: NovelArc): Promise<WorkflowState> {
    const chapterAgent = this.agents.get('chapter');
    if (!chapterAgent) {
      throw new Error('Chapter agent not found');
    }

    console.log(`\n📋 为第 ${arc.arcNumber} 卷规划 ${arc.targetChapters} 章内容...`);

    const result = await chapterAgent.execute({
      worldview: state.worldview,
      characters: state.characters,
      targetChapters: arc.targetChapters,
      novelConfig: state.novelConfig,
      arcContext: {
        arcNumber: arc.arcNumber,
        arcTitle: arc.title,
        arcSummary: arc.summary,
        mainStoryline: arc.mainStoryline
      }
    });

    if (result.success && result.data) {
      // 如果是第一次规划，初始化 chapters 数组
      if (!state.chapters) {
        state.chapters = [];
      }

      // 调整章节号
      const startChapter = arc.startChapter;
      const newChapters = result.data.chapters.map((ch: Chapter, index: number) => ({
        ...ch,
        chapterNumber: startChapter + index
      }));

      state.chapters = [...state.chapters, ...newChapters];
      console.log(`✓ 第 ${arc.arcNumber} 卷章节规划完成，共 ${newChapters.length} 章\n`);
    } else {
      throw new Error(result.error || '章节规划失败');
    }

    return state;
  }

  /**
   * 检查里程碑
   */
  private async checkMilestones(state: WorkflowState, arc: NovelArc, chapter: Chapter): Promise<void> {
    const milestone = arc.milestones.find(m => m.chapter === chapter.chapterNumber);
    if (milestone && !milestone.completed) {
      console.log(`🎯 [里程碑] ${milestone.event}`);
      milestone.completed = true;
      await this.saveNovelOutline(state);
    }
  }

  /**
   * 保存全局大纲
   */
  private async saveNovelOutline(state: WorkflowState): Promise<void> {
    if (!state.arcOutline) return;

    const dir = path.join(state.outputDir, state.novelConfig.name);
    const filePath = path.join(dir, 'novel_outline.json');

    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(state.arcOutline, null, 2), 'utf-8');

    console.log('[Workflow] 全局大纲已保存');
  }

  /**
   * 扫描已完成的章节
   */
  private async scanCompletedChapters(state: WorkflowState): Promise<number[]> {
    const completed: number[] = [];
    const novelDir = path.join(state.outputDir, state.novelConfig.name);

    try {
      const files = await fs.readdir(novelDir);

      for (const file of files) {
        // 匹配章节文件格式: NN_标题.md 或 N_标题.md
        const match = file.match(/^(\d{1,2})_.+\.md$/);
        if (match) {
          const chapterNumber = parseInt(match[1], 10);
          completed.push(chapterNumber);
        }
      }

      // 去重并排序
      return [...new Set(completed)].sort((a, b) => a - b);
    } catch (error) {
      console.warn('[Workflow] 无法扫描章节目录:', error);
      return [];
    }
  }
}
