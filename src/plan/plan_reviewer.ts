// src/plan/plan_reviewer.ts
import inquirer from 'inquirer';
import chalk from 'chalk';
import * as fs from 'fs/promises';
import * as path from 'path';
import { PlanData } from './plan_manager';
import { spawn } from 'child_process';

/**
 * 规划审核器
 */
export class PlanReviewer {
  private planDir: string;
  private editorCommand: string;

  constructor(planDir: string, editorCommand: string = 'code') {
    this.planDir = planDir;
    this.editorCommand = editorCommand;
  }

  /**
   * 执行完整的审核流程
   */
  async review(): Promise<{ confirmed: boolean; modified: boolean }> {
    console.log(chalk.cyan('\n📋 开始审核规划内容...\n'));

    let modified = false;
    let worldviewConfirmed = false;
    let charactersConfirmed = false;
    let arcsConfirmed = true; // 如果没有分卷，默认确认
    let chaptersConfirmed = false;

    // 审核世界观
    worldviewConfirmed = await this.reviewItem('世界观设定', 'worldview.yaml', async () => {
      const worldview = await this.previewWorldview();
      return worldview;
    });

    if (!worldviewConfirmed) {
      return { confirmed: false, modified };
    }

    // 审核角色
    charactersConfirmed = await this.reviewItem('角色设定', 'characters.yaml', async () => {
      const characters = await this.previewCharacters();
      return characters;
    });

    if (!charactersConfirmed) {
      return { confirmed: false, modified };
    }

    // 审核分卷（如果有）
    const hasArcs = await this.hasArcs();
    if (hasArcs) {
      arcsConfirmed = await this.reviewItem('分卷规划', 'arcs.yaml', async () => {
        const arcs = await this.previewArcs();
        return arcs;
      });

      if (!arcsConfirmed) {
        return { confirmed: false, modified };
      }
    }

    // 审核章节规划
    chaptersConfirmed = await this.reviewItem('章节规划', 'chapters.yaml', async () => {
      const chapters = await this.previewChapters();
      return chapters;
    });

    if (!chaptersConfirmed) {
      return { confirmed: false, modified };
    }

    // 最终确认
    const { confirmed } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'confirmed',
        message: chalk.yellow('所有规划内容已审核完成，是否确认并开始创作？'),
        default: true
      }
    ]);

    return { confirmed, modified };
  }

  /**
   * 审核单个项目
   */
  private async reviewItem<T>(
    title: string,
    fileName: string,
    previewFn: () => Promise<T>
  ): Promise<boolean> {
    console.log(chalk.cyan(`\n=== ${title} ===`));

    while (true) {
      const { action } = await inquirer.prompt([
        {
          type: 'list',
          name: 'action',
          message: `${title}:`,
          choices: [
            { name: '👁️  查看完整内容', value: 'view' },
            { name: '✏️  编辑配置文件', value: 'edit' },
            { name: '📄 预览摘要', value: 'summary' },
            { name: '⏭️  跳过并继续', value: 'skip' },
            { name: '❌ 取消', value: 'cancel' }
          ]
        }
      ]);

      if (action === 'cancel') {
        console.log(chalk.red('已取消'));
        return false;
      }

      if (action === 'skip') {
        console.log(chalk.green(`✓ 已跳过 ${title}`));
        return true;
      }

      if (action === 'view') {
        const content = await previewFn();
        console.log('\n' + chalk.gray(content));
        await this.pause();
      } else if (action === 'edit') {
        const edited = await this.editFile(fileName);
        if (edited) {
          console.log(chalk.green(`✓ ${title} 已修改`));
        }
      } else if (action === 'summary') {
        const content = await previewFn();
        const summary = this.summarize(content, title);
        console.log('\n' + chalk.cyan(summary));
      }
    }
  }

  /**
   * 预览世界观
   */
  private async previewWorldview(): Promise<string> {
    const filePath = path.join(this.planDir, 'worldview.yaml');
    const content = await fs.readFile(filePath, 'utf-8');
    return content;
  }

  /**
   * 预览角色
   */
  private async previewCharacters(): Promise<string> {
    const filePath = path.join(this.planDir, 'characters.yaml');
    const content = await fs.readFile(filePath, 'utf-8');
    return content;
  }

  /**
   * 预览分卷
   */
  private async previewArcs(): Promise<string> {
    const filePath = path.join(this.planDir, 'arcs.yaml');
    const content = await fs.readFile(filePath, 'utf-8');
    return content;
  }

  /**
   * 预览章节
   */
  private async previewChapters(): Promise<string> {
    const filePath = path.join(this.planDir, 'chapters.yaml');
    const content = await fs.readFile(filePath, 'utf-8');
    return content;
  }

  /**
   * 检查是否有分卷规划
   */
  private async hasArcs(): Promise<boolean> {
    try {
      const filePath = path.join(this.planDir, 'arcs.yaml');
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 编辑文件
   */
  private async editFile(fileName: string): Promise<boolean> {
    const filePath = path.join(this.planDir, fileName);

    console.log(chalk.cyan(`\n正在打开编辑器: ${filePath}\n`));

    try {
      await new Promise<void>((resolve, reject) => {
        const editor = spawn(this.editorCommand, [filePath], {
          stdio: 'inherit',
          shell: true
        });

        editor.on('close', (code) => {
          if (code === 0) {
            resolve();
          } else {
            reject(new Error(`编辑器退出代码: ${code}`));
          }
        });

        editor.on('error', reject);
      });

      console.log(chalk.green('✓ 编辑已完成\n'));
      return true;
    } catch (error) {
      console.log(chalk.red(`无法打开编辑器: ${error}`));
      console.log(chalk.yellow('请手动编辑文件:'), chalk.cyan(filePath));
      console.log(chalk.gray('按 Enter 继续...'));
      await this.pause();
      return false;
    }
  }

  /**
   * 生成摘要
   */
  private summarize(content: any, type: string): string {
    switch (type) {
      case '世界观设定':
        return `
时代背景: ${content['时代背景'] || '未知'}
地理环境: ${Array.isArray(content['地理环境']) ? content['地理环境'].slice(0, 3).join(', ') + '...' : '无'}
历史背景: ${this.truncate(content['历史背景'], 100)}
修炼体系: ${Array.isArray(content['修炼体系']) ? content['修炼体系'].join(', ') : '无'}
        `.trim();

      case '角色设定':
        if (content.characters && Array.isArray(content.characters)) {
          const charNames = content.characters.map((c: any) => c.name).join(', ');
          return `
角色数量: ${content.characters.length}
角色列表: ${charNames}
          `.trim();
        }
        return '无角色信息';

      case '分卷规划':
        if (content.arcs && Array.isArray(content.arcs)) {
          return `
分卷数量: ${content.arcs.length}
${content.arcs.map((arc: any, i: number) =>
  `  卷${i + 1}: ${arc.title} (${arc.targetChapters}章)`
).join('\n')}
          `.trim();
        }
        return '无分卷规划';

      case '章节规划':
        if (content.chapters && Array.isArray(content.chapters)) {
          return `
章节数量: ${content.chapters.length}
前3章节:
${content.chapters.slice(0, 3).map((ch: any) =>
  `  第${ch.chapterNumber}章: ${ch.title}`
).join('\n')}
          `.trim();
        }
        return '无章节规划';

      default:
        return String(content).substring(0, 500);
    }
  }

  /**
   * 截断文本
   */
  private truncate(text: string, maxLength: number): string {
    if (!text) return '';
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
  }

  /**
   * 暂停等待用户
   */
  private async pause(): Promise<void> {
    await inquirer.prompt([
      {
        type: 'input',
        name: 'continue',
        message: '按 Enter 继续...'
      }
    ]);
  }
}
