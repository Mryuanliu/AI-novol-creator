# AI-Novel Agent

一个基于多智能体协作的AI小说生成CLI工具，通过多个专门的agent协同工作，自动完成小说从构思到创作的全流程。

## ✨ 核心特性

- 🤖 **多Agent协作** - 5个专业Agent协同工作，各司其职
- 📚 **智能向量检索** - 自动提取章节上下文，保证内容连贯性
- 👥 **角色状态追踪** - 实时追踪角色状态变化，保持角色一致性
- ✅ **一致性检查** - 自动检测世界观、角色、情节的一致性问题
- 🎨 **人物关系图** - 自动构建和维护角色关系网络
- 📝 **Markdown输出** - 生成格式良好的文档，便于编辑
- ⚡ **混合Embedding** - 支持本地和在线Embedding服务

## 功能概述

通过CLI命令行工具，用户输入小说基本信息后，系统调用大模型进行任务拆解，并协调多个agent完成小说创作：

1. **世界观构建** - 生成世界观和背景文档（MD格式）
2. **角色设计** - 创建角色信息并维护人物关系图
3. **章节规划** - 制定详细的章节计划和内容概要
4. **场景构建** - 设计具体的故事场景和细节
5. **小说创作** - 基于以上信息生成完整小说章节
6. **向量检索** - 自动提取相关章节内容作为上下文
7. **状态追踪** - 记录角色在每章中的状态变化
8. **一致性检查** - 检测并报告内容一致性问题
9. **文档输出** - 每章独立保存为MD文档

## 技术架构

### 核心架构图

```
┌─────────────────────────────────────────────────────────────┐
│                         CLI Interface                        │
│                    (用户交互与命令行入口)                      │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│                    Task Orchestrator                          │
│                  (任务编排与流程控制)                          │
└────┬────────┬────────┬────────┬────────┬────────┬───────────┘
     │        │        │        │        │        │
     ▼        ▼        ▼        ▼        ▼        ▼
┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐
│Worldview│ │ Character│ │ Chapter  │ │  Scene  │ │ Creative│
│  Agent  │ │  Agent  │ │ Planner │ │ Builder │ │  Agent  │
└─────────┘ └─────────┘ └─────────┘ └─────────┘ └─────────┘
     │           │           │           │           │
     └───────────┴───────────┴───────────┴───────────┘
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
┌─────────────┐ ┌──────────┐ ┌──────────────┐
│Vector Store│ │Char State│ │Consistency   │
│(Embedding) │ │Tracker   │ │Check Agent   │
└─────────────┘ └──────────┘ └──────────────┘
```

### 技术栈

- **开发语言**: TypeScript / Node.js 18+
- **CLI框架**: Commander.js / Inquirer.js / Chalk / Ora
- **LLM集成**: OpenAI SDK / Anthropic SDK / LangChain.js
- **Agent框架**: LangChain.js / LangGraph.js
- **数据存储**: JSON / YAML
- **图数据库**: graphlib (人物关系图)
- **配置管理**: zod (数据验证) / convict
- **文档处理**: Markdown (markd)

### 目录结构

```
ai-novel/
├── src/
│   ├── cli/                 # CLI命令行入口
│   │   ├── index.ts        # 主入口
│   │   └── commands.ts     # 命令定义
│   ├── agents/             # Agent实现
│   │   ├── base.ts         # Agent基类
│   │   ├── worldview.ts    # 世界观Agent
│   │   ├── character.ts    # 角色Agent
│   │   ├── chapter.ts      # 章节规划Agent
│   │   ├── scene.ts        # 场景构建Agent
│   │   └── creative.ts     # 创作Agent
│   ├── orchestrator/       # 任务编排
│   │   ├── workflow.ts     # 工作流定义
│   │   └── state.ts        # 状态管理
│   ├── knowledge/          # 知识库
│   │   ├── character_graph.ts  # 人物关系图
│   │   ├── world_view.ts       # 世界观存储
│   │   └── chapter_plan.ts     # 章节规划存储
│   ├── models/             # 数据模型
│   │   ├── novel.ts        # 小说模型
│   │   ├── character.ts    # 角色模型
│   │   └── chapter.ts      # 章节模型
│   ├── llm/                # LLM集成
│   │   ├── client.ts       # LLM客户端
│   │   └── prompts.ts      # Prompt模板
│   └── utils/              # 工具函数
│       ├── file.ts         # 文件操作
│       └── config.ts       # 配置管理
├── output/                  # 输出目录
│   ├── novels/             # 小说章节MD文件
│   └── drafts/             # 草稿文件
├── config/                  # 配置文件
│   └── config.yaml         # 主配置
├── tests/                   # 测试文件
├── package.json            # 项目配置
├── tsconfig.json           # TypeScript配置
├── README.md               # 项目文档
├── EMBEDDING_SETUP.md       # Embedding配置指南
├── AGENT_ARCHITECTURE.md   # Agent架构文档
└── COMPARATIVE_ANALYSIS.md # 对比分析文档
```

## 工作流程

### 阶段1: 小说规划 (plan 命令)

```bash
npm run plan "小说名称" -i --review
```

**步骤1: 输入小说配置**
- 小说名称
- 小说类型（玄幻、都市、科幻、言情等）
- 小说简介
- 小说总字数（默认10000字）
- 主角姓名、性格、背景

**步骤2: 构建世界观**
- 生成时代背景、力量体系、地理环境
- 输出: `世界观.md`

**步骤3: 创建角色**
- 生成主要角色信息
- 输出: `人物关系.md`

**步骤4: 规划章节**
- 根据总字数规划分卷和章节
- 输出: `novel_outline.json`

**步骤5: 保存规划**
- 输出: `metadata.json`

**智能特性**:
- 自动检测已有内容，跳过已完成步骤
- 支持从任意步骤继续规划
- 交互式审核，可修改生成内容

### 阶段2: 小说创作 (write 命令)

```bash
npm run write "小说名称"
```

**步骤1: 加载规划**
- 读取 `novel_outline.json`
- 加载世界观和角色信息

**步骤2: 逐章创作**
- 基于规划生成章节内容
- 使用向量检索保证连贯性
- 追踪角色状态变化
- 进行一致性检查

**步骤3: 输出章节**
- 每章独立保存为 `XX_章节标题.md`
- 更新角色状态
- 生成一致性报告

### 输出文件结构

```
output/novels/{小说名称}/
├──世界观.md                  # 世界观设定
├──人物关系.md                # 角色信息和关系
├──novel_outline.json         # 章节规划
├──metadata.json              # 小说元数据
├──01_章节标题.md
├──02_章节标题.md
├──...
├──memory_tiered/             # 分层记忆系统
│   ├── index.json
│   ├── l1_chapters/          # 章节原始内容
│   ├── l2_compressed/        # 压缩记忆
│   └── l3_knowledge/         # 知识库
└──角色状态.md                # 角色状态追踪报告
```

## 🚀 新增功能

### 1. 小说规划系统 (plan 命令)

**功能**: 生成小说规划（世界观、角色、章节），支持智能跳过已有内容。

**特性**:
- 自动检测小说已有内容（世界观、角色、章节规划）
- 跳过已完成的步骤，只规划缺失部分
- 支持交互式输入和快速输入两种模式
- 自动审核规划内容

**使用方式**:
```bash
# 交互式规划（推荐）
npm run plan "小说名称" -i --review

# 快速规划（使用默认配置）
npm run plan "小说名称"

# 继续规划已有小说（自动跳过已生成内容）
npm run plan "已有小说名称"
```

**输入项**:
- 小说类型（玄幻、都市、科幻、言情等）
- 小说简介
- 小说总字数（默认10000字）
- 主角性格（多个用逗号分隔）
- 主角背景

**输出**:
- `世界观.md` - 世界观设定
- `人物关系.md` - 角色信息
- `novel_outline.json` - 章节规划JSON
- `metadata.json` - 小说元数据

### 2. 小说创作系统 (write 命令)

**功能**: 基于规划开始创作小说章节。

**特性**:
- 从指定章节开始创作
- 支持创作前审核
- 自动加载规划内容
- 生成Markdown格式章节

**使用方式**:
```bash
# 从第1章开始创作
npm run write "小说名称"

# 从指定章节开始
npm run write "小说名称" -c 5

# 创作前进行审核
npm run write "小说名称" --review
```

### 3. 向量检索系统

**功能**: 自动将已生成的章节内容转换为向量，并在生成新章节时检索相关内容作为上下文。

**优势**:
- 保证小说内容的连贯性
- 避免情节矛盾
- 自动提取关键情节回顾

**配置**:
```yaml
vector_store:
  enabled: true
  persist_dir: ./data/chromadb

embedding:
  provider: hybrid  # ollama/jina/openai/hybrid
  model: nomic-embed-text
  base_url: http://localhost:11434
```

**详细配置**: 参见 [EMBEDDING_SETUP.md](EMBEDDING_SETUP.md)

### 4. 角色状态追踪

**功能**: 自动追踪每个角色在每章中的状态变化，包括情感、生理、知识等方面。

**追踪内容**:
- 情感状态：心情、精力、压力、自信
- 生理状态：健康、伤势、位置、物品
- 知识状态：已知事实、秘密、技能、目标

**输出**:
- `角色状态.md` - Markdown格式报告
- `character_state.json` - JSON格式数据

**配置**:
```yaml
character_state:
  enabled: true
```

### 5. 一致性检查

**功能**: 自动检测章节内容的一致性问题，包括世界观、角色、情节等方面。

**检查项**:
- 世界观一致性：是否符合设定
- 角色一致性：行为是否符合设定
- 情节逻辑：因果关系是否合理
- 基础逻辑：时间、空间等逻辑问题

**输出**:
- `consistency_check_chXX.md` - Markdown格式报告
- `consistency_check_chXX.json` - JSON格式数据

**配置**:
```yaml
consistency_check:
  enabled: true
  enable_worldview_check: true
  enable_character_check: true
  enable_plot_check: true
  enable_logic_check: true
  critical_threshold: 3
```

## Agent设计

### Agent基类

```typescript
// src/agents/base.ts
export interface AgentContext {
  [key: string]: any;
}

export interface AgentResult {
  success: boolean;
  data?: any;
  error?: string;
}

export abstract class BaseAgent {
  protected llmClient: LLMClient;
  protected config: AgentConfig;

  constructor(llmClient: LLMClient, config: AgentConfig) {
    this.llmClient = llmClient;
    this.config = config;
  }

  abstract execute(context: AgentContext): Promise<AgentResult>;
  abstract validateOutput(output: string): boolean;
  abstract formatOutput(output: string): string;
}
```

### LLM Client抽象

支持多个LLM提供商：
- OpenAI (GPT-4, GPT-3.5)
- Anthropic (Claude)
- DeepSeek
- 本地模型 (Ollama)

### Prompt工程

每个Agent配备专门的Prompt模板：
- System Prompt: 定义Agent角色和能力
- User Prompt: 包含具体的任务指令
- Example: 提供few-shot示例

## 数据模型

### NovelModel

```typescript
// src/models/novel.ts
export interface NovelConfig {
  name: string;
  description: string;
  genre: string;
  targetReaders: string;
  targetWordCount: number;
  summary: string;
  protagonist: CharacterModel;
  createdAt: Date;
  status: NovelStatus;
}

export type NovelStatus = 'init' | 'worldview' | 'characters' | 'chapters' | 'scenes' | 'writing' | 'completed';
```

### CharacterModel

```typescript
export interface CharacterModel {
  name: string;
  age?: number;
  gender?: string;
  personality: string[];
  background: string;
  abilities: string[];
  appearance?: string;
  role: 'main' | 'supporting' | 'minor';
  relationships: Record<string, string>;
}
```

### ChapterModel

```typescript
export interface ChapterModel {
  chapterNumber: number;
  title: string;
  summary: string;
  targetWords: number;
  outline: string;
  scenes: string[];
  characters: string[];
  wordCount?: number;
  status: 'pending' | 'writing' | 'completed';
}
```

## 状态管理

使用状态机管理创作流程：
```
INIT -> INPUT_RECEIVED -> WORLDVIEW_BUILT -> CHARACTERS_CREATED ->
CHAPTERS_PLANNED -> SCENES_BUILT -> WRITING -> COMPLETED
```

每个状态持久化保存，支持中断恢复。

## 配置管理

```yaml
# config/config.yaml
llm:
  provider: "openai"  # openai, claude, deepseek
  model: "gpt-4"
  temperature: 0.7
  maxTokens: 4000

novel:
  defaultChapterWords: 3000
  maxRetries: 3
  outputDir: "output/novels"
```

## 快速开始

### 1. 环境要求

- Node.js >= 18.0.0
- npm >= 9.0.0

### 2. 安装依赖

```bash
# 安装项目依赖
npm install
```

### 3. 配置环境变量

密钥通过本地 `.env` 文件注入，不会提交到仓库：

```bash
# 复制环境变量模板
cp .env.example .env

# 编辑 .env 文件，填入你使用的服务对应的密钥
```

支持的环境变量：

| 变量 | 用途 |
| --- | --- |
| `OPENAI_API_KEY` | OpenAI 或 OpenAI 兼容服务的 API Key |
| `ANTHROPIC_API_KEY` | Anthropic Claude 的 API Key |
| `DEEPSEEK_API_KEY` | DeepSeek 的 API Key |
| `JINA_API_KEY` | Jina Embedding 的 API Key（可选） |
| `EMBEDDING_API_KEY` | 其他 Embedding 服务的 API Key（可选） |
| `LLM_BASE_URL` | LLM 服务地址，默认 `https://api.deepseek.com` |

> `.env` 已在 `.gitignore` 中排除，请勿将真实密钥提交到 Git。

### 4. 配置Embedding服务 (可选但推荐)

为了启用向量检索功能，需要配置Embedding服务。推荐使用**混合模式**:

**选项A: 使用Ollama (完全免费)**
```bash
# 安装Ollama
curl -fsSL https://ollama.ai/install.sh | sh

# 下载Embedding模型
ollama pull nomic-embed-text

# 启动服务
ollama serve
```

**选项B: 使用Jina AI (免费额度)**
```bash
# 注册Jina AI账号获取API Key: https://jina.ai/
# 在.env中添加:
JINA_API_KEY=your-jina-api-key
```

**选项C: 混合模式 (推荐)**
- 优先使用Ollama本地服务
- 自动降级到Jina API

详细配置参见: [EMBEDDING_SETUP.md](EMBEDDING_SETUP.md)

### 5. 使用

```bash
# 编译TypeScript
npm run build

# ===== 小说规划 =====
# 交互式规划小说（推荐）
npm run plan "小说名称" -i --review

# 快速规划小说（使用默认配置）
npm run plan "小说名称"

# 继续规划已有小说（自动跳过已生成内容）
npm run plan "已有小说名称"

# ===== 小说创作 =====
# 从第1章开始创作
npm run write "小说名称"

# 从指定章节开始
npm run write "小说名称" -c 5

# 创作前进行审核
npm run write "小说名称" --review

# ===== 其他命令 =====
# 查看所有小说
node dist/cli/index.js list

# 查看小说状态
node dist/cli/index.js status <小说名称>
```

## 开发模式

```bash
# 直接运行TypeScript（无需编译）
npm run dev

# 监听文件变化自动重启
npx nodemon --exec ts-node src/cli/index.ts create --interactive

# 运行测试
npm test

# 代码检查
npm run lint

# 代码格式化
npm run format
```

## 扩展性

1. **Plugin系统**: 支持自定义Agent
2. **模板系统**: 预设不同类型小说的模板
3. **多语言支持**: 支持生成不同语言小说
4. **协作模式**: 支持多人协作修改确认

## 已实现功能

- [x] 多LLM提供商切换（OpenAI、DeepSeek、Claude）
- [x] 小说规划系统（plan命令）
- [x] 小说创作系统（write命令）
- [x] 智能跳过已有内容
- [x] 章节自动规划
- [x] 向量检索系统
- [x] 角色状态追踪
- [x] 一致性检查
- [x] 分层记忆系统

## 待实现功能

- [ ] 人物关系图可视化
- [ ] 风格一致性检查
- [ ] 情节冲突检测
- [ ] Web界面支持
- [ ] 小说导出为epub/pdf
- [ ] 多人协作模式
- [ ] 小说模板系统
