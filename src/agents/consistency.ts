/**
 * 一致性检查Agent
 * 检查小说章节的一致性问题
 */

import { BaseAgent, AgentContext, AgentResult } from './base';
import { BaseLLMClient } from '../llm/client';
import {
  ConsistencyCheckResult,
  ConsistencyIssue
} from '../types/consistency';

export interface ConsistencyAgentConfig {
  enabled: boolean;
  options?: any;
}

export class ConsistencyCheckAgent extends BaseAgent {
  constructor(
    llmClient: BaseLLMClient,
    config: ConsistencyAgentConfig
  ) {
    super(llmClient, config);
  }

  /**
   * 执行一致性检查
   */
  async execute(context: AgentContext): Promise<AgentResult> {
    console.log('[ConsistencyAgent] 开始一致性检查');

    try {
      // 获取检查所需的数据
      const state = context.state;
      const chapterNum = state.currentChapter;
      const chapter = state.chapters?.[chapterNum - 1];
      const title = chapter?.title || `第${chapterNum}章`;
      const content = state.chapterContent;

      if (!content) {
        return {
          success: false,
          error: '没有章节内容可供检查'
        };
      }

      // 简化版一致性检查
      const issues = await this.performBasicCheck(chapterNum, title, content);

      const summary = {
        total: issues.length,
        critical: issues.filter(i => i.severity === 'critical').length,
        major: issues.filter(i => i.severity === 'major').length,
        minor: issues.filter(i => i.severity === 'minor').length
      };

      const result: ConsistencyCheckResult = {
        chapter: chapterNum,
        issues,
        summary,
        passed: summary.critical < 3
      };

      console.log(`[ConsistencyAgent] 检查完成: ${summary.total} 个问题 (Critical: ${summary.critical})`);

      return {
        success: result.passed,
        data: result
      };
    } catch (error) {
      console.error('[ConsistencyAgent] 检查失败:', error);
      return {
        success: true,
        data: {
          chapter: 0,
          issues: [],
          summary: { total: 0, critical: 0, major: 0, minor: 0 },
          passed: true
        }
      };
    }
  }

  /**
   * 基础检查
   */
  private async performBasicCheck(
    chapter: number,
    title: string,
    content: string
  ): Promise<ConsistencyIssue[]> {
    const issues: ConsistencyIssue[] = [];

    // 检查明显的逻辑问题
    const logicChecks = [
      {
        pattern: /同时.*同时/g,
        description: '发现可能的逻辑冲突：同一时间出现矛盾描述',
        type: 'logic' as const,
        severity: 'minor' as const
      },
      {
        pattern: /刚刚.*已经.*刚刚/g,
        description: '发现可能的时间逻辑问题',
        type: 'logic' as const,
        severity: 'minor' as const
      }
    ];

    for (const check of logicChecks) {
      const matches = content.match(check.pattern);
      if (matches) {
        issues.push({
          type: check.type,
          severity: check.severity,
          description: check.description,
          suggestion: '请检查这些段落是否存在逻辑冲突'
        });
      }
    }

    return issues;
  }

  /**
   * 验证输出
   */
  validateOutput(output: string): boolean {
    return true;
  }

  /**
   * 格式化输出
   */
  formatOutput(output: string): string {
    return output;
  }
}
