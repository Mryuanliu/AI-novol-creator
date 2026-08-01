/**
 * Handlebars 模板管理器
 * 负责加载、注册和管理模板
 */
import Handlebars from 'handlebars';
import fs from 'fs/promises';
import path from 'path';

export class TemplateManager {
  private templates: Map<string, HandlebarsTemplateDelegate> = new Map();
  private templateCache: Map<string, string> = new Map();
  private initialized = false;

  /**
   * 注册模板目录
   */
  async registerTemplatesDir(dir: string): Promise<void> {
    try {
      const files = await fs.readdir(dir);

      for (const file of files) {
        if (file.endsWith('.hbs')) {
          const templateName = file.replace('.hbs', '');
          const filePath = path.join(dir, file);

          await this.registerTemplateFile(templateName, filePath);
        }
      }

      console.log(`[TemplateManager] 已注册 ${this.templates.size} 个模板`);
    } catch (error) {
      console.warn('[TemplateManager] 模板目录注册失败:', error);
    }
  }

  /**
   * 注册模板文件
   */
  async registerTemplateFile(name: string, filePath: string): Promise<void> {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      this.registerTemplate(name, content);
    } catch (error) {
      console.error(`[TemplateManager] 模板 ${name} 加载失败:`, error);
    }
  }

  /**
   * 注册模板（内存）
   */
  registerTemplate(name: string, content: string): void {
    this.templateCache.set(name, content);

    try {
      const template = Handlebars.compile(content, { strict: true });
      this.templates.set(name, template);
    } catch (error) {
      console.error(`[TemplateManager] 模板 ${name} 编译失败:`, error);
    }
  }

  /**
   * 获取模板
   */
  getTemplate(name: string): HandlebarsTemplateDelegate | undefined {
    return this.templates.get(name);
  }

  /**
   * 编译模板（预编译优化）
   */
  async compileTemplate(name: string): Promise<void> {
    const content = this.templateCache.get(name);

    if (content) {
      const template = Handlebars.compile(content, { strict: true });
      this.templates.set(name, template);
    }
  }

  /**
   * 清除所有模板
   */
  clear(): void {
    this.templates.clear();
    this.templateCache.clear();
  }

  /**
   * 检查模板是否存在
   */
  hasTemplate(name: string): boolean {
    return this.templates.has(name);
  }

  /**
   * 标记为已初始化
   */
  markInitialized(): void {
    this.initialized = true;
  }

  /**
   * 检查是否已初始化
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * 获取已注册的模板数量
   */
  getTemplateCount(): number {
    return this.templates.size;
  }
}
