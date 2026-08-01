import * as path from 'path';
import ora from 'ora';
import chalk from 'chalk';
import inquirer from 'inquirer';
import { Command } from 'commander';
import { NovelConfig } from '../../models/novel';
import { NovelWorkflow } from '../../orchestrator/workflow';
import { WorldviewAgent } from '../../agents/worldview';
import { CharacterAgent } from '../../agents/character';
import { ChapterPlannerAgent } from '../../agents/chapter';
import { ArcPlannerAgent } from '../../agents/arc_planner';
import { LLMClientFactory } from '../../llm/client';
import { loadConfig, getApiKey } from '../../utils/config';
import { PlanManager } from '../../plan/plan_manager';
import { interactiveInputForPlan, quickInputForPlan } from '../prompts/shared';

export function registerPlanCommand(program: Command): void {
  program
    .command('plan <name>')
    .description('生成小说规划（世界观、角色、章节）')
    .option('-i, --interactive', '交互式输入小说设定')
    .option('--review', '生成后进行交互式审核')
    .option('--provider <provider>', 'LLM提供商', 'deepseek')
    .option('--model <model>', 'LLM模型', 'deepseek-chat')
    .action(async (name, options) => {
      try {
        const spinner = ora('初始化中...').start();

        // 加载配置
        const config = await loadConfig();

        // 获取API密钥
        try {
          getApiKey(options.provider);
          spinner.succeed('API密钥已配置');
        } catch (error) {
          spinner.fail('API密钥未配置');
          console.error(chalk.red(`错误: ${error instanceof Error ? error.message : '未知错误'}`));
          process.exit(1);
        }

        const outputDir = path.join(process.cwd(), config.novel?.outputDir || 'output/novels');
        const stateDetector = {
          novelExists: async (name: string) => {
            const novelPath = path.join(outputDir, name);
            try {
              await fsp.access(novelPath);
              return true;
            } catch {
              return false;
            }
          },
          detectState: async (name: string) => {
            // 简化的状态检测
            return {
              hasWorldview: false,
              hasCharacters: false,
              hasChapterPlan: false
            };
          }
        };

        const fs = await import('fs/promises');
        const fsp = fs;

        const novelExists = await stateDetector.novelExists(name);
        let novelConfig: NovelConfig;
        let existingState: any = null;

        if (novelExists) {
          // 检测已有内容
          existingState = await stateDetector.detectState(name);
          spinner.succeed(chalk.green(`找到已有小说: ${name}`));
          console.log(chalk.cyan('\n检测到已有内容:'));
          console.log(`  世界观: ${existingState.hasWorldview ? '✓' : '✗'}`);
          console.log(`  角色: ${existingState.hasCharacters ? '✓' : '✗'}`);
          console.log(`  章节规划: ${existingState.hasChapterPlan ? '✓' : '✗'}`);

          // 尝试加载已有配置
          try {
            const metadataPath = path.join(outputDir, name, 'metadata.json');
            const metadataContent = await fsp.readFile(metadataPath, 'utf-8');
            const metadata = JSON.parse(metadataContent);
            if (metadata.novelConfig) {
              novelConfig = metadata.novelConfig;
              console.log(chalk.cyan(`\n已加载配置: ${novelConfig.genre} | ${novelConfig.summary.substring(0, 30)}...`));
            } else {
              // metadata存在但没有novelConfig，使用默认配置
              novelConfig = await quickInputForPlan(name);
            }
          } catch (error) {
            // metadata不存在，让用户选择是否需要补充配置
            if (options.interactive) {
              console.log(chalk.yellow('\n未找到配置信息，需要补充小说设定'));
              spinner.stop();
              novelConfig = await interactiveInputForPlan(name);
            } else {
              console.log(chalk.cyan('\n使用默认配置（玄幻小说）'));
              novelConfig = await quickInputForPlan(name);
            }
          }
        } else {
          // 新小说，需要输入配置
          spinner.stop();
          if (options.interactive) {
            novelConfig = await interactiveInputForPlan(name);
          } else {
            novelConfig = await quickInputForPlan(name);
          }
        }

        // 初始化LLM客户端
        const apiKey = getApiKey(options.provider);
        const llmClient = LLMClientFactory.createClient(
          options.provider as any,
          apiKey,
          options.model
        );

        // 初始化agents
        const agents = new Map<string, any>([
          ['worldview', new WorldviewAgent(llmClient, config.agents?.worldview || {})],
          ['character', new CharacterAgent(llmClient, config.agents?.character || {})],
          ['chapter', new ChapterPlannerAgent(llmClient, config.agents?.chapter || {})]
        ]);

        // 添加分卷规划Agent（如果启用）
        if (config.arc_structure?.enabled) {
          agents.set('arc', new ArcPlannerAgent(llmClient, config.agents?.arc || {}));
        }

        // 创建工作流
        const workflow = new NovelWorkflow(agents);

        // 初始化辅助服务
        await workflow.initialize(outputDir, novelConfig.name);

        console.log(chalk.cyan(`\n开始生成规划: ${novelConfig.name}\n`));

        // 构建初始状态
        let state: any = {
          novelConfig,
          outputDir,
          currentStep: 'init'
        };

        // 步骤1: 构建世界观（如果不存在）
        if (existingState?.hasWorldview) {
          console.log(chalk.yellow('📋 步骤 1/5: 跳过世界观（已存在）\n'));
          console.log(chalk.green('  ✓ 使用已有世界观\n'));
          // 从metadata加载世界观数据
          try {
            const metadataPath = path.join(outputDir, name, 'metadata.json');
            const metadataContent = await fsp.readFile(metadataPath, 'utf-8');
            const metadata = JSON.parse(metadataContent);
            if (metadata.worldview) {
              state.worldview = metadata.worldview;
            }
          } catch (error) {
            // 如果metadata不存在，创建一个占位符
            state.worldview = { _loaded: true, '时代背景': '已有世界观' };
          }
        } else {
          console.log(chalk.yellow('📋 步骤 1/5: 构建世界观\n'));
          state = await workflow.buildWorldview(state);
          if (!state.worldview) {
            console.error('❌ 世界观构建失败');
            return;
          }
        }

        // 步骤2: 创建角色（如果不存在）
        if (existingState?.hasCharacters) {
          console.log(chalk.yellow('\n📋 步骤 2/5: 跳过角色创建（已存在）\n'));
          console.log(chalk.green('  ✓ 使用已有角色\n'));
          // 从metadata加载角色数据
          try {
            const metadataPath = path.join(outputDir, name, 'metadata.json');
            const metadataContent = await fsp.readFile(metadataPath, 'utf-8');
            const metadata = JSON.parse(metadataContent);
            if (metadata.characters) {
              state.characters = metadata.characters;
            }
          } catch (error) {
            // 如果metadata不存在，创建一个占位符
            state.characters = [{ name: '已有角色', role: 'main', _loaded: true }];
          }
        } else {
          console.log(chalk.yellow('\n📋 步骤 2/5: 创建角色\n'));
          const characterState = await workflow.createCharacters(state);
          state.characters = characterState.characters;
          if (!state.characters) {
            console.error('❌ 角色创建失败');
            return;
          }
        }

        // 步骤3: 规划分卷（如果启用）
        let arcs: any[] = [];
        if (config.arc_structure?.enabled && workflow['arcPlannerAgent']) {
          console.log(chalk.yellow('\n📋 步骤 3/5: 规划分卷\n'));
          try {
            const arcResult = await workflow.planArcs(state);
            state.arcs = arcResult.arcs;
            state.arcOutline = arcResult.arcOutline;
            arcs = state.arcs || [];

            if (arcs.length > 0) {
              console.log(chalk.green(`\n✓ 共规划 ${arcs.length} 个分卷:\n`));
              arcs.forEach((arc, index) => {
                console.log(`  第 ${index + 1} 卷: ${arc.title}`);
                console.log(`    ${arc.description || '暂无说明'}\n`);
              });

              // 如果启用审核，打开编辑器让用户修改分卷规划
              if (options.review) {
                const planManager = new PlanManager(outputDir, novelConfig.name);
                await planManager.savePlan({
                  worldview: state.worldview,
                  characters: state.characters,
                  arcs: state.arcs,
                  arcOutline: state.arcOutline,
                  chapters: [],
                  metadata: {
                    novelName: novelConfig.name,
                    createdAt: new Date().toISOString(),
                    lastModified: new Date().toISOString(),
                    version: '1.0.0'
                  }
                });

                console.log(chalk.cyan('\n请查看并修改分卷规划文件...\n'));
                const { PlanReviewer } = await import('../../plan/plan_reviewer');
                const reviewer = new PlanReviewer(planManager.getPlanDir(), config.review_mode?.editor_command || 'code');
                const { confirmed } = await reviewer.review();

                if (!confirmed) {
                  console.log(chalk.yellow('\n已取消，规划已保存\n'));
                  await workflow.cleanup();
                  return;
                }

                // 重新加载规划（可能被修改）
                const updatedPlan = await planManager.loadPlan();
                state.arcs = updatedPlan.arcs;
                state.arcOutline = updatedPlan.arcOutline;
                arcs = state.arcs || [];
              }
            }
          } catch (error) {
            console.warn('⚠️  分卷规划失败:', error instanceof Error ? error.message : error);
            console.log('📋 降级到传统章节规划模式...');
          }
        }

        // 步骤4: 询问是否规划第一卷的章节
        let chapters: any[] = [];
        if (arcs.length > 0) {
          const firstArc = arcs[0];
          const { planFirstArc } = await inquirer.prompt([
            {
              type: 'confirm',
              name: 'planFirstArc',
              message: chalk.yellow(`是否规划第一卷《${firstArc.title}》的章节？`),
              default: true
            }
          ]);

          if (planFirstArc) {
            console.log(chalk.yellow(`\n📋 步骤 4/5: 规划第一卷《${firstArc.title}》的章节\n`));
            const chapterState = await workflow.planChaptersForArc({ ...state, arcs }, firstArc);
            chapters = chapterState.chapters || [];

            if (chapters.length > 0) {
              console.log(chalk.green(`\n✓ 第一卷共规划 ${chapters.length} 个章节\n`));

              // 如果启用审核，打开编辑器让用户修改章节规划
              if (options.review) {
                const planManager = new PlanManager(outputDir, novelConfig.name);
                await planManager.savePlan({
                  worldview: state.worldview,
                  characters: state.characters,
                  arcs: state.arcs,
                  arcOutline: state.arcOutline,
                  chapters: chapters,
                  metadata: {
                    novelName: novelConfig.name,
                    createdAt: new Date().toISOString(),
                    lastModified: new Date().toISOString(),
                    version: '1.0.0'
                  }
                });

                console.log(chalk.cyan('\n请查看并修改章节规划文件...\n'));
                const { PlanReviewer } = await import('../../plan/plan_reviewer');
                const reviewer = new PlanReviewer(planManager.getPlanDir(), config.review_mode?.editor_command || 'code');
                const { confirmed } = await reviewer.review();

                if (!confirmed) {
                  console.log(chalk.yellow('\n已取消，规划已保存\n'));
                  await workflow.cleanup();
                  return;
                }

                // 重新加载规划
                const updatedPlan = await planManager.loadPlan();
                chapters = updatedPlan.chapters || [];
              }
            }
          } else {
            console.log(chalk.yellow('\n跳过章节规划，稍后可以再次运行 plan 命令添加\n'));
          }
        } else {
          // 没有分卷，直接规划所有章节
          console.log(chalk.yellow('\n📋 步骤 4/5: 规划章节\n'));
          const chapterState = await workflow.planChapters(state);
          chapters = chapterState.chapters || [];

          if (chapters.length > 0) {
            console.log(chalk.green(`\n✓ 共规划 ${chapters.length} 个章节\n`));

            // 如果启用审核
            if (options.review) {
              const planManager = new PlanManager(outputDir, novelConfig.name);
              await planManager.savePlan({
                worldview: state.worldview,
                characters: state.characters,
                arcs: [],
                arcOutline: undefined,
                chapters: chapters,
                metadata: {
                  novelName: novelConfig.name,
                  createdAt: new Date().toISOString(),
                  lastModified: new Date().toISOString(),
                  version: '1.0.0'
                }
              });

              console.log(chalk.cyan('\n请查看并修改章节规划文件...\n'));
              const { PlanReviewer } = await import('../../plan/plan_reviewer');
              const reviewer = new PlanReviewer(planManager.getPlanDir(), config.review_mode?.editor_command || 'code');
              const { confirmed } = await reviewer.review();

              if (!confirmed) {
                console.log(chalk.yellow('\n已取消，规划已保存\n'));
                await workflow.cleanup();
                return;
              }

              // 重新加载规划
              const updatedPlan = await planManager.loadPlan();
              chapters = updatedPlan.chapters || [];
            }
          }
        }

        // 步骤5: 保存最终规划
        console.log(chalk.yellow('📋 步骤 5/5: 保存规划文件\n'));
        const planManager = new PlanManager(outputDir, novelConfig.name);
        await planManager.savePlan({
          worldview: state.worldview!,
          characters: state.characters!,
          arcs: state.arcs,
          arcOutline: state.arcOutline,
          chapters: chapters,
          metadata: {
            novelName: novelConfig.name,
            createdAt: new Date().toISOString(),
            lastModified: new Date().toISOString(),
            version: '1.0.0'
          }
        });

        console.log(chalk.green(`✓ 规划已保存到: ${planManager.getPlanDir()}\n`));

        // 生成文档文件
        await workflow.saveWorldviewDoc(state);
        await workflow.saveCharactersDoc(state);

        await workflow.cleanup();

        console.log(chalk.cyan('下一步操作:'));
        console.log(chalk.white('  1. 查看规划文件:'), chalk.gray(planManager.getPlanDir()));
        console.log(chalk.white('  2. 编辑规划文件（可选）'));
        console.log(chalk.white('  3. 开始创作:'), chalk.cyan(`npm run write "${name}"\n`));

      } catch (error) {
        console.error(chalk.red('\n❌ 错误:'), error instanceof Error ? error.message : error);
        process.exit(1);
      }
    });
}
