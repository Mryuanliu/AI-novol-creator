import * as fsp from 'fs/promises';
import * as path from 'path';
import chalk from 'chalk';

/**
 * 扫描已完成的章节
 */
export async function scanCompletedChapters(novelDir: string): Promise<number[]> {
  const completed: number[] = [];

  try {
    const files = await fsp.readdir(novelDir);

    for (const file of files) {
      // 匹配章节文件格式: NN_标题.md 或 N_标题.md
      const match = file.match(/^(\d{1,2})_.+\.md$/);
      if (match) {
        const chapterNumber = parseInt(match[1], 10);
        completed.push(chapterNumber);
      }
    }
    
    // 去重并排序
    return [...new Set(completed)].sort((a, b) => a - b);
  } catch (error) {
    console.warn(chalk.yellow(`警告: 无法扫描章节目录 ${novelDir}`));
    return [];
  }
}
