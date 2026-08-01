// src/orchestrator/services/arc_management_service.ts
import { NovelWorkflow, WorkflowState } from '../workflow_orchestrator';
import { ErrorFactory } from '../../errors/novel_errors';
import { Milestone, NovelArc } from '../../models/arc';
import { Chapter } from '../../models/novel';
import path from 'path';
import * as fs from 'fs';
import YAML from 'yaml';

/**
 * 扩展章节类型，包含分卷信息
 */
interface ChapterWithArc extends Chapter {
  arcId?: string;
  arcTitle?: string;
}

/**
 * 分卷管理服务 - 负责分卷规划、分卷章节创作、里程碑检查等
 */
export class ArcManagementService {
  constructor(private workflow: NovelWorkflow) {}

  /**
   * 规划分卷
   */
  async planArcs(state: WorkflowState): Promise<WorkflowState> {
    console.log('📋 步骤 2.5: 规划分卷');

    const arcPlannerAgent = this.workflow.getArcPlannerAgent();
    if (!arcPlannerAgent) {
      console.warn('[Arc] 分卷规划 Agent 未加载，跳过');
      return state;
    }

    const result = await arcPlannerAgent.execute({
      worldview: state.worldview,
      characters: state.characters,
      targetWordCount: state.novelConfig.targetWordCount,
      novelConfig: state.novelConfig
    });

    if (result.success && result.data) {
      state.arcs = result.data.arcs;
      state.arcOutline = result.data.outline;
      state.currentStep = 'arcs';

      // 保存分卷大纲
      await this.saveNovelOutline(state);

      console.log(`✓ 分卷规划完成，共 ${state.arcs?.length || 0} 卷\n`);
    } else {
      throw ErrorFactory.agentError(
        result.error || '分卷规划失败', 
        'arc_planner', 
        { state, result }
      );
    }

    return state;
  }

  /**
   * 为分卷规划章节
   */
  async planChaptersForArc(state: WorkflowState, arc: NovelArc): Promise<WorkflowState> {
    const chapterAgent = this.workflow.getAgents().get('chapter');
    if (!chapterAgent) {
      throw ErrorFactory.agentError('Chapter agent not found', 'chapter', { state, arc });
    }

    console.log(`📋 规划分卷章节: ${arc.title}`);

    const result = await chapterAgent.execute({
      worldview: state.worldview,
      characters: state.characters,
      targetChapters: arc.targetChapters,
      novelConfig: state.novelConfig,
      arc: arc
    });

    if (result.success && result.data) {
      // 为章节添加分卷信息
      const arcChapters = result.data.chapters.map((chapter: any) => ({
        ...chapter,
        arcId: arc.arcId,
        arcTitle: arc.title
      }));

      // 添加到全局章节列表
      if (!state.chapters) {
        state.chapters = [];
      }
      state.chapters.push(...arcChapters);

      console.log(`✓ 分卷 "${arc.title}" 规划完成，共 ${arcChapters.length} 章\n`);
    } else {
      throw ErrorFactory.agentError(
        result.error || '分卷章节规划失败', 
        'chapter', 
        { state, arc, result }
      );
    }

    return state;
  }

  /**
   * 处理分卷（创作分卷中的所有章节）
   */
  async processArc(
    state: WorkflowState, 
    arc: NovelArc, 
    completedChapters: number[] = []
  ): Promise<WorkflowState> {
    console.log(`\n📚 开始处理分卷: ${arc.title}`);
    console.log(`📚 分卷描述: ${arc.summary}\n`);

    // 获取属于该分卷的章节
    const arcChapters = state.chapters?.filter((ch: any) => (ch as ChapterWithArc).arcId === arc.arcId) || [];
    
    if (arcChapters.length === 0) {
      console.warn(`⚠️  分卷 "${arc.title}" 中没有找到章节`);
      return state;
    }

    // 处理分卷中的每一章
    for (const chapter of arcChapters) {
      // 检查是否已完成
      if (completedChapters.includes(chapter.chapterNumber)) {
        console.log(`\n⏭️  跳过已完成章节: 第${chapter.chapterNumber}章 (${arc.title})`);
        
        // 检查里程碑
        await this.checkMilestones(state, arc, chapter);
        continue;
      }

      console.log(`\n📖 开始创作章节: ${chapter.chapterNumber}/${arcChapters.length} (${arc.title})`);
      console.log(`标题: ${chapter.title}\n`);

      state.currentChapter = chapter.chapterNumber;
      state.currentChapterData = chapter;
      state.currentArc = arc;
      state.currentStep = 'writing';

      try {
        // 创作章节
        state = await this.workflow.getWritingService().writeChapter(state);
        
        // 更新角色状态
        await this.workflow.getWritingService().updateCharacterStates(state);
        
        // 添加到向量存储
        await this.workflow.getWritingService().addToVectorStore(state);
        
        // 一致性检查
        await this.workflow.getWritingService().runConsistencyCheck(state);
        
        // 检查里程碑
        await this.checkMilestones(state, arc, chapter);
        
        // 保存进度
        await this.saveMetadata(state);
        
        console.log(`\n✅ 章节 ${chapter.chapterNumber} (${arc.title}) 创作完成`);
        
      } catch (error) {
        console.error(`\n❌ 章节 ${chapter.chapterNumber} (${arc.title}) 创作失败:`, error);
        state.currentStep = 'error';
        break;
      }
    }

    console.log(`\n🎉 分卷 "${arc.title}" 创作完成！`);
    return state;
  }

  /**
   * 检查里程碑
   */
  async checkMilestones(state: WorkflowState, arc: NovelArc, chapter: ChapterWithArc): Promise<void> {
    if (!arc.milestones || arc.milestones.length === 0) {
      return;
    }

    // 检查是否有里程碑在当前章节达成
    for (const milestone of arc.milestones) {
      if (milestone.chapter === chapter.chapterNumber) {
        console.log(`\n🎯 达成里程碑: ${milestone.event}`);
        console.log(`🎯 第${milestone.chapter}章 - ${arc.title}`);
        
        // 添加到故事记忆
        const storyMemoryManager = this.workflow.getStoryMemoryManager();
        if (storyMemoryManager) {
          try {
            await storyMemoryManager.addMilestone({
              arcId: arc.arcId,
              arcTitle: arc.title,
              chapterNumber: chapter.chapterNumber,
              chapter: milestone.chapter,
              event: milestone.event
            });
            console.log('🎯 里程碑已保存到故事记忆');
          } catch (error) {
            console.warn('🎯 里程碑记录失败:', error);
          }
        }
      }
    }
  }

  /**
   * 保存小说大纲
   */
  async saveNovelOutline(state: WorkflowState): Promise<void> {
    if (!state.arcs || !state.arcOutline) return;

    const dir = path.join(state.outputDir, state.novelConfig.name, 'plan');
    await fs.promises.mkdir(dir, { recursive: true });

    const outlineData = {
      title: state.novelConfig.name,
      theme: state.arcOutline.theme,
      coreConflict: state.arcOutline.coreConflict,
      finale: state.arcOutline.finale,
      arcs: state.arcs.map(arc => ({
        arcId: arc.arcId,
        title: arc.title,
        summary: arc.summary,
        targetChapters: arc.targetChapters,
        milestones: arc.milestones || []
      }))
    };

    const filePath = path.join(dir, 'outline.yaml');
    await fs.promises.writeFile(filePath, YAML.stringify(outlineData), 'utf-8');
    console.log('[Arc] 分卷大纲已保存');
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
      currentArcId: state.currentArc?.arcId || null,
      totalChapters: state.chapters?.length || 0,
      totalArcs: state.arcs?.length || 0,
      updatedAt: new Date().toISOString(),
      config: state.novelConfig
    };

    const metadataPath = path.join(dir, 'metadata.json');
    await fs.promises.writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');
    console.log('[Arc] 元数据已保存');
  }
}
