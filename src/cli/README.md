# CLI 架构说明

## 架构升级概述

CLI 已从单文件架构（`index.ts` 1694行）升级为模块化架构，提高了可维护性和可扩展性。

## 目录结构

```
src/cli/
├── index.ts              # 主入口，只负责初始化和命令注册
├── commands/             # 命令实现（每个命令一个文件）
│   ├── create.ts        # create 命令 - 创建新小说
│   ├── status.ts        # status 命令 - 查看小说状态
│   ├── list.ts          # list 命令 - 列出所有小说
│   ├── continue.ts      # continue 命令 - 继续创作小说
│   ├── plan.ts          # plan 命令 - 生成小说规划
│   ├── plan-arc.ts      # plan-arc 命令 - 规划指定卷
│   └── write-arc.ts     # write-arc 命令 - 创作指定卷
├── prompts/             # 交互式输入（用户交互逻辑）
│   └── shared.ts        # 共享的输入函数
└── utils/               # 工具函数
    ├── scanner.ts       # 章节扫描工具
    └── status.ts        # 状态文本工具
```

## 优势

### 1. 单一职责原则
- 每个命令文件只负责一个命令的实现
- 每个工具函数只负责一个具体功能
- 交互逻辑与业务逻辑分离

### 2. 易于维护
- 修改一个命令不会影响其他命令
- 新增命令只需添加新的命令文件并注册
- 代码行数从1694行分散到多个小文件（平均每文件100-300行）

### 3. 可测试性
- 每个模块可以独立测试
- 命令逻辑与主程序解耦

### 4. 可扩展性
- 添加新命令只需：
  1. 在 `commands/` 目录创建新命令文件
  2. 在 `index.ts` 中注册命令
  3. 无需修改其他文件

## 如何添加新命令

### 步骤1：创建命令文件

在 `src/cli/commands/` 目录创建新文件，例如 `my-command.ts`：

```typescript
import { Command } from 'commander';
import chalk from 'chalk';

export function registerMyCommand(program: Command): void {
  program
    .command('my-command <name>')
    .description('我的命令描述')
    .option('-o, --option', '选项说明')
    .action(async (name, options) => {
      try {
        // 命令逻辑
        console.log(chalk.green(`执行命令: ${name}`));
      } catch (error) {
        console.error(chalk.red('错误:', error instanceof Error ? error.message : '未知错误'));
        process.exit(1);
      }
    });
}
```

### 步骤2：在入口注册命令

编辑 `src/cli/index.ts`，导入并注册新命令：

```typescript
import { registerMyCommand } from './commands/my-command';

// 在注册其他命令的位置添加
registerMyCommand(program);
```

### 步骤3：完成

无需修改其他任何文件，新命令即可使用：

```bash
npm run cli my-command "小说名称" --option
```

## 模块职责说明

### commands/ 目录
- **create.ts**: 小说创建全流程（世界观、角色、章节生成）
- **status.ts**: 查询单本小说状态
- **list.ts**: 列出所有小说
- **continue.ts**: 断点续写功能
- **plan.ts**: 生成小说规划（支持分卷模式）
- **plan-arc.ts**: 为特定卷生成章节规划
- **write-arc.ts**: 创作特定卷的所有章节

### prompts/ 目录
- **shared.ts**: 所有交互式输入函数
  - `interactiveInput()`: 完整交互式输入
  - `quickInput()`: 快速输入（用于测试）
  - `interactiveInputForPlan()`: plan命令专用输入
  - `quickInputForPlan()`: plan命令快速输入
  - `getStatusText()`: 状态文本转换

### utils/ 目录
- **scanner.ts**: `scanCompletedChapters()` - 扫描已完成章节
- **status.ts**: `getStatusText()` - 状态文本转换工具

## 最佳实践

### 1. 命令文件结构
每个命令文件应遵循以下结构：

```typescript
export function registerXxxCommand(program: Command): void {
  program
    .command('xxx [args...]')
    .description('命令描述')
    .option('-f, --flag', '选项说明')
    .action(async (args, options) => {
      try {
        // 1. 初始化
        const spinner = ora('初始化中...').start();
        
        // 2. 加载配置
        const config = await loadConfig();
        
        // 3. 执行业务逻辑
        // ...
        
        spinner.succeed('完成');
      } catch (error) {
        console.error(chalk.red('错误:', error instanceof Error ? error.message : '未知错误'));
        process.exit(1);
      }
    });
}
```

### 2. 错误处理
- 所有命令必须包含 try-catch 块
- 错误信息应清晰明了
- 使用 `process.exit(1)` 表示失败

### 3. 用户反馈
- 使用 `ora` 显示加载状态
- 使用 `chalk` 彩色输出
- 重要步骤使用 `console.log` 提示

### 4. 代码复用
- 共享逻辑应提取到 prompts/ 或 utils/ 目录
- 避免在多个命令间复制代码
- 使用函数参数实现定制化

## 与旧架构对比

| 特性 | 旧架构 | 新架构 |
|------|--------|--------|
| 文件数量 | 1个文件 | 11个文件 |
| 平均文件大小 | 1694行 | 100-300行 |
| 添加命令影响范围 | 修改大文件，风险高 | 新增小文件，风险低 |
| 可维护性 | 低 | 高 |
| 可测试性 | 低 | 高 |
| 可扩展性 | 困难 | 容易 |

## 注意事项

1. **导入路径**: 所有内部导入应使用相对路径（如 `../../models/novel`）
2. **类型定义**: 保持类型安全，使用 TypeScript 接口和类型
3. **依赖管理**: 每个命令文件只导入自己需要的模块
4. **异步处理**: 所有文件操作和LLM调用必须正确处理异步

## 总结

新的模块化架构使 CLI 更易于维护、测试和扩展。每个命令都是独立的模块，修改一个命令不会影响其他命令，大大提高了代码的健壮性和可维护性。
