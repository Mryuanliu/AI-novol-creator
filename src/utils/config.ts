// src/utils/config.ts
import * as yaml from 'yaml';
import fs from 'fs/promises';
import path from 'path';
import convict from 'convict';

const config = convict({
  llm: {
    provider: {
      doc: 'LLM提供商',
      format: ['openai', 'claude', 'deepseek'],
      default: 'openai'
    },
    model: {
      doc: 'LLM模型',
      format: String,
      default: 'gpt-4'
    },
    apiKeyEnv: {
      doc: 'API密钥环境变量名',
      format: String,
      default: 'OPENAI_API_KEY'
    },
    temperature: {
      doc: '默认温度',
      format: Number,
      default: 0.7
    },
    maxTokens: {
      doc: '最大token数',
      format: Number,
      default: 4000
    },
    timeout: {
      doc: '超时时间(ms)',
      format: Number,
      default: 60000
    },
    maxRetries: {
      doc: '最大重试次数',
      format: Number,
      default: 3
    }
  },
  novel: {
    defaultChapterWords: {
      doc: '默认章节字数',
      format: Number,
      default: 3000
    },
    minChapterWords: {
      doc: '最小章节字数',
      format: Number,
      default: 2500
    },
    maxChapterWords: {
      doc: '最大章节字数',
      format: Number,
      default: 3500
    },
    outputDir: {
      doc: '输出目录',
      format: String,
      default: 'output/novels'
    },
    tempDir: {
      doc: '临时目录',
      format: String,
      default: 'output/temp'
    },
    wordCountControl: {
      enabled: {
        doc: '启用字数控制',
        format: Boolean,
        default: true
      },
      trimMethod: {
        doc: '裁剪方式: intelligent(智能), simple(简单截断)',
        format: String,
        default: 'intelligent'
      },
      allowRetry: {
        doc: '允许超出目标时重新生成',
        format: Boolean,
        default: true
      }
    }
  },
  workflow: {
    autoSave: {
      doc: '自动保存',
      format: Boolean,
      default: true
    },
    saveInterval: {
      doc: '保存间隔(秒)',
      format: Number,
      default: 300
    },
    enableUserConfirm: {
      doc: '启用用户确认',
      format: Boolean,
      default: true
    }
  },
  embedding: {
    provider: {
      doc: 'Embedding提供商 (ollama/jina/openai/hybrid)',
      format: ['ollama', 'jina', 'openai', 'hybrid'],
      default: 'hybrid'
    },
    api_key: {
      doc: 'Embedding API Key (jina/openai需要)',
      format: String,
      default: ''
    },
    fallback_api_key: {
      doc: '备用Embedding API Key (hybrid模式使用)',
      format: String,
      default: ''
    },
    model: {
      doc: 'Embedding模型',
      format: String,
      default: 'nomic-embed-text'
    },
    base_url: {
      doc: 'Embedding服务地址 (ollama需要)',
      format: String,
      default: 'http://localhost:11434'
    },
    chunk_size: {
      doc: '内容分块大小',
      format: Number,
      default: 500
    },
    retrieval_k: {
      doc: '检索top-k',
      format: Number,
      default: 3
    }
  },
  vector_store: {
    enabled: {
      doc: '启用向量检索',
      format: Boolean,
      default: false
    },
    persist_dir: {
      doc: '向量存储持久化目录',
      format: String,
      default: './data/chromadb'
    }
  },
  character_state: {
    enabled: {
      doc: '启用角色状态追踪',
      format: Boolean,
      default: true
    }
  },
  consistency_check: {
    enabled: {
      doc: '启用一致性检查',
      format: Boolean,
      default: true
    },
    enable_worldview_check: {
      doc: '检查世界观一致性',
      format: Boolean,
      default: true
    },
    enable_character_check: {
      doc: '检查角色一致性',
      format: Boolean,
      default: true
    },
    enable_plot_check: {
      doc: '检查情节逻辑',
      format: Boolean,
      default: true
    },
    enable_logic_check: {
      doc: '检查基础逻辑',
      format: Boolean,
      default: true
    },
    critical_threshold: {
      doc: 'Critical问题数量阈值',
      format: Number,
      default: 3
    }
  },
  chunked_generation: {
    enabled: {
      doc: '启用分块生成',
      format: Boolean,
      default: false
    },
    strategy: {
      doc: '分块策略',
      format: ['byScene', 'byWordCount', 'byPlotPoint'],
      default: 'byScene'
    },
    min_chunk_size: {
      doc: '最小分块大小',
      format: Number,
      default: 500
    },
    max_chunk_size: {
      doc: '最大分块大小',
      format: Number,
      default: 1500
    },
    target_chunk_size: {
      doc: '目标分块大小',
      format: Number,
      default: 1000
    },
    retry_times: {
      doc: '重试次数',
      format: Number,
      default: 3
    },
    max_parallel_chunks: {
      doc: '最大并行分块数',
      format: Number,
      default: 2
    },
    merge_options: {
      smoothing: {
        doc: '启用平滑过渡',
        format: Boolean,
        default: true
      },
      smoothing_length: {
        doc: '过渡长度',
        format: Number,
        default: 100
      },
      preserve_scene_breaks: {
        doc: '保留场景分隔符',
        format: Boolean,
        default: true
      },
      add_chapter_title: {
        doc: '添加章节标题',
        format: Boolean,
        default: false
      }
    },
    resume: {
      enabled: {
        doc: '启用断点续传',
        format: Boolean,
        default: true
      },
      checkpoint_dir: {
        doc: '检查点目录',
        format: String,
        default: './checkpoints'
      }
    },
    progress: {
      enabled: {
        doc: '启用进度追踪',
        format: Boolean,
        default: true
      },
      display_interval: {
        doc: '进度显示间隔（秒）',
        format: Number,
        default: 5
      }
    }
  },
  agents: {
    worldview: {
      temperature: {
        doc: '世界观Agent温度',
        format: Number,
        default: 0.8
      },
      maxTokens: {
        doc: '世界观Agent最大token数',
        format: Number,
        default: 2000
      }
    },
    character: {
      temperature: {
        doc: '角色Agent温度',
        format: Number,
        default: 0.7
      },
      maxTokens: {
        doc: '角色Agent最大token数',
        format: Number,
        default: 1500
      }
    },
    chapter: {
      temperature: {
        doc: '章节Agent温度',
        format: Number,
        default: 0.6
      },
      maxTokens: {
        doc: '章节Agent最大token数',
        format: Number,
        default: 2000
      }
    },
    scene: {
      temperature: {
        doc: '场景Agent温度',
        format: Number,
        default: 0.7
      },
      maxTokens: {
        doc: '场景Agent最大token数',
        format: Number,
        default: 1000
      }
    },
    creative: {
      temperature: {
        doc: '创作Agent温度',
        format: Number,
        default: 0.8
      },
      maxTokens: {
        doc: '创作Agent最大token数',
        format: Number,
        default: 4000
      }
    }
  },
  prompt_templates: {
    enabled: {
      doc: '启用模板系统',
      format: Boolean,
      default: false
    },
    templates_dir: {
      doc: '模板目录',
      format: String,
      default: './src/prompts/templates'
    },
    cache_enabled: {
      doc: '启用模板缓存',
      format: Boolean,
      default: true
    }
  },
  tiered_memory: {
    enabled: {
      doc: '启用三级记忆系统',
      format: Boolean,
      default: true
    },
    l1_max_chapters: {
      doc: 'L1最大章节数',
      format: Number,
      default: 20
    },
    l2_max_memories: {
      doc: 'L2最大记忆片段数',
      format: Number,
      default: 50
    },
    compression_enabled: {
      doc: '启用记忆压缩',
      format: Boolean,
      default: true
    },
    compression_threshold: {
      doc: '压缩触发阈值（章节数）',
      format: Number,
      default: 10
    },
    context_token_budget: {
      doc: '上下文Token预算',
      format: Number,
      default: 12000
    }
  },
  arc_structure: {
    enabled: {
      doc: '启用分卷管理',
      format: Boolean,
      default: false
    },
    strategy: {
      doc: '分卷策略: by_plot, by_volume, by_milestone',
      format: String,
      default: 'by_plot'
    },
    words_per_arc: {
      doc: '每卷目标字数',
      format: Number,
      default: 60000
    },
    chapters_per_arc: {
      doc: '每卷目标章节数',
      format: Number,
      default: 20
    },
    arc_planning: {
      milestones_per_arc: {
        doc: '每卷里程碑数量',
        format: Number,
        default: 2
      }
    }
  },
  token_optimization: {
    enabled: {
      doc: '启用Token优化',
      format: Boolean,
      default: false
    },
    context_selector: {
      enabled: {
        doc: '启用智能上下文选择',
        format: Boolean,
        default: false
      },
      max_context_tokens: {
        doc: '最大上下文Token数',
        format: Number,
        default: 12000
      },
      character_context_weight: {
        doc: '角色上下文权重',
        format: Number,
        default: 0.3
      },
      story_context_weight: {
        doc: '故事上下文权重',
        format: Number,
        default: 0.7
      },
      recent_chapters_weight: {
        doc: '近期章节权重',
        format: Number,
        default: 0.4
      }
    },
    incremental_extraction: {
      enabled: {
        doc: '启用增量提取',
        format: Boolean,
        default: false
      },
      extraction_threshold: {
        doc: '提取阈值',
        format: Number,
        default: 1000
      }
    }
  },
  review_mode: {
    enabled: {
      doc: '默认启用审核模式',
      format: Boolean,
      default: false
    },
    auto_open_editor: {
      doc: '自动打开编辑器',
      format: Boolean,
      default: true
    },
    editor_command: {
      doc: '编辑器命令 (code, vim, nano等)',
      format: String,
      default: 'code'
    },
    save_before_confirm: {
      doc: '确认前自动保存',
      format: Boolean,
      default: true
    },
    backup_before_edit: {
      doc: '编辑前自动备份',
      format: Boolean,
      default: true
    }
  }
});

/**
 * 从YAML文件加载配置
 */
export async function loadConfig(configPath?: string): Promise<any> {
  try {
    let configFilePath = configPath;
    
    if (!configFilePath) {
      // 尝试默认配置文件路径
      const possiblePaths = [
        path.join(process.cwd(), 'config/config.yaml'),
        path.join(process.cwd(), 'config/config.yml'),
        path.join(process.cwd(), 'config.yaml'),
        path.join(__dirname, '../../config/config.yaml')
      ];
      
      for (const possiblePath of possiblePaths) {
        try {
          await fs.access(possiblePath);
          configFilePath = possiblePath;
          break;
        } catch {
          continue;
        }
      }
    }

    if (configFilePath) {
      const content = await fs.readFile(configFilePath, 'utf-8');
      const yamlConfig = yaml.parse(content);
      
      // 合并配置
      if (yamlConfig.llm) config.set('llm', yamlConfig.llm);
      if (yamlConfig.novel) {
        // 确保 novel.wordCountControl 正确合并
        const novelConfig = { ...yamlConfig.novel };
        if (yamlConfig.novel.wordCountControl) {
          novelConfig.wordCountControl = {
            ...config.get('novel.wordCountControl'),
            ...yamlConfig.novel.wordCountControl
          };
        }
        config.set('novel', novelConfig);
      }
      if (yamlConfig.workflow) config.set('workflow', yamlConfig.workflow);
      
      // 添加新功能配置
      if (yamlConfig.embedding) {
        const embeddingConfig = { ...yamlConfig.embedding };
        embeddingConfig.api_key =
          embeddingConfig.api_key ||
          process.env.EMBEDDING_API_KEY ||
          process.env.JINA_API_KEY ||
          process.env.OPENAI_API_KEY ||
          '';
        embeddingConfig.fallback_api_key =
          embeddingConfig.fallback_api_key ||
          process.env.JINA_API_KEY ||
          process.env.EMBEDDING_API_KEY ||
          '';
        config.set('embedding', embeddingConfig);
      }
      if (yamlConfig.vector_store) config.set('vector_store', yamlConfig.vector_store);
      if (yamlConfig.character_state) config.set('character_state', yamlConfig.character_state);
      if (yamlConfig.consistency_check) config.set('consistency_check', yamlConfig.consistency_check);
      if (yamlConfig.chunked_generation) config.set('chunked_generation', yamlConfig.chunked_generation);

      // 添加agents配置
      if (yamlConfig.agents) {
        config.set('agents', yamlConfig.agents);
      }

      // 添加prompt_templates配置
      if (yamlConfig.prompt_templates) {
        config.set('prompt_templates', yamlConfig.prompt_templates);
      }

      // 添加tiered_memory配置
      if (yamlConfig.tiered_memory) {
        config.set('tiered_memory', yamlConfig.tiered_memory);
      }

      // 添加review_mode配置
      if (yamlConfig.review_mode) {
        config.set('review_mode', yamlConfig.review_mode);
      }

      // 添加arc_structure配置
      if (yamlConfig.arc_structure) {
        config.set('arc_structure', yamlConfig.arc_structure);
      }

      // 添加token_optimization配置
      if (yamlConfig.token_optimization) {
        config.set('token_optimization', yamlConfig.token_optimization);
      }
    }

    config.validate();
    return config.getProperties();
  } catch (error) {
    console.warn('配置文件加载失败，使用默认配置:', error instanceof Error ? error.message : '未知错误');
    return config.getProperties();
  }
}

/**
 * 获取API密钥
 */
export function getApiKey(provider: string): string {
  const keyMap: Record<string, string> = {
    openai: 'OPENAI_API_KEY',
    claude: 'ANTHROPIC_API_KEY',
    deepseek: 'DEEPSEEK_API_KEY'
  };

  const envKey = keyMap[provider] || 'OPENAI_API_KEY';
  const apiKey = process.env[envKey];

  if (!apiKey) {
    throw new Error(`未找到API密钥，请设置环境变量 ${envKey}`);
  }

  return apiKey;
}

/**
 * 获取完整的LLM配置
 */
export function getLLMConfig(): any {
  const globalConfig = config.getProperties();

  const llmConfig: any = {
    provider: globalConfig.llm.provider,
    model: globalConfig.llm.model,
    apiKey: getApiKey(globalConfig.llm.provider),
    temperature: globalConfig.llm.temperature,
    maxTokens: globalConfig.llm.maxTokens,
    timeout: globalConfig.llm.timeout,
    maxRetries: globalConfig.llm.maxRetries
  };

  // DeepSeek 需要 baseURL
  if (globalConfig.llm.provider === 'deepseek') {
    llmConfig.baseURL = process.env.LLM_BASE_URL || 'https://api.deepseek.com';
  }

  return llmConfig;
}
