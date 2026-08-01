// src/plan/plan_manager.ts
import * as fs from 'fs/promises';
import * as path from 'path';
import * as yaml from 'yaml';
import { Worldview } from '../models/novel';
import { Character } from '../models/novel';
import { Chapter } from '../models/novel';
import { NovelArc, NovelOutline } from '../models/arc';

/**
 * 规划数据接口
 */
export interface PlanData {
  worldview: Worldview;
  characters: Character[];
  arcs?: NovelArc[];
  arcOutline?: NovelOutline;
  chapters: Chapter[];
  metadata: {
    novelName: string;
    createdAt: string;
    lastModified: string;
    version: string;
  };
}

/**
 * 规划管理器
 */
export class PlanManager {
  private planDir: string;
  private novelName: string;

  constructor(outputDir: string, novelName: string) {
    this.novelName = novelName;
    this.planDir = path.join(outputDir, novelName, 'plan');
  }

  /**
   * 初始化规划目录
   */
  async initialize(): Promise<void> {
    await fs.mkdir(this.planDir, { recursive: true });
  }

  /**
   * 保存规划数据
   */
  async savePlan(data: PlanData): Promise<void> {
    await this.initialize();

    // 保存世界观
    await this.saveWorldview(data.worldview);

    // 保存角色
    await this.saveCharacters(data.characters);

    // 保存分卷（如果有）
    if (data.arcs && data.arcs.length > 0) {
      await this.saveArcs(data.arcs, data.arcOutline);
    }

    // 保存章节
    await this.saveChapters(data.chapters);

    // 保存元数据
    await this.saveMetadata(data.metadata);
  }

  /**
   * 加载规划数据
   */
  async loadPlan(): Promise<PlanData> {
    const worldview = await this.loadWorldview();
    const characters = await this.loadCharacters();
    const { arcs, arcOutline } = await this.loadArcs();
    const chapters = await this.loadChapters();
    const metadata = await this.loadMetadata();

    return {
      worldview,
      characters,
      arcs,
      arcOutline,
      chapters,
      metadata
    };
  }

  /**
   * 保存世界观
   */
  async saveWorldview(worldview: Worldview): Promise<void> {
    const filePath = path.join(this.planDir, 'worldview.yaml');
    const yamlContent = yaml.stringify(worldview);
    await fs.writeFile(filePath, yamlContent, 'utf-8');
  }

  /**
   * 加载世界观
   */
  async loadWorldview(): Promise<Worldview> {
    const filePath = path.join(this.planDir, 'worldview.yaml');
    const content = await fs.readFile(filePath, 'utf-8');
    return yaml.parse(content);
  }

  /**
   * 保存角色
   */
  async saveCharacters(characters: Character[]): Promise<void> {
    const filePath = path.join(this.planDir, 'characters.yaml');
    const yamlContent = yaml.stringify({ characters });
    await fs.writeFile(filePath, yamlContent, 'utf-8');
  }

  /**
   * 加载角色
   */
  async loadCharacters(): Promise<Character[]> {
    const filePath = path.join(this.planDir, 'characters.yaml');
    const content = await fs.readFile(filePath, 'utf-8');
    const data = yaml.parse(content);
    return data.characters || [];
  }

  /**
   * 保存分卷
   */
  async saveArcs(arcs: NovelArc[], arcOutline?: NovelOutline): Promise<void> {
    const filePath = path.join(this.planDir, 'arcs.yaml');
    const yamlContent = yaml.stringify({
      arcs,
      outline: arcOutline
    });
    await fs.writeFile(filePath, yamlContent, 'utf-8');
  }

  /**
   * 加载分卷
   */
  async loadArcs(): Promise<{ arcs?: NovelArc[]; arcOutline?: NovelOutline }> {
    const filePath = path.join(this.planDir, 'arcs.yaml');
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      const data = yaml.parse(content);
      return {
        arcs: data.arcs || [],
        arcOutline: data.outline
      };
    } catch (error) {
      // 如果文件不存在，返回空
      return { arcs: [], arcOutline: undefined };
    }
  }

  /**
   * 保存章节
   */
  async saveChapters(chapters: Chapter[]): Promise<void> {
    const filePath = path.join(this.planDir, 'chapters.yaml');
    const yamlContent = yaml.stringify({ chapters });
    await fs.writeFile(filePath, yamlContent, 'utf-8');
  }

  /**
   * 加载章节
   */
  async loadChapters(): Promise<Chapter[]> {
    const filePath = path.join(this.planDir, 'chapters.yaml');
    const content = await fs.readFile(filePath, 'utf-8');
    const data = yaml.parse(content);
    return data.chapters || [];
  }

  /**
   * 保存元数据
   */
  async saveMetadata(metadata: PlanData['metadata']): Promise<void> {
    const filePath = path.join(this.planDir, 'metadata.yaml');
    const yamlContent = yaml.stringify(metadata);
    await fs.writeFile(filePath, yamlContent, 'utf-8');
  }

  /**
   * 加载元数据
   */
  async loadMetadata(): Promise<PlanData['metadata']> {
    const filePath = path.join(this.planDir, 'metadata.yaml');
    const content = await fs.readFile(filePath, 'utf-8');
    return yaml.parse(content);
  }

  /**
   * 检查规划是否存在
   */
  async exists(): Promise<boolean> {
    try {
      await fs.access(path.join(this.planDir, 'worldview.yaml'));
      await fs.access(path.join(this.planDir, 'characters.yaml'));
      await fs.access(path.join(this.planDir, 'chapters.yaml'));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 备份规划
   */
  async backup(): Promise<string> {
    const timestamp = Date.now();
    const backupDir = path.join(this.planDir, `backup_${timestamp}`);
    await fs.mkdir(backupDir, { recursive: true });

    const files = ['worldview.yaml', 'characters.yaml', 'arcs.yaml', 'chapters.yaml', 'metadata.yaml'];
    for (const file of files) {
      const src = path.join(this.planDir, file);
      try {
        await fs.copyFile(src, path.join(backupDir, file));
      } catch (error) {
        // 文件不存在，跳过
      }
    }

    return backupDir;
  }

  /**
   * 获取规划目录路径
   */
  getPlanDir(): string {
    return this.planDir;
  }
}
