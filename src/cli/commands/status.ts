import * as path from 'path';
import chalk from 'chalk';
import { Command } from 'commander';
import { fileExists, readFile } from '../../utils/file';
import { getStatusText } from '../utils/status';

export function registerStatusCommand(program: Command): void {
  program
    .command('status')
    .argument('<novel-name>', '小说名称')
    .action(async (novelName) => {
      try {
        console.log(chalk.cyan(`\n查看小说状态: ${novelName}\n`));

        const metadataPath = path.join(
          process.cwd(),
          'output/novels',
          novelName,
          'metadata.json'
        );

        if (!(await fileExists(metadataPath))) {
          console.log(chalk.yellow('未找到小说数据'));
          return;
        }

        const metadata = await readFile(metadataPath);
        const data = JSON.parse(metadata);

        console.log(chalk.green('小说信息:'));
        console.log(`  名称: ${data.novelConfig.name}`);
        console.log(`  类型: ${data.novelConfig.genre}`);
        console.log(`  目标字数: ${data.novelConfig.targetWordCount}`);
        console.log(`  状态: ${data.status}`);
        console.log(`  创建时间: ${data.createdAt}`);

        if (data.chapters) {
          console.log(chalk.green('\n章节进度:'));
          console.log(`  总章节数: ${data.chapters.length}`);

          // 检查已完成的章节
          const novelDir = path.join(process.cwd(), 'output/novels', novelName);
          const completed = data.chapters.filter((ch: any) => {
            const fileName = `${ch.chapterNumber.toString().padStart(2, '0')}_${ch.title}.md`;
            const filePath = path.join(novelDir, fileName);
            return require('fs').existsSync(filePath);
          });

          console.log(`  已完成: ${completed.length}章`);
        }

      } catch (error) {
        console.error(chalk.red(error instanceof Error ? error.message : '未知错误'));
      }
    });
}
