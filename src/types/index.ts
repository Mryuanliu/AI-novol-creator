// src/types/index.ts

export interface AgentConfig {
  enabled: boolean;
  temperature: number;
  systemPrompt?: string;
  userPrompt?: string;
  maxTokens?: number;
  creativity?: number;
}

export interface LLMConfig {
  provider: 'openai' | 'claude' | 'deepseek';
  model: string;
  apiKeyEnv: string;
  temperature: number;
  maxTokens: number;
  timeout: number;
  maxRetries: number;
}

export interface NovelConfigData {
  llm: LLMConfig;
  novel: {
    defaultChapterWords: number;
    minChapterWords: number;
    maxChapterWords: number;
    outputDir: string;
    tempDir: string;
  };
  workflow: {
    autoSave: boolean;
    saveInterval: number;
    enableUserConfirm: boolean;
  };
  agents: Record<string, AgentConfig>;
}
