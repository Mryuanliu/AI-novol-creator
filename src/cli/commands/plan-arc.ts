import * as path from 'path';
import ora from 'ora';
import chalk from 'chalk';
import inquirer from 'inquirer';
import { Command } from 'commander';
import { NovelWorkflow } from '../../orchestrator/workflow';
import { ChapterPlannerAgent } from '../../agents/chapter';
import { LLMClientFactory } from '../../llm/client';
import { loadConfig, getApiKey } from '../../utils/config';
import { PlanManager } from '../../plan/plan_manager';

export function registerPlanArcCommand(program: Command): void {
  program
    .command('plan-arc <name>')
    .description('规划指定卷的章节（渐进式创作）')
    .option('-a, --arc <number>', '卷号（留空则选择）')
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
          const plannedChapters = planData.chapters.filter(
            (ch: any) => ch.chapterNumber >= arc.startChapter && ch.chapterNumber <= arc.endChapter
          );
          const status = plannedChapters.length > 0 ? chalk.green(`✓ 已规划 ${plannedChapters.length} 章`) : chalk.yellow('未规划');
          console.log(`  卷 ${arc.arcNumber}: ${chalk.bold(arc.title)}`);
          console.log(`    章节: ${arc.startChapter}-${arc.endChapter} (${arc.targetChapters}章)`);
          console.log(`    状态: ${status}`);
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
              message: '选择要规划的卷:',
              choices: planData.arcs.map((a: any) => ({
                name: `卷${a.arcNumber}: ${a.title} (${a.startChapter}-${a.endChapter}章)`,
                value: a.arcNumber
              }))
            }
          ]);
          selectedArc = planData.arcs.find((a: any) => a.arcNumber === arcNumber);
        }

        console.log(chalk.cyan(`\n将规划: 卷${selectedArc.arcNumber} ${selectedArc.title}\n`));

        // 确认
        const { confirmed } = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'confirmed',
            message: chalk.yellow('是否开始规划？'),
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
          ['chapter', new ChapterPlannerAgent(llmClient, config.agents?.chapter || {})]
        ]);

        // 创建工作流
        const workflow = new NovelWorkflow(agents);

        // 初始化辅助服务
        await workflow.initialize(outputDir, name);

        // 构建初始状态
        const state = {
          novelConfig: {
            name,
            genre: planData.metadata.novelName,
            targetWordCount: 100000,
            targetReaders: '大众',
            summary: planData.worldview['历史背景'] || ''
          },
          worldview: planData.worldview,
          characters: planData.characters,
          arcs: planData.arcs,
          arcOutline: planData.arcOutline,
          chapters: planData.chapters,
          outputDir
        } as any;

        // 规划指定卷
        await workflow.planChaptersForArc(state, selectedArc);

        // 保存更新后的规划（只更新 chapters）
        await planManager.saveChapters(state.chapters || []);
        await planManager.saveMetadata({
          ...planData.metadata,
          lastModified: new Date().toISOString()
        });

        console.log(chalk.green(`\n✓ 卷${selectedArc.arcNumber}规划完成！\n`));
        console.log(chalk.cyan(`规划文件: ${path.join(outputDir, name, 'plan')}\n`));

        await workflow.cleanup();

      } catch (error) {
        console.error(chalk.red('错误:', error instanceof Error ? error.message : '未知错误'));
        process.exit(1);
      }
    });
}
