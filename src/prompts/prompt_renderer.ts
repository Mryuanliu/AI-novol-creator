/**
 * Prompt 渲染器
 * 负责将模板和数据结合生成最终Prompt
 */
import Handlebars from 'handlebars';
import { TemplateManager } from './template_manager';
import * as templateHelpers from '../utils/template_helpers';

export interface RenderResult {
  systemPrompt?: string;
  userPrompt?: string;
  fullPrompt?: string;
}

export class TemplateRenderer {
  constructor(private manager: TemplateManager) {
    // 注册自定义辅助函数
    this.registerBuiltInHelpers();
  }

  /**
   * 从模板文件渲染
   */
  async renderTemplate(
    templateName: string,
    variables: Record<string, any>
  ): Promise<RenderResult> {
    const template = this.manager.getTemplate(templateName);

    if (!template) {
      throw new Error(`模板 ${templateName} 不存在`);
    }

    const fullPrompt = template(variables);

    // 尝试解析systemPrompt和userPrompt
    const result = this.parsePrompts(fullPrompt);

    return result;
  }

  /**
   * 从模板字符串渲染
   */
  async renderString(
    templateString: string,
    variables: Record<string, any>
  ): Promise<RenderResult> {
    const template = Handlebars.compile(templateString, { strict: true });
    const fullPrompt = template(variables);

    return this.parsePrompts(fullPrompt);
  }

  /**
   * 解析Prompt（支持{{#systemPrompt}}和{{#userPrompt}}块）
   */
  private parsePrompts(fullPrompt: string): RenderResult {
    const result: RenderResult = {};

    // 检查是否有分块标记
    const systemMatch = fullPrompt.match(/{{#systemPrompt}}([\s\S]*?){{\/systemPrompt}}/);
    const userMatch = fullPrompt.match(/{{#userPrompt}}([\s\S]*?){{\/userPrompt}}/);

    if (systemMatch && userMatch) {
      result.systemPrompt = systemMatch[1].trim();
      result.userPrompt = userMatch[1].trim();
    } else {
      result.fullPrompt = fullPrompt.trim();
    }

    return result;
  }

  /**
   * 编译模板字符串
   */
  async compileTemplate(templateString: string): Promise<HandlebarsTemplateDelegate> {
    return Handlebars.compile(templateString, { strict: true });
  }

  /**
   * 注册辅助函数
   */
  registerHelper(name: string, helper: (...args: any[]) => any): void {
    Handlebars.registerHelper(name, helper);
  }

  /**
   * 注册内置辅助函数
   */
  private registerBuiltInHelpers(): void {
    // 从template_helpers导入所有辅助函数
    Object.entries(templateHelpers).forEach(([name, helper]) => {
      if (typeof helper === 'function') {
        this.registerHelper(name, helper);
      }
    });

    // 注册块辅助函数用于systemPrompt和userPrompt
    // 这些块辅助函数的作用是渲染内容并保留标记,以便后续解析
    Handlebars.registerHelper('systemPrompt', function(options) {
      return `{{#systemPrompt}}${options.fn(this)}{{/systemPrompt}}`;
    });

    Handlebars.registerHelper('userPrompt', function(options) {
      return `{{#userPrompt}}${options.fn(this)}{{/userPrompt}}`;
    });
  }
}
