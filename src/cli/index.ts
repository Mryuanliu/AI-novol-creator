#!/usr/bin/env node
import * as fs from 'fs';
import * as path from 'path';
import { Command } from 'commander';

// 手动加载.env文件
const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf-8');
  const lines = envContent.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const [key, ...valueParts] = trimmed.split('=');
      if (key && valueParts.length > 0) {
        const value = valueParts.join('=').replace(/^("|')|("|')$/g, '').trim();
        process.env[key.trim()] = value;
      }
    }
  }
}

import { registerCreateCommand } from './commands/create';
import { registerStatusCommand } from './commands/status';
import { registerListCommand } from './commands/list';
import { registerContinueCommand } from './commands/continue';
import { registerPlanCommand } from './commands/plan';
import { registerPlanArcCommand } from './commands/plan-arc';
import { registerWriteArcCommand } from './commands/write-arc';

const program = new Command();

program
  .name('ai-novel')
  .description('AI-Novel: 多Agent智能体协作的小说生成工具')
  .version('1.0.0');

// 注册所有命令
registerCreateCommand(program);
registerStatusCommand(program);
registerListCommand(program);
registerContinueCommand(program);
registerPlanCommand(program);
registerPlanArcCommand(program);
registerWriteArcCommand(program);

program.parse();
