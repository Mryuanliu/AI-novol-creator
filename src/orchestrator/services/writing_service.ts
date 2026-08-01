// src/orchestrator/services/writing_service.ts
import { NovelWorkflow, WorkflowState } from '../workflow_orchestrator';
import { ErrorFactory } from '../../errors/novel_errors';
import path from 'path';
import * as fs from 'fs';

/**
 * 写作服务 - 负责章节创作、分块生成、状态更新等写作相关工作
 */
export class WritingService {
  constructor(private workflow: NovelWorkflow) {}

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
        throw ErrorFactory.validationError('缺少世界观数据，请先运行 plan 命令', 'worldview', state.worldview);
      }
      if (!state.characters) {
        throw ErrorFactory.validationError('缺少角色数据，请先运行 plan 命令', 'characters', state.characters);
      }
      if (!state.chapters || state.chapters.length === 0) {
        throw ErrorFactory.validationError('缺少章节规划，请先运行 plan 命令', 'chapters', state.chapters);
      }

      // 扫描已完成的章节
      const completedChapters = await this.workflow.getStateManagementService().scanCompletedChapters(state);
      
      if (completedChapters.length > 0) {
        console.log(`\n检测到已完成的 ${completedChapters.length} 个章节，将跳过这些章节\n`);
      }

      // 如果有分卷，使用分卷模式创作
      if (state.arcs && state.arcs.length > 0) {
        for (const arc of state.arcs) {
          console.log(`\n📚 开始创作分卷: ${arc.title}`);
          state = await this.workflow.getArcManagementService().processArc(state, arc, completedChapters);
        }
      } else {
        // 传统章节模式
        for (let i = fromChapter - 1; i < state.chapters.length; i++) {
          const chapter = state.chapters[i];
          
          // 检查是否已完成
          if (completedChapters.includes(chapter.chapterNumber)) {
            console.log(`\n⏭️  跳过已完成章节: 第${chapter.chapterNumber}章`);
            continue;
          }

          console.log(`\n📖 开始创作章节: ${chapter.chapterNumber}/${state.chapters.length}`);
          console.log(`标题: ${chapter.title}\n`);

          state.currentChapter = i + 1;
          state.currentChapterData = chapter;
          state.currentStep = 'writing';

          try {
            state = await this.writeChapter(state);
            
            // 更新角色状态
            await this.updateCharacterStates(state);
            
            // 添加到向量存储
            await this.addToVectorStore(state);
            
            // 一致性检查
            await this.runConsistencyCheck(state);
            
            // 保存进度
            await this.workflow.getStateManagementService().saveMetadata(state);
            
            console.log(`\n✅ 章节 ${chapter.chapterNumber} 创作完成`);
            
          } catch (error) {
            console.error(`\n❌ 章节 ${chapter.chapterNumber} 创作失败:`, error);
            state.currentStep = 'error';
            break;
          }
        }
      }

      state.currentStep = 'completed';
      console.log('\n🎉 小说创作完成！');

      return state;
    } catch (error) {
      const wrappedError = error instanceof Error 
        ? ErrorFactory.agentError(`创作失败: ${error.message}`, 'workflow', { initialState, error })
        : ErrorFactory.agentError('创作失败: 未知错误', 'workflow', { initialState, error });
      
      throw wrappedError;
    }
  }

  /**
   * 创作章节
   */
  async writeChapter(state: WorkflowState): Promise<WorkflowState> {
    console.log('✍️  步骤 5/5: 创作章节');

    // 判断是否使用分块生成
    const chunkedCreativeAgent = this.workflow.getChunkedCreativeAgent();
    if (chunkedCreativeAgent && state.currentChapterData) {
      console.log('[Workflow] 使用分块生成模式\n');
      return this.writeChapterChunked(state);
    }

    // 传统生成模式
    const creativeAgent = this.workflow.getAgents().get('creative');
    if (!creativeAgent || !state.currentChapterData) {
      throw ErrorFactory.agentError('Creative agent or chapter data not found', 'creative', { state });
    }

    // 构建上下文
    const context = await this.buildChapterContext(state);

    const result = await creativeAgent.execute({
      chapter: state.currentChapterData,
      context
    });

    if (result.success && result.data) {
      state.chapterContent = result.data.content;
      
      // 保存章节内容
      await this.saveChapterContent(state);
      
      console.log('✓ 章节创作完成\n');
    } else {
      throw ErrorFactory.agentError(result.error || '章节创作失败', 'creative', { state, result });
    }

    return state;
  }

  /**
   * 分块创作章节
   */
  async writeChapterChunked(state: WorkflowState): Promise<WorkflowState> {
    const chapter = state.currentChapterData!;
    const chunkedCreativeAgent = this.workflow.getChunkedCreativeAgent()!;

    console.log(`[分块生成] 开始分块创作章节 ${chapter.chapterNumber}`);
    console.log(`[分块生成] 目标字数: ${chapter.targetWords}\n`);

    // 构建上下文
    const context = await this.buildChapterContext(state);

    const result = await chunkedCreativeAgent.generateChapter({
      chapter,
      context,
      novelConfig: state.novelConfig,
      characters: state.characters || [],
      worldview: state.worldview!
    });

    if (result.success && result.data) {
      state.chapterContent = result.data.content;
      
      // 保存章节内容
      await this.saveChapterContent(state);
      
      console.log('\n✓ 分块章节创作完成\n');
    } else {
      throw ErrorFactory.agentError(
        result.error || '分块章节创作失败', 
        'chunked_creative', 
        { state, result, chapter }
      );
    }

    return state;
  }

  /**
   * 构建章节上下文
   */
  private async buildChapterContext(state: WorkflowState): Promise<any> {
    const context: any = {
      worldview: state.worldview,
      characters: state.characters,
      chapterNumber: state.currentChapterData?.chapterNumber,
      previousChapters: []
    };

    // 添加上文章节内容作为上下文（前3章）
    if (state.currentChapterData && state.currentChapterData.chapterNumber > 1) {
      const startChapter = Math.max(1, state.currentChapterData.chapterNumber - 3);
      const endChapter = state.currentChapterData.chapterNumber - 1;
      
      for (let i = startChapter; i <= endChapter; i++) {
        try {
          const content = await this.workflow.getStateManagementService().loadChapterContent(state, i);
          if (content) {
            context.previousChapters.push({
              chapterNumber: i,
              content: content
            });
          }
        } catch (error) {
          console.warn(`[Context] 无法加载章节 ${i} 的内容:`, error);
        }
      }
    }

    // 从向量存储获取相关记忆
    const vectorStore = this.workflow.getVectorStore();
    if (vectorStore && state.currentChapterData) {
      try {
        const relevantMemories = await vectorStore.searchSimilar(
          `${state.currentChapterData.title} ${state.currentChapterData.summary}`,
          2
        );
        context.relevantMemories = relevantMemories;
      } catch (error) {
        console.warn('[Context] 向量存储查询失败:', error);
      }
    }

    return context;
  }

  /**
   * 保存章节内容
   */
  async saveChapterContent(state: WorkflowState): Promise<void> {
    if (!state.chapterContent || !state.currentChapterData) {
      return;
    }

    const chapter = state.currentChapterData;
    const chapterFileName = `${chapter.chapterNumber.toString().padStart(2, '0')}_${chapter.title.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '_')}.md`;
    const chapterPath = path.join(state.outputDir, state.novelConfig.name, chapterFileName);

    // 确保目录存在
    await fs.promises.mkdir(path.dirname(chapterPath), { recursive: true });

    // 构建章节内容
    let content = `# ${chapter.title}

`;

    // 添加章节元数据
    content += `> **章节号**: ${chapter.chapterNumber}  
`;
    content += `> **目标字数**: ${chapter.targetWords}  
`;
    content += `> **实际字数**: ${state.chapterContent.length}  
`;
    content += `> **大纲**: ${chapter.outline}\n\n`;

    // 添加摘要
    content += `## 章节摘要\n\n${chapter.summary}\n\n`;

    // 添加主要场景（如果有）
    if (chapter.scenes && chapter.scenes.length > 0) {
      content += `## 主要场景\n\n`;
      content += chapter.scenes.join('\n\n');
      content += '\n\n';
    }

    // 添加大纲
    if (chapter.outline) {
      content += `## 章节大纲\n\n${chapter.outline}\n\n`;
    }

    // 添加实际内容
    content += `---\n\n${state.chapterContent}\n`;

    // 保存文件
    await fs.promises.writeFile(chapterPath, content, 'utf-8');

    // 添加到向量存储
    if (this.workflow.getVectorStore()) {
      try {
        await this.workflow.getVectorStore()!.addDocument({
          content: state.chapterContent,
          metadata: {
            chapterNumber: chapter.chapterNumber,
            title: chapter.title,
            novel: state.novelConfig.name
          }
        });
      } catch (error) {
        console.warn('[VectorStore] 添加章节到向量存储失败:', error);
      }
    }

    console.log(`  📄 章节已保存: ${chapterFileName}`);
  }

  /**
   * 更新角色状态
   */
  async updateCharacterStates(state: WorkflowState): Promise<void> {
    const characterStateAnalyzer = this.workflow.getCharacterStateAnalyzer();
    if (!characterStateAnalyzer || !state.chapterContent || !state.characters) {
      return;
    }

    console.log('\n[Character] 更新角色状态...');

    try {
      await characterStateAnalyzer.analyzeChapter(
        state.currentChapterData?.chapterNumber || 1,
        state.currentChapterData?.title || '',
        state.chapterContent,
        state.characters?.map(char => ({
          name: char.name,
          description: char.background || char.name
        })) || []
      );
      console.log('  ✓ 角色状态已更新');
    } catch (error) {
      console.warn('  ⚠️  角色状态更新失败:', error);
    }
  }

  /**
   * 添加到向量存储
   */
  async addToVectorStore(state: WorkflowState): Promise<void> {
    const vectorStore = this.workflow.getVectorStore();
    if (!vectorStore || !state.chapterContent || !state.currentChapterData) {
      return;
    }

    try {
      await vectorStore.addDocument({
        content: state.chapterContent,
        metadata: {
          chapterNumber: state.currentChapterData.chapterNumber,
          title: state.currentChapterData.title,
          novel: state.novelConfig.name
        }
      });
      console.log('  ✓ 已添加到向量存储');
    } catch (error) {
      console.warn('  ⚠️  添加到向量存储失败:', error);
    }
  }

  /**
   * 运行一致性检查
   */
  async runConsistencyCheck(state: WorkflowState): Promise<void> {
    const validatorAgent = this.workflow.getRelationshipValidatorAgent();
    if (!validatorAgent || !state.chapterContent) {
      return;
    }

    console.log('\n[Validator] 运行一致性检查...');

    try {
      const result = await validatorAgent.execute({
        chapterContent: state.chapterContent,
        characters: state.characters,
        worldview: state.worldview,
        chapterNumber: state.currentChapterData?.chapterNumber
      });

      if (result.success && result.data) {
        if (result.data.issues && result.data.issues.length > 0) {
          console.log(`  ⚠️  发现 ${result.data.issues.length} 个潜在问题:`);
          result.data.issues.forEach((issue: any) => {
            console.log(`     - ${issue.description}`);
          });
        } else {
          console.log('  ✓ 一致性检查通过');
        }
      }
    } catch (error) {
      console.warn('  ⚠️  一致性检查失败:', error);
    }
  }

  /**
   * 保存关系验证报告
   */
  async saveRelationshipValidationReport(state: WorkflowState, result: any): Promise<void> {
    try {
      const dir = path.join(state.outputDir, state.novelConfig.name);
      const chapterNum = state.currentChapter || 1;

      // JSON报告
      const jsonPath = path.join(dir, `relationship_validation_ch${chapterNum}.json`);
      await fs.promises.writeFile(jsonPath, JSON.stringify(result, null, 2), 'utf-8');

      console.log(`  ✓ 关系验证报告已保存: ${jsonPath}`);
    } catch (error) {
      console.warn('  ⚠️  保存关系验证报告失败:', error);
    }
  }
}
