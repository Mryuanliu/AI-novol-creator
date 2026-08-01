/**
 * 一致性检查相关类型定义
 */

export interface ConsistencyIssue {
  type: 'worldview' | 'character' | 'plot' | 'logic';
  severity: 'critical' | 'major' | 'minor';
  description: string;
  location?: string; // 在章节中的位置
  suggestion?: string; // 修复建议
}

export interface ConsistencyCheckResult {
  chapter: number;
  issues: ConsistencyIssue[];
  summary: {
    total: number;
    critical: number;
    major: number;
    minor: number;
  };
  passed: boolean; // 是否通过一致性检查
}

export interface ConsistencyCheckOptions {
  enableWorldviewCheck: boolean;
  enableCharacterCheck: boolean;
  enablePlotCheck: boolean;
  enableLogicCheck: boolean;
  criticalThreshold: number; // critical问题数量阈值
}

export interface FullConsistencyReport {
  novelName: string;
  chapters: ConsistencyCheckResult[];
  globalIssues: ConsistencyIssue[];
  summary: {
    totalChapters: number;
    totalIssues: number;
    criticalIssues: number;
    majorIssues: number;
    minorIssues: number;
  };
  generatedAt: string;
}
