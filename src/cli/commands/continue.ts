import * as path from 'path';
import ora from 'ora';
import chalk from 'chalk';
import inquirer from 'inquirer';
import { Command } from 'commander';
import { NovelWorkflow } from '../../orchestrator/workflow';
import { WorldviewAgent } from '../../agents/worldview';
import { CharacterAgent } from '../../agents/character';
import { ChapterPlannerAgent } from '../../agents/chapter';
import { ArcPlannerAgent } from '../../agents/arc_planner';
import { CreativeAgent } from '../../agents/creative';
import { ConsistencyCheckAgent } from '../../agents/consistency';
import { LLMClientFactory } from '../../llm/client';
import { loadConfig, getApiKey } from '../../utils/config';
import { ResumeOptions } from '../../resume/novel_resumer';
import { NovelStateDetector } from '../../state/novel_state';
import { getStatusText } from '../utils/status';

export function registerContinueCommand(program: Command): void {
  program
    .command('continue')
    .description('继续创作已有小说')
    .argument('[novel-name]', '小说名称（可选，未指定则选择）')
    .option('-c, --chapter <number>', '从指定章节开始')
    .option('-r, --regenerate-worldview', '重新生成世界观')
    .option('--regenerate-characters', '重新生成角色')
    .option('--regenerate-chapters', '重新生成章节规划')
    .option('-y, --yes', '跳过确认直接开始')
    .action(async (novelName, options) => {
      try {
        const spinner = ora('初始化中...').start();

        // 加载配置
        const config = await loadConfig();

        // 获取API密钥
        try {
          getApiKey('deepseek');
          spinner.succeed('API密钥已配置');
        } catch (error) {
          spinner.fail('API密钥未配置');
          console.error(chalk.red(`错误: ${error instanceof Error ? error.message : '未知错误'}`));
          console.error(chalk.yellow('请设置环境变量 DEEPSEEK_API_KEY'));
          process.exit(1);
        }

        const stateDetector = new NovelStateDetector();

        // 如果没有指定小说名称，让用户选择
        if (!novelName) {
          spinner.stop();
          const novels = await stateDetector.listNovels();

          if (novels.length === 0) {
            console.log(chalk.yellow('\n暂无小说，请先使用 create 命令创建\n'));
            return;
          }

          const answers = await inquirer.prompt([
            {
              type: 'list',
              name: 'novel',
              message: '选择要继续创作的小说:',
              choices: novels.map((n: any) => ({
                name: `${n.name} (${n.completedChapters}/${n.totalChapters || '?'} 章) - ${getStatusText(n.status)}`,
                value: n.name
              }))
            }
          ]);
          novelName = answers.novel;
          spinner.start();
        }

        // 检测小说状态
        const state = await stateDetector.detectState(novelName!);
        spinner.stop();

        if (state.status === 'completed') {
          console.log(chalk.yellow('\n该小说已完成创作\n'));
          return;
        }

        // 显示当前状态
        console.log(chalk.cyan(`\n小说状态: ${novelName}\n`));
        console.log(`  已完成: ${state.completedChapters.length} 章`);
        if (state.completedChapters.length > 0) {
          console.log(`  已完成章节: ${state.completedChapters.join(', ')}`);
        }
        console.log(`  下一章: 第 ${state.nextChapterToWrite} 章`);
        console.log(`  世界观: ${state.hasWorldview ? '✓' : '✗'}`);
        console.log(`  角色: ${state.hasCharacters ? '✓' : '✗'}`);
        console.log(`  章节规划: ${state.hasChapterPlan ? '✓' : '✗'}`);
        console.log(`  元数据: ${state.hasMetadata ? '✓' : '✗'}`);

        // 确认继续创作（除非使用了 --yes 选项）
        if (!options.yes) {
          const confirm = await inquirer.prompt([
            {
              type: 'confirm',
              name: 'proceed',
              message: '是否继续创作?',
              default: true
            }
          ]);

          if (!confirm.proceed) {
            console.log(chalk.yellow('\n已取消\n'));
            return;
          }
        }

        // 初始化LLM客户端
        const apiKey = getApiKey('deepseek');
        const llmClient = LLMClientFactory.createClient(
          'deepseek',
          apiKey,
          'deepseek-chat',
          'https://api.deepseek.com'
        );

        // 初始化agents
        const agents = new Map<string, any>([
          ['worldview', new WorldviewAgent(llmClient, config.agents?.worldview || {})],
          ['character', new CharacterAgent(llmClient, config.agents?.character || {})],
          ['chapter', new ChapterPlannerAgent(llmClient, config.agents?.chapter || {})],
          ['arc', new ArcPlannerAgent(llmClient, config.agents?.arc || {})],
          ['creative', new CreativeAgent(llmClient, config.agents?.creative || {})]
        ]);

        // 添加一致性检查agent（如果启用）
        if (config.consistency_check?.enabled !== false) {
          agents.set('consistency', new ConsistencyCheckAgent(llmClient, {
            enabled: true,
            options: config.consistency_check
          }));
          console.log(chalk.green('✓ 一致性检查已启用'));
        }

        // 创建工作流
        const workflow = new NovelWorkflow(agents);

        // 构建继续创作选项
        const resumeOptions: ResumeOptions = {
          novelName: novelName!,
          fromChapter: options.chapter ? parseInt(options.chapter) : undefined,
          regenerateWorldview: options.regenerateWorldview,
          regenerateCharacters: options.regenerateCharacters,
          regenerateChapterPlan: options.regenerateChapters
        };

        // 执行继续创作
        const startTime = Date.now();
        await workflow.resume(resumeOptions);
        const endTime = Date.now();
        const duration = ((endTime - startTime) / 1000).toFixed(2);

        console.log(chalk.cyan(`\n耗时: ${duration}秒`));

      } catch (error) {
        ora('运行中...').fail(chalk.red('继续创作失败'));
        console.error(chalk.red(error instanceof Error ? error.message : '未知错误'));
        process.exit(1);
      }
    });
}
