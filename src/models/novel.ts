// src/models/novel.ts
import { z } from 'zod';

// 角色Schema
export const CharacterSchema = z.object({
  name: z.string().min(1),
  age: z.number().positive().optional(),
  gender: z.enum(['男', '女', '其他']).optional(),
  personality: z.array(z.string()).default([]),
  background: z.string().min(1),
  abilities: z.array(z.string()).default([]),
  appearance: z.string().optional(),
  role: z.enum(['main', 'supporting', 'minor']).default('supporting'),
  relationships: z.record(z.string()).default({})
});

export type Character = z.infer<typeof CharacterSchema>;
export type CharacterRole = 'main' | 'supporting' | 'minor';

// 小说配置Schema
export const NovelConfigSchema = z.object({
  name: z.string().min(1, '小说名称不能为空'),
  description: z.string().min(1, '小说介绍不能为空'),
  genre: z.enum(['玄幻', '都市', '科幻', '言情', '武侠', '悬疑']),
  targetReaders: z.string().min(1),
  targetWordCount: z.number().min(10000),
  summary: z.string().min(10),
  narrativeTone: z.string().optional(), // 叙事基调：主角性格/行事风格/核心设定
  protagonist: CharacterSchema,
  createdAt: z.date().default(() => new Date()),
  status: z.enum(['init', 'worldview', 'characters', 'chapters', 'scenes', 'writing', 'completed']).default('init')
});

export type NovelConfig = z.infer<typeof NovelConfigSchema>;
export type NovelStatus = 'init' | 'worldview' | 'characters' | 'chapters' | 'scenes' | 'writing' | 'completed';

// 世界观Schema
export const WorldviewSchema = z.object({
  timePeriod: z.string().min(1),
  geography: z.string().min(1),
  magicSystem: z.string().optional(),
  history: z.string().min(1),
  cultures: z.array(z.string()).default([]),
  factions: z.array(z.string()).default([]),
  rules: z.array(z.string()).default([])
});

export type Worldview = z.infer<typeof WorldviewSchema>;

// 章节Schema
export const ChapterSchema = z.object({
  chapterNumber: z.number().positive(),
  title: z.string().min(1),
  summary: z.string().min(1),
  targetWords: z.number().min(1000),
  outline: z.string().min(1),
  scenes: z.array(z.string()).default([]),
  characters: z.array(z.string()).default([]),
  wordCount: z.number().optional(),
  status: z.enum(['pending', 'writing', 'completed']).default('pending')
});

export type Chapter = z.infer<typeof ChapterSchema>;
export type ChapterStatus = 'pending' | 'writing' | 'completed';

// 场景Schema
export const SceneSchema = z.object({
  sceneId: z.string(),
  chapterNumber: z.number().positive(),
  location: z.string().min(1),
  time: z.string().min(1),
  atmosphere: z.string().min(1),
  description: z.string().min(1),
  keyEvents: z.array(z.string()).default([])
});

export type Scene = z.infer<typeof SceneSchema>;

// Agent配置Schema
export const AgentConfigSchema = z.object({
  enabled: z.boolean().default(true),
  temperature: z.number().min(0).max(2).default(0.7),
  systemPrompt: z.string().optional(),
  userPrompt: z.string().optional(),
  maxTokens: z.number().optional(),
  creativity: z.number().optional()
});

export type AgentConfig = z.infer<typeof AgentConfigSchema>;
