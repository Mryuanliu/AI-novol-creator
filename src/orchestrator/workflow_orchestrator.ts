// src/orchestrator/workflow_orchestrator.ts
import { BaseAgent } from '../agents/base';
import { NovelConfig, Worldview, Character, Chapter, Scene } from '../models/novel';
import { NovelArc, NovelOutline } from '../models/arc';
import { VectorStore } from '../knowledge/vector_store';
import { CharacterStateTracker } from '../knowledge/character_state';
import { CharacterStateAnalyzer } from '../knowledge/character_state_analyzer';
import { ChunkedCreativeAgent } from '../generators/chunked_creative';
import { ProgressTracker } from '../progress/progress_tracker';
import { StoryMemoryManager } from '../memory/story_memory';
import { TieredMemoryManager } from '../memory/tiered_memory';
import { MemoryExtractorAgent } from '../agents/memory_extractor';
import { RelationshipValidatorAgent } from '../agents/relationship_validator';
import { ArcPlannerAgent } from '../agents/arc_planner';
import { ContextSelector } from '../utils/token_optimizer';
import { PlanningService } from './services/planning_service';
import { WritingService } from './services/writing_service';
import { StateManagementService } from './services/state_management_service';
import { ArcManagementService } from './services/arc_management_service';
import { 
  NovelError, 
  ErrorHandler, 
  ErrorFactory 
} from '../errors/novel_errors';
import { getLLMConfig, loadConfig } from '../utils/config';
import path from 'path';
import * as fs from 'fs';

export interface WorkflowState {
  novelConfig: NovelConfig;
  worldview?: Worldview;
  characters?: Character[];
  characterGraph?: any;
  chapters?: Chapter[];
  arcs?: NovelArc[];
  arcOutline?: NovelOutline;
  scenes?: Scene[];
  currentStep: string;
  chapterContent?: string;
  chapterPlans?: Chapter[];
  currentChapter?: number;
  currentChapterData?: Chapter;
  currentArc?: NovelArc;
  newCharacters?: string[];
  userConfirmed?: boolean;
  outputDir: string;
  vectorStore?: VectorStore;
  characterStateTracker?: CharacterStateTracker;
  storyMemoryManager?: StoryMemoryManager;
  tieredMemoryManager?: TieredMemoryManager;
}

export interface ResumeOptions {
  novelName: string;
  chapter?: number;
  regenerate?: boolean;
  continueFrom?: 'plan' | 'write';
}

/**
 * 主工作流协调器 - 负责协调各个服务模块
 */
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
  private tieredMemoryManager?: TieredMemoryManager;
  private memoryExtractorAgent?: MemoryExtractorAgent;
  private relationshipValidatorAgent?: RelationshipValidatorAgent;
  private arcPlannerAgent?: ArcPlannerAgent;
  private contextSelector?: ContextSelector;
  
  // 服务模块
  private planningService: PlanningService;
  private writingService: WritingService;
  private stateManagementService: StateManagementService;
  private arcManagementService: ArcManagementService;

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
      this.arcPlannerAgent = arcAgent as ArcPlannerAgent;
      console.log('[Workflow] 分卷规划 Agent 已加载');
    }
    
    // 初始化服务模块
    this.planningService = new PlanningService(this);
    this.writingService = new WritingService(this);
    this.stateManagementService = new StateManagementService(this);
    this.arcManagementService = new ArcManagementService(this);
  }

  // 服务访问器
  getPlanningService(): PlanningService {
    return this.planningService;
  }

  getWritingService(): WritingService {
    return this.writingService;
  }

  getStateManagementService(): StateManagementService {
    return this.stateManagementService;
  }

  getArcManagementService(): ArcManagementService {
    return this.arcManagementService;
  }

  // 内部组件访问器（供服务模块使用）
  getAgents(): Map<string, BaseAgent> {
    return this.agents;
  }

  getVectorStore(): VectorStore | undefined {
    return this.vectorStore;
  }

  setVectorStore(vectorStore: VectorStore): void {
    this.vectorStore = vectorStore;
  }

  getCharacterStateTracker(): CharacterStateTracker | undefined {
    return this.characterStateTracker;
  }

  setCharacterStateTracker(tracker: CharacterStateTracker): void {
    this.characterStateTracker = tracker;
  }

  getCharacterStateAnalyzer(): CharacterStateAnalyzer | undefined {
    return this.characterStateAnalyzer;
  }

  setCharacterStateAnalyzer(analyzer: CharacterStateAnalyzer): void {
    this.characterStateAnalyzer = analyzer;
  }

  getChunkedCreativeAgent(): ChunkedCreativeAgent | undefined {
    return this.chunkedCreativeAgent;
  }

  setChunkedCreativeAgent(agent: ChunkedCreativeAgent): void {
    this.chunkedCreativeAgent = agent;
  }

  getProgressTracker(): ProgressTracker | undefined {
    return this.progressTracker;
  }

  setProgressTracker(tracker: ProgressTracker): void {
    this.progressTracker = tracker;
  }

  getStoryMemoryManager(): StoryMemoryManager | undefined {
    return this.storyMemoryManager;
  }

  setStoryMemoryManager(manager: StoryMemoryManager): void {
    this.storyMemoryManager = manager;
  }

  getTieredMemoryManager(): TieredMemoryManager | undefined {
    return this.tieredMemoryManager;
  }

  setTieredMemoryManager(manager: TieredMemoryManager): void {
    this.tieredMemoryManager = manager;
  }

  getMemoryExtractorAgent(): MemoryExtractorAgent | undefined {
    return this.memoryExtractorAgent;
  }

  setMemoryExtractorAgent(agent: MemoryExtractorAgent): void {
    this.memoryExtractorAgent = agent;
  }

  getRelationshipValidatorAgent(): RelationshipValidatorAgent | undefined {
    return this.relationshipValidatorAgent;
  }

  setRelationshipValidatorAgent(agent: RelationshipValidatorAgent): void {
    this.relationshipValidatorAgent = agent;
  }

  getArcPlannerAgent(): ArcPlannerAgent | undefined {
    return this.arcPlannerAgent;
  }

  getContextSelector(): ContextSelector | undefined {
    return this.contextSelector;
  }

  setContextSelector(selector: ContextSelector): void {
    this.contextSelector = selector;
  }

  getLLMConfig(): any {
    return this.llmConfig;
  }

  getConfig(): any {
    return this.config;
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
        const { VectorStore } = await import('../knowledge/vector_store');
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
      const { CharacterStateTracker } = await import('../knowledge/character_state');
      this.characterStateTracker = new CharacterStateTracker(dataDir, novelName);
      await this.characterStateTracker.initialize();
      console.log('[Workflow] 角色状态追踪已初始化');
    } catch (error) {
      console.warn('[Workflow] 角色状态追踪初始化失败:', error);
    }

    // 初始化角色状态分析器
    try {
      const { CharacterStateAnalyzer } = await import('../knowledge/character_state_analyzer');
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
        const { TieredMemoryManager } = await import('../memory/tiered_memory');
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
        const { MemoryExtractorAgent } = await import('../agents/memory_extractor');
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
        const { RelationshipValidatorAgent } = await import('../agents/relationship_validator');
        this.relationshipValidatorAgent = new RelationshipValidatorAgent(this.tieredMemoryManager, llmClient);
        console.log('[Workflow] ✅ 人物关系验证Agent已初始化');
      }
    } catch (error) {
      console.warn('[Workflow] ⚠️ 记忆提取Agent初始化失败:', error);
    }

    // 初始化分卷规划 Agent（如果启用）
    if (config.arc_structure?.enabled) {
      try {
        const { ArcPlannerAgent } = await import('../agents/arc_planner');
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
        const { ContextSelector } = await import('../utils/token_optimizer');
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
        const { ChunkedCreativeAgent } = await import('../generators/chunked_creative');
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
        const { CheckpointManager } = await import('../progress/checkpoint_manager');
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
      state = await this.buildWorldview(state);
      if (!state.worldview) {
        console.error('❌ 世界观构建失败');
        return state;
      }

      state = await this.createCharacters(state);
      if (!state.characters) {
        console.error('❌ 角色创建失败');
        return state;
      }

      if (this.arcPlannerAgent) {
        try {
          state = await this.planArcs(state);
        } catch (error) {
          console.warn('⚠️  分卷规划失败:', error instanceof Error ? error.message : error);
          console.log('📋 降级到传统章节规划模式...');
          state.arcs = [];
        }
      }

      if (!state.arcs || state.arcs.length === 0) {
        state = await this.planChapters(state);
        if (!state.chapters) {
          console.error('❌ 章节规划失败');
          return state;
        }
      } else {
        for (const arc of state.arcs) {
          if (!state.chapters) {
            state.chapters = [];
          }
          await this.planChaptersForArc(state, arc);
        }
      }

      state.currentStep = 'planned';
      console.log('\n✓ 规划生成完成！\n');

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

      const completedChapters = await this.scanCompletedChapters(state);
      
      if (completedChapters.length > 0) {
        console.log(`\n检测到已完成的 ${completedChapters.length} 个章节，将跳过这些章节\n`);
      }

      if (state.arcs && state.arcs.length > 0) {
        for (const arc of state.arcs) {
          state = await this.processArc(state, arc, completedChapters);
        }
      } else {
        const chaptersToWrite = state.chapters.filter(ch => ch.chapterNumber >= fromChapter);

        for (const chapter of chaptersToWrite) {
          if (completedChapters.includes(chapter.chapterNumber)) {
            console.log(`\n⊘ 跳过章节 ${chapter.chapterNumber}: ${chapter.title}（已完成）\n`);
            continue;
          }

          state.currentChapterData = chapter;
          state.currentChapter = chapter.chapterNumber;
          console.log(`\n========== 章节 ${chapter.chapterNumber}: ${chapter.title} ==========`);

          state = await this.writeChapter(state);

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

          if (state.chapterContent && this.characterStateTracker && this.characterStateAnalyzer) {
            await this.updateCharacterStates(state);
          }

          await this.writingService.saveChapterContent(state);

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
   * 执行完整工作流（规划和创作）
   */
  async execute(initialState: Partial<WorkflowState>): Promise<WorkflowState> {
    let state = await this.plan(initialState);
    if (state.currentStep === 'planned') {
      state = await this.write(state);
    }
    return state;
  }

  /**
   * 从断点恢复
   */
  async resume(options: ResumeOptions): Promise<WorkflowState> {
    return this.stateManagementService.resume(options);
  }

  /**
   * 执行工作流（兼容旧API）
   */
  async run(initialState: Partial<WorkflowState>): Promise<WorkflowState> {
    return this.execute(initialState);
  }

  /**
   * 保存世界观文档（兼容旧API）
   */
  async saveWorldviewDoc(state: WorkflowState): Promise<void> {
    return this.stateManagementService.saveWorldviewDoc(state);
  }

  /**
   * 保存角色文档（兼容旧API）
   */
  async saveCharactersDoc(state: WorkflowState): Promise<void> {
    return this.stateManagementService.saveCharactersDoc(state);
  }

  /**
   * 构建世界观
   */
  async buildWorldview(state: WorkflowState): Promise<WorkflowState> {
    return this.planningService.buildWorldview(state);
  }

  /**
   * 创建角色
   */
  async createCharacters(state: WorkflowState): Promise<WorkflowState> {
    return this.planningService.createCharacters(state);
  }

  /**
   * 规划章节
   */
  async planChapters(state: WorkflowState): Promise<WorkflowState> {
    return this.planningService.planChapters(state);
  }

  /**
   * 规划分卷
   */
  async planArcs(state: WorkflowState): Promise<WorkflowState> {
    return this.arcManagementService.planArcs(state);
  }

  /**
   * 为分卷规划章节
   */
  async planChaptersForArc(state: WorkflowState, arc: NovelArc): Promise<WorkflowState> {
    return this.arcManagementService.planChaptersForArc(state, arc);
  }

  /**
   * 处理分卷
   */
  async processArc(state: WorkflowState, arc: NovelArc, completedChapters?: number[]): Promise<WorkflowState> {
    return this.arcManagementService.processArc(state, arc, completedChapters);
  }

  /**
   * 创作章节
   */
  async writeChapter(state: WorkflowState): Promise<WorkflowState> {
    return this.writingService.writeChapter(state);
  }

  /**
   * 分块创作章节
   */
  async writeChapterChunked(state: WorkflowState): Promise<WorkflowState> {
    return this.writingService.writeChapterChunked(state);
  }

  /**
   * 创建向量存储
   */
  async createVectorStore(state: WorkflowState): Promise<void> {
    return this.stateManagementService.createVectorStore(state);
  }

  /**
   * 更新角色状态
   */
  async updateCharacterStates(state: WorkflowState): Promise<void> {
    return this.writingService.updateCharacterStates(state);
  }

  /**
   * 添加到向量存储
   */
  async addToVectorStore(state: WorkflowState): Promise<void> {
    return this.writingService.addToVectorStore(state);
  }

  /**
   * 运行一致性检查
   */
  async runConsistencyCheck(state: WorkflowState): Promise<void> {
    return this.writingService.runConsistencyCheck(state);
  }

  /**
   * 保存世界观
   */
  async saveWorldview(state: WorkflowState, content: string): Promise<void> {
    return this.stateManagementService.saveWorldview(state, content);
  }

  /**
   * 保存角色
   */
  async saveCharacters(state: WorkflowState): Promise<void> {
    return this.stateManagementService.saveCharacters(state);
  }

  /**
   * 保存故事记忆
   */
  async saveStoryMemory(state: WorkflowState): Promise<void> {
    return this.stateManagementService.saveStoryMemory(state);
  }

  /**
   * 保存元数据
   */
  async saveMetadata(state: WorkflowState): Promise<void> {
    return this.stateManagementService.saveMetadata(state);
  }

  /**
   * 扫描已完成章节
   */
  async scanCompletedChapters(state: WorkflowState): Promise<number[]> {
    return this.stateManagementService.scanCompletedChapters(state);
  }

  /**
   * 保存关系验证报告
   */
  private async saveRelationshipValidationReport(state: WorkflowState, result: any): Promise<void> {
    return this.writingService.saveRelationshipValidationReport(state, result);
  }
}
