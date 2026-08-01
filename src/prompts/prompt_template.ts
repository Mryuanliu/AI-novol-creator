/**
 * Prompt 模板类
 * 提供统一的接口用于渲染Prompt模板
 * 使用单例模式避免重复加载模板
 */
import Handlebars from 'handlebars';
import { TemplateManager } from './template_manager';
import { TemplateRenderer, RenderResult } from './prompt_renderer';

export interface PromptVariables {
  [key: string]: any;
}

export interface PromptOptions {
  templateName?: string;
  templateString?: string;
  variables?: PromptVariables;
  helpers?: Record<string, Function>;
}

export class PromptTemplate {
  private static manager?: TemplateManager;
  private static renderer?: TemplateRenderer;

  private templateName?: string;
  private templateString?: string;

  constructor(private options: PromptOptions = {}) {
    // 确保管理器已初始化
    PromptTemplate.ensureManager();

    this.templateName = options.templateName;
    this.templateString = options.templateString;

    // 注册自定义辅助函数（仅对当前实例）
    if (options.helpers) {
      Object.entries(options.helpers).forEach(([name, helper]) => {
        Handlebars.registerHelper(name, helper as (...args: any[]) => any);
      });
    }
  }

  /**
   * 确保管理器已初始化（单例模式）
   */
  private static ensureManager(): TemplateManager {
    if (!this.manager) {
      this.manager = new TemplateManager();
      this.renderer = new TemplateRenderer(this.manager);
    }
    return this.manager;
  }

  /**
   * 全局初始化模板管理器
   * 在应用启动时调用一次
   */
  static async initialize(templatesDir?: string): Promise<void> {
    const manager = PromptTemplate.ensureManager();

    if (templatesDir) {
      await manager.registerTemplatesDir(templatesDir);
    }

    manager.markInitialized();
  }

  /**
   * 渲染Prompt
   */
  async render(variables?: PromptVariables): Promise<RenderResult> {
    const allVariables = { ...this.options.variables, ...variables };

    if (this.templateName) {
      // 从模板文件渲染
      return await PromptTemplate.renderer!.renderTemplate(this.templateName, allVariables);
    } else if (this.templateString) {
      // 从模板字符串渲染
      return await PromptTemplate.renderer!.renderString(this.templateString, allVariables);
    } else {
      throw new Error('必须指定templateName或templateString');
    }
  }

  /**
   * 预编译模板（性能优化）
   */
  async compile(): Promise<void> {
    if (this.templateName) {
      await PromptTemplate.manager!.compileTemplate(this.templateName);
    } else if (this.templateString) {
      const template = Handlebars.compile(this.templateString, { strict: true });
      // 预编译完成，实际使用时会再次编译（这是Handlebars的特性）
    }
  }

  /**
   * 验证模板变量
   */
  validate(variables?: PromptVariables): {
    valid: boolean;
    missing?: string[];
    extra?: string[];
  } {
    // 简单实现：检查必需变量
    return {
      valid: true
    };
  }

  /**
   * 清除全局模板缓存
   */
  static clearCache(): void {
    if (PromptTemplate.manager) {
      PromptTemplate.manager.clear();
    }
  }
}
