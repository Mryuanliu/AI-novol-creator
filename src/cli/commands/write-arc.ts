import * as path from 'path';
import * as fsp from 'fs/promises';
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
import { CreativeAgent } from '../../agents/creative';
import { LLMClientFactory } from '../../llm/client';
import { loadConfig, getApiKey } from '../../utils/config';
import { PlanManager } from '../../plan/plan_manager';

export function registerWriteArcCommand(program: Command): void {
  program
    .command('write-arc <name>')
    .description('创作指定卷（渐进式创作）')
    .option('-a, --arc <number>', '卷号（留空则选择）')
    .option('--review', '开始前进行审核')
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
        const planManager = new PlanManager(outputDir, name);

        // 检查规划文件
        if (!(await planManager.exists())) {
          spinner.fail('未找到规划文件');
          console.error(chalk.red(`\n请先运行: npm run plan "${name}"\n`));
          process.exit(1);
        }

        spinner.succeed('规划文件已找到');

        // 加载规划数据
        const planData = await planManager.loadPlan();

        if (!planData.arcs || planData.arcs.length === 0) {
          console.error(chalk.red('该小说未启用分卷模式'));
          process.exit(1);
        }

        // 显示所有卷的信息
        console.log(chalk.cyan('\n当前分卷情况:\n'));
        for (const arc of planData.arcs) {
          // 统计该卷的完成情况
          const novelDir = path.join(outputDir, name);
          const plannedChapters = planData.chapters.filter(
            (ch: any) => ch.chapterNumber >= arc.startChapter && ch.chapterNumber <= arc.endChapter
          );

          let completedCount = 0;
          try {
            const files = await fsp.readdir(novelDir);
            for (const file of files) {
              const match = file.match(/^(\d{1,2})_.+\.md$/);
              if (match) {
                const chapterNumber = parseInt(match[1], 10);
                if (chapterNumber >= arc.startChapter && chapterNumber <= arc.endChapter) {
                  completedCount++;
                }
              }
            }
          } catch (error) {
            // 目录不存在或其他错误
          }

          const plannedStatus = plannedChapters.length > 0 ? chalk.green(`✓ 已规划 ${plannedChapters.length} 章`) : chalk.yellow('未规划');
          const completedStatus = completedCount > 0 ? chalk.green(`✓ 已完成 ${completedCount} 章`) : chalk.gray('未开始');

          console.log(`  卷 ${arc.arcNumber}: ${chalk.bold(arc.title)}`);
          console.log(`    章节: ${arc.startChapter}-${arc.endChapter} (${arc.targetChapters}章)`);
          console.log(`    规划: ${plannedStatus}`);
          console.log(`    创作: ${completedStatus}`);
          console.log(`    简介: ${arc.summary.substring(0, 60)}...\n`);
        }

        // 选择卷
        let selectedArc: any;
        if (options.arc) {
          const arcNumber = parseInt(options.arc);
          selectedArc = planData.arcs.find((a: any) => a.arcNumber === arcNumber);
          if (!selectedArc) {
            console.error(chalk.red(`找不到卷 ${arcNumber}`));
            process.exit(1);
          }
        } else {
          const { arcNumber } = await inquirer.prompt([
            {
              type: 'list',
              name: 'arcNumber',
              message: '选择要创作的卷:',
              choices: planData.arcs.map((a: any) => ({
                name: `卷${a.arcNumber}: ${a.title} (${a.startChapter}-${a.endChapter}章)`,
                value: a.arcNumber
              }))
            }
          ]);
          selectedArc = planData.arcs.find((a: any) => a.arcNumber === arcNumber);
        }

        // 检查该卷是否有规划
        const arcChapters = planData.chapters.filter(
          (ch: any) => ch.chapterNumber >= selectedArc.startChapter && ch.chapterNumber <= selectedArc.endChapter
        );

        if (arcChapters.length === 0) {
          console.log(chalk.yellow(`\n卷${selectedArc.arcNumber}尚未规划，是否先规划？`));
          const { shouldPlan } = await inquirer.prompt([
            {
              type: 'confirm',
              name: 'shouldPlan',
              message: '是否先规划该卷？',
              default: true
            }
          ]);

          if (shouldPlan) {
            // 初始化LLM客户端和agents进行规划
            const apiKey = getApiKey(options.provider);
            const llmClient = LLMClientFactory.createClient(
              options.provider as any,
              apiKey,
              options.model
            );
            const agents = new Map<string, any>([
              ['chapter', new ChapterPlannerAgent(llmClient, config.agents?.chapter || {})]
            ]);
            const workflow = new NovelWorkflow(agents);
            await workflow.initialize(outputDir, name);

            const state = {
              novelConfig: {
                name,
                genre: planData.metadata.novelName,
                targetWordCount: 100000,
                targetReaders: '大众',
                summary: planData.worldview['历史背景'] || ''
              } as NovelConfig,
              worldview: planData.worldview,
              characters: planData.characters,
              arcs: planData.arcs,
              arcOutline: planData.arcOutline,
              chapters: planData.chapters,
              outputDir
            } as any;

            await workflow.planChaptersForArc(state, selectedArc);
            await planManager.saveChapters(state.chapters || []);
            await planManager.saveMetadata({
              ...planData.metadata,
              lastModified: new Date().toISOString()
            });
            console.log(chalk.green(`\n✓ 卷${selectedArc.arcNumber}规划完成！\n`));

            await workflow.cleanup();
          } else {
            console.log(chalk.yellow('\n已取消\n'));
            return;
          }
        }

        console.log(chalk.cyan(`\n将创作: 卷${selectedArc.arcNumber} ${selectedArc.title}\n`));

        // 确认
        const { confirmed } = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'confirmed',
            message: chalk.yellow('是否开始创作？'),
            default: true
          }
        ]);

        if (!confirmed) {
          console.log(chalk.yellow('\n已取消\n'));
          return;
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
          ['chapter', new ChapterPlannerAgent(llmClient, config.agents?.chapter || {})],
          ['arc', new ArcPlannerAgent(llmClient, config.agents?.arc || {})],
          ['creative', new CreativeAgent(llmClient, config.agents?.creative || {})]
        ]);

        // 创建工作流
        const workflow = new NovelWorkflow(agents);
        await workflow.initialize(outputDir, name);

        // 构建初始状态（只处理指定卷）
        const state = {
          novelConfig: {
            name,
            genre: planData.metadata.novelName,
            targetWordCount: 100000,
            targetReaders: '大众',
            summary: planData.worldview['历史背景'] || ''
          } as NovelConfig,
          worldview: planData.worldview,
          characters: planData.characters,
          arcs: [selectedArc], // 只创作选中的卷
          arcOutline: planData.arcOutline,
          chapters: planData.chapters.filter((ch: any) =>
            ch.chapterNumber >= selectedArc.startChapter && ch.chapterNumber <= selectedArc.endChapter
          ),
          outputDir
        } as any;

        console.log(chalk.cyan(`\n开始创作: ${name} - 卷${selectedArc.arcNumber}\n`));

        // 执行创作
        const resultState = await workflow.write(state);

        // 保存更新后的规划（只更新 chapters）
        await planManager.saveChapters(resultState.chapters || []);
        await planManager.saveMetadata({
          ...planData.metadata,
          lastModified: new Date().toISOString()
        });

        await workflow.cleanup();

        if (resultState.currentStep === 'completed') {
          console.log(chalk.green(`\n✓ 卷${selectedArc.arcNumber}创作完成！\n`));
          console.log(chalk.cyan(`保存路径: ${path.join(outputDir, name)}\n`));
        }

      } catch (error) {
        console.error(chalk.red('错误:', error instanceof Error ? error.message : '未知错误'));
        process.exit(1);
      }
    });
}
