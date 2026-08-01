import * as path from 'path';
import ora from 'ora';
import chalk from 'chalk';
import { Command } from 'commander';
import { NovelConfig } from '../../models/novel';
import { NovelWorkflow } from '../../orchestrator/workflow';
import { WorldviewAgent } from '../../agents/worldview';
import { CharacterAgent } from '../../agents/character';
import { ChapterPlannerAgent } from '../../agents/chapter';
import { ArcPlannerAgent } from '../../agents/arc_planner';
import { CreativeAgent } from '../../agents/creative';
import { ConsistencyCheckAgent } from '../../agents/consistency';
import { LLMClientFactory } from '../../llm/client';
import { loadConfig, getApiKey } from '../../utils/config';
import { interactiveInput, quickInput } from '../prompts/shared';

export function registerCreateCommand(program: Command): void {
  program
    .command('create')
    .option('-i, --interactive', '交互式输入')
    .option('-c, --config <path>', '配置文件路径')
    .option('--provider <provider>', 'LLM提供商', 'deepseek')
    .option('--model <model>', 'LLM模型', 'deepseek-chat')
    .option('--base-url <url>', 'LLM Base URL', 'https://api.deepseek.com')
    .action(async (options) => {
      try {
        const spinner = ora('初始化中...').start();

        // 加载配置
        const config = await loadConfig(options.config);

        // 获取API密钥
        try {
          getApiKey(options.provider);
          spinner.succeed('API密钥已配置');
        } catch (error) {
          spinner.fail('API密钥未配置');
          console.error(chalk.red(`错误: ${error instanceof Error ? error.message : '未知错误'}`));
          console.error(chalk.yellow('请设置环境变量 OPENAI_API_KEY、ANTHROPIC_API_KEY 或 DEEPSEEK_API_KEY'));
          process.exit(1);
        }

        let novelConfig: NovelConfig;

        if (options.interactive) {
          spinner.stop();
          novelConfig = await interactiveInput();
        } else {
          novelConfig = await quickInput();
        }

        spinner.succeed(chalk.green(`开始创作小说: ${novelConfig.name}`));

        // 初始化LLM客户端
        const apiKey = getApiKey(options.provider);
        const llmClient = LLMClientFactory.createClient(
          options.provider as any,
          apiKey,
          options.model,
          options.baseUrl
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

        // 初始化辅助服务
        const outputDir = path.join(process.cwd(), config.novel?.outputDir || 'output/novels');
        await workflow.initialize(outputDir, novelConfig.name);

        // 执行工作流
        const startTime = Date.now();
        const result = await workflow.run({
          novelConfig,
          outputDir
        });
        const endTime = Date.now();
        const duration = ((endTime - startTime) / 1000).toFixed(2);

        // 清理资源
        await workflow.cleanup();

        if (result.currentStep === 'completed') {
          spinner.succeed(chalk.green('\n✓ 小说创作完成！'));
          console.log(chalk.cyan(`\n耗时: ${duration}秒`));
          console.log(chalk.cyan(`保存路径: ${path.join(outputDir, novelConfig.name)}`));
          
          // 显示功能状态
          console.log(chalk.cyan('\n生成的内容:'));
          console.log(chalk.green('  ✓ 世界观设定'));
          console.log(chalk.green('  ✓ 人物关系图'));
          console.log(chalk.green('  ✓ 章节规划'));
          console.log(chalk.green('  ✓ 章节内容'));
          
          if (config.vector_store?.enabled !== false) {
            console.log(chalk.cyan('  ✓ 向量索引 (用于上下文检索)'));
          }
          
          if (config.character_state?.enabled !== false) {
            console.log(chalk.cyan('  ✓ 角色状态追踪'));
          }
          
          if (config.consistency_check?.enabled !== false) {
            console.log(chalk.cyan('  ✓ 一致性检查报告'));
          }
        } else {
          spinner.fail('创作未完成');
          console.log(chalk.yellow(`当前状态: ${result.currentStep}`));
        }

      } catch (error) {
        ora('运行中...').fail(chalk.red('创作失败'));
        console.error(chalk.red(error instanceof Error ? error.message : '未知错误'));
        process.exit(1);
      }
    });
}
