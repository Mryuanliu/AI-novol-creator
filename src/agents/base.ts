// src/agents/base.ts
import { BaseLLMClient } from '../llm/client';
import { AgentConfig } from '../models/novel';
import { TemplateManager } from '../prompts/template_manager';
import { TemplateRenderer } from '../prompts/prompt_renderer';
import { loadConfig } from '../utils/config';

export interface AgentContext {
  [key: string]: any;
}

export interface AgentResult {
  success: boolean;
  data?: any;
  error?: string;
}

export abstract class BaseAgent {
  protected llmClient: BaseLLMClient;
  protected config: AgentConfig;
  protected templateManager?: TemplateManager;
  protected renderer?: TemplateRenderer;
  protected templateName?: string;

  constructor(llmClient: BaseLLMClient, config: AgentConfig) {
    this.llmClient = llmClient;
    this.config = config;
  }

  /**
   * 初始化模板管理器
   */
  protected async initTemplates(templateName: string): Promise<void> {
    try {
      const config = await loadConfig();
      if (config.prompt_templates?.enabled) {
        this.templateManager = new TemplateManager();
        this.renderer = new TemplateRenderer(this.templateManager);
        this.templateName = templateName;

        // 注册所有模板
        await this.templateManager.registerTemplatesDir(
          config.prompt_templates.templates_dir || './src/prompts/templates'
        );
        this.templateManager.markInitialized();
      }
    } catch (error) {
      console.warn(`[BaseAgent] 模板初始化失败:`, error);
    }
  }

  /**
   * 使用模板渲染Prompt
   */
  protected async renderTemplate(variables: Record<string, any>): Promise<{
    systemPrompt: string;
    userPrompt: string;
  }> {
    if (this.renderer && this.templateManager && this.templateName && this.templateManager.hasTemplate(this.templateName)) {
      try {
        const result = await this.renderer.renderTemplate(this.templateName, variables);
        return {
          systemPrompt: result.systemPrompt || result.fullPrompt || '',
          userPrompt: result.userPrompt || ''
        };
      } catch (error) {
        console.warn(`[BaseAgent] 模板渲染失败:`, error);
      }
    }

    // Fallback to original methods
    return {
      systemPrompt: await this.getSystemPrompt(),
      userPrompt: await this.getUserPrompt(variables)
    };
  }

  /**
   * 执行Agent任务
   */
  abstract execute(context: AgentContext): Promise<AgentResult>;

  /**
   * 验证输出是否符合要求
   */
  abstract validateOutput(output: string): boolean;

  /**
   * 格式化输出为文档格式
   */
  abstract formatOutput(output: string): string;

  /**
   * 获取系统提示词（fallback）
   */
  async getSystemPrompt(): Promise<string> {
    return this.config.systemPrompt || '';
  }

  /**
   * 获取用户提示词（fallback）
   */
  async getUserPrompt(context: AgentContext): Promise<string> {
    return this.config.userPrompt || '';
  }
}
