import inquirer from 'inquirer';
import chalk from 'chalk';
import { NovelConfig } from '../../models/novel';

/**
 * 获取状态文本
 */
export function getStatusText(status: string): string {
  const statusMap: Record<string, string> = {
    'not_started': '未开始',
    'partial': '进行中',
    'completed': '已完成'
  };
  return statusMap[status] || status;
}

/**
 * 交互式输入 - 完整版
 */
export async function interactiveInput(): Promise<NovelConfig> {
  console.log(chalk.cyan('\n=== 创建新小说 ===\n'));

  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'name',
      message: '小说名称:',
      validate: (input: string) => input.trim().length > 0 || '小说名称不能为空'
    },
    {
      type: 'input',
      name: 'description',
      message: '小说介绍:',
      validate: (input: string) => input.trim().length > 0 || '小说介绍不能为空'
    },
    {
      type: 'list',
      name: 'genre',
      message: '小说类型:',
      choices: ['玄幻', '都市', '科幻', '言情', '武侠', '悬疑']
    },
    {
      type: 'input',
      name: 'targetReaders',
      message: '目标读者:',
      default: '青年'
    },
    {
      type: 'number',
      name: 'targetWordCount',
      message: '目标字数:',
      default: 10000,
      validate: (input: number) => input >= 10000 || '目标字数至少1000'
    },
    {
      type: 'editor',
      name: 'summary',
      message: '小说简介 (将在编辑器中打开):',
      default: '一个关于冒险的故事'
    }
  ]);

  console.log(chalk.cyan('\n=== 主角设计 ==='));

  const protagonist = await inquirer.prompt([
    {
      type: 'input',
      name: 'name',
      message: '主角姓名:',
      validate: (input: string) => input.trim().length > 0 || '主角姓名不能为空'
    },
    {
      type: 'number',
      name: 'age',
      message: '主角年龄:',
      default: 20
    },
    {
      type: 'input',
      name: 'personality',
      message: '主角性格:',
      default: '勇敢、善良'
    },
    {
      type: 'input',
      name: 'background',
      message: '主角背景:',
      validate: (input: string) => input.trim().length > 0 || '主角背景不能为空'
    }
  ]);

  return {
    name: answers.name,
    description: answers.description,
    genre: answers.genre,
    targetReaders: answers.targetReaders,
    targetWordCount: answers.targetWordCount,
    summary: answers.summary,
    protagonist: {
      name: protagonist.name,
      age: protagonist.age,
      personality: [protagonist.personality],
      background: protagonist.background,
      abilities: [],
      role: 'main',
      relationships: {}
    },
    createdAt: new Date(),
    status: 'init'
  };
}

/**
 * 快速输入 - 简化版
 */
export async function quickInput(): Promise<NovelConfig> {
  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'name',
      message: '小说名称:',
      default: '测试小说'
    },
    {
      type: 'input',
      name: 'genre',
      message: '小说类型:',
      default: '玄幻'
    },
    {
      type: 'input',
      name: 'summary',
      message: '小说简介:',
      default: '一个关于冒险的故事'
    },
    {
      type: 'input',
      name: 'narrativeTone',
      message: '叙事基调（可选）：主角性格/行事风格/核心设定，如"林默直接开舔就变强，无内心斗争"',
      default: ''
    }
  ]);

  return {
    name: answers.name,
    description: '测试描述',
    genre: answers.genre,
    targetReaders: '青年',
    targetWordCount: 100000,
    summary: answers.summary,
    narrativeTone: answers.narrativeTone,
    protagonist: {
      name: '主角',
      age: 20,
      personality: ['勇敢'],
      background: '普通少年',
      abilities: [],
      role: 'main',
      relationships: {}
    },
    createdAt: new Date(),
    status: 'init'
  };
}

/**
 * 交互式输入（用于plan命令，不询问名称）
 */
export async function interactiveInputForPlan(name: string): Promise<NovelConfig> {
  console.log(chalk.cyan('\n=== 创建新小说 ===\n'));
  console.log(chalk.cyan(`小说名称: ${name}\n`));

  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'description',
      message: '小说介绍:',
      validate: (input: string) => input.trim().length > 0 || '小说介绍不能为空'
    },
    {
      type: 'list',
      name: 'genre',
      message: '小说类型:',
      choices: ['玄幻', '都市', '科幻', '言情', '武侠', '悬疑']
    },
    {
      type: 'input',
      name: 'targetReaders',
      message: '目标读者:',
      default: '青年'
    },
    {
      type: 'editor',
      name: 'summary',
      message: '小说简介 (将在编辑器中打开):',
      default: '一个关于冒险的故事'
    },
    {
      type: 'editor',
      name: 'narrativeTone',
      message: '叙事基调（可选，将在编辑器中打开）：主角性格/行事风格/核心设定',
      default: ''
    },
    {
      type: 'input',
      name: 'targetWordCount',
      message: '小说总字数（留空默认10000字）:',
      default: '10000',
      filter: (input: string) => {
        const trimmed = input.trim();
        return trimmed === '' ? '10000' : trimmed;
      },
      validate: (input: string) => {
        const num = parseInt(input);
        return !isNaN(num) && num > 0 || '请输入有效的字数';
      }
    },
    {
      type: 'input',
      name: 'protagonistName',
      message: '主角姓名（留空默认"主角"）:',
      default: '主角'
    },
    {
      type: 'input',
      name: 'protagonistPersonality',
      message: '主角性格（多个用逗号分隔，留空默认"勇敢"）:',
      default: '勇敢',
      filter: (input: string) => {
        const trimmed = input.trim();
        if (trimmed === '') return '勇敢';
        return trimmed;
      }
    },
    {
      type: 'input',
      name: 'protagonistBackground',
      message: '主角背景（留空默认"待设定"）:',
      default: '待设定'
    }
  ]);

  return {
    name,
    description: answers.description,
    genre: answers.genre,
    targetReaders: answers.targetReaders,
    targetWordCount: parseInt(answers.targetWordCount),
    summary: answers.summary,
    narrativeTone: answers.narrativeTone || '',
    protagonist: {
      name: answers.protagonistName,
      age: 20,
      personality: answers.protagonistPersonality.split(/[,，]/).map(p => p.trim()),
      background: answers.protagonistBackground,
      abilities: [],
      role: 'main',
      relationships: {}
    },
    createdAt: new Date(),
    status: 'init'
  };
}

/**
 * 快速输入（用于plan命令，不询问名称）
 */
export async function quickInputForPlan(name: string): Promise<NovelConfig> {
  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'genre',
      message: '小说类型:',
      default: '玄幻'
    },
    {
      type: 'editor',
      name: 'summary',
      message: '小说简介 (将在编辑器中打开):',
      default: '一个关于冒险的故事'
    },
    {
      type: 'editor',
      name: 'narrativeTone',
      message: '叙事基调（可选，将在编辑器中打开）：主角性格/行事风格/核心设定',
      default: ''
    },
    {
      type: 'input',
      name: 'targetWordCount',
      message: '小说总字数（留空默认10000字）:',
      default: '10000',
      filter: (input: string) => {
        const trimmed = input.trim();
        return trimmed === '' ? '10000' : trimmed;
      },
      validate: (input: string) => {
        const num = parseInt(input);
        return !isNaN(num) && num > 0 || '请输入有效的字数';
      }
    },
    {
      type: 'input',
      name: 'protagonistPersonality',
      message: '主角性格（多个用逗号分隔，留空默认"勇敢"）:',
      default: '勇敢',
      filter: (input: string) => {
        const trimmed = input.trim();
        if (trimmed === '') return '勇敢';
        return trimmed;
      }
    },
    {
      type: 'input',
      name: 'protagonistBackground',
      message: '主角背景（留空默认"待设定"）:',
      default: '待设定'
    }
  ]);

  return {
    name,
    description: '测试描述',
    genre: answers.genre,
    targetReaders: '青年',
    targetWordCount: parseInt(answers.targetWordCount),
    summary: answers.summary,
    narrativeTone: answers.narrativeTone || '',
    protagonist: {
      name: '主角',
      age: 20,
      personality: answers.protagonistPersonality.split(/[,，]/).map(p => p.trim()),
      background: answers.protagonistBackground,
      abilities: [],
      role: 'main',
      relationships: {}
    },
    createdAt: new Date(),
    status: 'init'
  };
}
