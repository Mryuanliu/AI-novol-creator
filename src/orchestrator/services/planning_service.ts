// src/orchestrator/services/planning_service.ts
import { NovelWorkflow, WorkflowState } from '../workflow_orchestrator';
import { ErrorFactory } from '../../errors/novel_errors';

/**
 * 规划服务 - 负责世界观构建、角色创建、章节规划等规划相关工作
 */
export class PlanningService {
  constructor(private workflow: NovelWorkflow) {}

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
        throw ErrorFactory.agentError('世界观构建失败', 'worldview', { state });
      }

      // 步骤2: 创建角色
      state = await this.createCharacters(state);
      if (!state.characters) {
        throw ErrorFactory.agentError('角色创建失败', 'character', { state });
      }

      // 步骤2.5: 规划分卷（如果启用）
      const arcPlannerAgent = this.workflow.getArcPlannerAgent();
      if (arcPlannerAgent) {
        try {
          state = await this.workflow.getArcManagementService().planArcs(state);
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
          throw ErrorFactory.agentError('章节规划失败', 'chapter', { state });
        }
      } else {
        // 有分卷，为每一卷规划章节
        for (const arc of state.arcs!) {
          if (!state.chapters) {
            state.chapters = [];
          }
          await this.workflow.getArcManagementService().planChaptersForArc(state, arc);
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
      throw error;
    }
  }

  /**
   * 构建世界观
   */
  async buildWorldview(state: WorkflowState): Promise<WorkflowState> {
    console.log('📝 步骤 1/5: 构建世界观');

    const agents = this.workflow.getAgents();
    const worldviewAgent = agents.get('worldview');
    if (!worldviewAgent) {
      throw ErrorFactory.agentError('Worldview agent not found', 'worldview', { state });
    }

    const result = await worldviewAgent.execute({
      novelConfig: state.novelConfig
    });

    if (result.success && result.data) {
      state.worldview = result.data.worldview;
      state.currentStep = 'worldview';

      // 保存世界观文档
      await this.workflow.getStateManagementService().saveWorldview(state, result.data.worldviewText);

      console.log('✓ 世界观构建完成\n');
    } else {
      throw ErrorFactory.agentError(result.error || '世界观构建失败', 'worldview', { state, result });
    }

    return state;
  }

  /**
   * 创建角色
   */
  async createCharacters(state: WorkflowState): Promise<WorkflowState> {
    console.log('👥 步骤 2/5: 创建角色');

    const agents = this.workflow.getAgents();
    const characterAgent = agents.get('character');
    if (!characterAgent) {
      throw ErrorFactory.agentError('Character agent not found', 'character', { state });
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
      const tieredMemoryManager = this.workflow.getTieredMemoryManager();
      if (tieredMemoryManager && state.characters) {
        console.log('[Workflow] 添加角色到分级记忆系统...');
        for (const character of state.characters) {
          tieredMemoryManager.upsertCharacter(character);
        }
        await tieredMemoryManager.save();
        console.log('[Workflow] 角色已添加到记忆系统');
      }

      // 保存人物关系图
      await this.workflow.getStateManagementService().saveCharacterGraph(state);

      console.log(`✓ 角色创建完成，共 ${state.characters?.length || 0} 个角色\n`);
    } else {
      throw ErrorFactory.agentError(result.error || '角色创建失败', 'character', { state, result });
    }

    return state;
  }

  /**
   * 规划章节
   */
  async planChapters(state: WorkflowState): Promise<WorkflowState> {
    console.log('📋 步骤 3/5: 规划章节');

    const agents = this.workflow.getAgents();
    const chapterAgent = agents.get('chapter');
    if (!chapterAgent) {
      throw ErrorFactory.agentError('Chapter agent not found', 'chapter', { state });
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
      await this.workflow.getStateManagementService().saveChapterPlan(state);

      console.log(`✓ 章节规划完成，共 ${state.chapters?.length || 0} 章\n`);
    } else {
      throw ErrorFactory.agentError(result.error || '章节规划失败', 'chapter', { state, result });
    }

    return state;
  }
}
