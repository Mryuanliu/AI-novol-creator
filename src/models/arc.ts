// src/models/arc.ts
import { z } from 'zod';

/**
 * 里程碑
 */
export const MilestoneSchema = z.object({
  chapter: z.number(),
  event: z.string(),
  completed: z.boolean().default(false)
});

export type Milestone = z.infer<typeof MilestoneSchema>;

/**
 * 卷 (Arc) 模型
 */
export const NovelArcSchema = z.object({
  arcId: z.string().regex(/^arc-\d{3}$/),
  arcNumber: z.number().positive(),
  title: z.string().min(1),
  summary: z.string().min(10).max(200),           // 本卷核心冲突 (200字)
  mainStoryline: z.string().min(20).max(500),      // 本卷主线 (500字)

  // 规划信息
  targetChapters: z.number().positive(),
  targetWords: z.number().positive(),

  // 状态管理
  status: z.enum(['planning', 'in_progress', 'completed']),
  startChapter: z.number().positive(),
  endChapter: z.number().positive().optional(),

  // 里程碑
  milestones: z.array(MilestoneSchema).default([]),

  // 时间戳
  createdAt: z.date().default(() => new Date()),
  completedAt: z.date().optional()
});

export type NovelArc = z.infer<typeof NovelArcSchema>;
export type ArcStatus = 'planning' | 'in_progress' | 'completed';

/**
 * 全局大纲
 */
export const NovelOutlineSchema = z.object({
  novelName: z.string().min(1),
  genre: z.string().min(1),
  targetWords: z.number().min(100000),
  targetChapters: z.number().positive(),
  targetArcs: z.number().positive(),

  // 分卷策略
  arcStrategy: z.enum(['by_plot', 'by_time', 'by_location', 'by_character']),

  // 分卷规划
  arcs: z.array(NovelArcSchema),

  // 核心设定
  theme: z.string().min(10),
  coreConflict: z.string().min(20),
  finale: z.string().min(20),

  // 元数据
  createdAt: z.date().default(() => new Date()),
  updatedAt: z.date().default(() => new Date())
});

export type NovelOutline = z.infer<typeof NovelOutlineSchema>;
export type ArcStrategy = 'by_plot' | 'by_time' | 'by_location' | 'by_character';
