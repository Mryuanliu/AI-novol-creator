import chalk from 'chalk';
import { Command } from 'commander';
import { NovelStateDetector } from '../../state/novel_state';
import { getStatusText } from '../utils/status';

export function registerListCommand(program: Command): void {
  program
    .command('list')
    .description('列出所有小说')
    .action(async () => {
      try {
        const stateDetector = new NovelStateDetector();
        const novels = await stateDetector.listNovels();

        if (novels.length === 0) {
          console.log(chalk.yellow('\n暂无小说，请先使用 create 命令创建\n'));
          return;
        }

        console.log(chalk.cyan('\n小说列表:\n'));

        for (const novel of novels) {
          console.log(chalk.green(`  📚 ${novel.name}`));
          console.log(`    类型: ${novel.genre || '未分类'}`);
          console.log(`    进度: ${novel.completedChapters}/${novel.totalChapters || '?'} 章`);
          console.log(`    状态: ${getStatusText(novel.status)}`);
          if (novel.lastModified) {
            console.log(`    最后修改: ${novel.lastModified.toLocaleString('zh-CN')}`);
          }
          console.log();
        }

      } catch (error) {
        console.error(chalk.red(error instanceof Error ? error.message : '未知错误'));
      }
    });
}
