// src/knowledge/character_graph.ts

export interface CharacterNode {
  id: string;
  name: string;
  role: 'main' | 'supporting' | 'minor';
  personality: string[];
  [key: string]: any;
}

export interface Relationship {
  source: string;
  target: string;
  type: string;
}

// 简化的图数据结构
export class CharacterGraph {
  private nodes: Map<string, any>;
  private edges: Map<string, Map<string, string>>;

  constructor() {
    this.nodes = new Map();
    this.edges = new Map();
  }

  /**
   * 添加角色
   */
  addCharacter(character: any): void {
    const nodeId = character.name;

    // 存储节点数据
    this.nodes.set(nodeId, {
      name: character.name,
      role: character.role || 'supporting',
      personality: character.personality || [],
      age: character.age,
      gender: character.gender,
      background: character.background,
      abilities: character.abilities || [],
      appearance: character.appearance
    });

    // 初始化边映射
    if (!this.edges.has(nodeId)) {
      this.edges.set(nodeId, new Map());
    }

    // 添加关系边
    const relationships = character.relationships || {};
    for (const [targetName, relation] of Object.entries(relationships)) {
      this.setEdge(nodeId, targetName, relation as string);
    }
  }

  /**
   * 设置边
   */
  private setEdge(source: string, target: string, relation: string): void {
    if (!this.edges.has(source)) {
      this.edges.set(source, new Map());
    }
    this.edges.get(source)!.set(target, relation);
  }

  /**
   * 获取角色信息
   */
  getCharacter(name: string): CharacterNode | undefined {
    const node = this.nodes.get(name);
    if (!node) return undefined;

    return {
      id: name,
      name: node.name,
      role: node.role,
      personality: node.personality,
      ...node
    };
  }

  /**
   * 获取角色的所有关系
   */
  getRelationships(name: string): Relationship[] {
    const relationships: Relationship[] = [];

    // 出边
    const outEdges = this.edges.get(name);
    if (outEdges) {
      for (const [target, relation] of outEdges.entries()) {
        relationships.push({
          source: name,
          target,
          type: relation
        });
      }
    }

    // 入边 - 需要遍历所有节点
    for (const [source, targets] of this.edges.entries()) {
      if (source !== name) {
        if (targets.has(name)) {
          relationships.push({
            source,
            target: name,
            type: targets.get(name)!
          });
        }
      }
    }

    return relationships;
  }

  /**
   * 获取相关角色
   */
  getRelatedCharacters(name: string, relationType?: string): string[] {
    const related: string[] = [];

    // 出边
    const outEdges = this.edges.get(name);
    if (outEdges) {
      for (const [target, relation] of outEdges.entries()) {
        if (!relationType || relation === relationType) {
          related.push(target);
        }
      }
    }

    // 入边
    for (const [source, targets] of this.edges.entries()) {
      if (source !== name) {
        const relation = targets.get(name);
        if (relation && (!relationType || relation === relationType)) {
          related.push(source);
        }
      }
    }

    return [...new Set(related)];
  }

  /**
   * 检查是否存在角色
   */
  hasCharacter(name: string): boolean {
    return this.nodes.has(name);
  }

  /**
   * 获取所有角色
   */
  getAllCharacters(): CharacterNode[] {
    const characters: CharacterNode[] = [];
    for (const [id, node] of this.nodes.entries()) {
      characters.push({
        id,
        name: node.name,
        role: node.role,
        personality: node.personality,
        ...node
      });
    }
    return characters;
  }

  /**
   * 获取主角色列表
   */
  getMainCharacters(): CharacterNode[] {
    return this.getAllCharacters().filter(c => c.role === 'main');
  }

  /**
   * 获取配角色列表
   */
  getSupportingCharacters(): CharacterNode[] {
    return this.getAllCharacters().filter(c => c.role === 'supporting');
  }

  /**
   * 获取次角色列表
   */
  getMinorCharacters(): CharacterNode[] {
    return this.getAllCharacters().filter(c => c.role === 'minor');
  }

  /**
   * 导出为Markdown格式
   */
  exportMarkdown(): string {
    let md = '# 人物关系图\n\n';

    for (const [nodeId, nodeData] of this.nodes.entries()) {
      const character = this.nodes.get(nodeId);
      if (!character) continue;

      md += `## ${character.name}\n\n`;
      md += `- **角色**: ${character.role}\n`;
      if (character.age) md += `- **年龄**: ${character.age}\n`;
      if (character.gender) md += `- **性别**: ${character.gender}\n`;
      if (character.personality.length > 0) {
        md += `- **性格**: ${character.personality.join(', ')}\n`;
      }
      if (character.abilities.length > 0) {
        md += `- **能力**: ${character.abilities.join(', ')}\n`;
      }

      const relationships = this.getRelationships(nodeId);
      if (relationships.length > 0) {
        md += `\n### 关系网络\n\n`;
        for (const rel of relationships) {
          if (rel.source === nodeId) {
            md += `- → ${rel.target}: ${rel.type}\n`;
          } else {
            md += `- ← ${rel.source}: ${rel.type}\n`;
          }
        }
      }

      md += '\n---\n\n';
    }

    return md;
  }

  /**
   * 导出为JSON格式
   */
  toJSON(): string {
    const nodes: any[] = [];
    const edges: any[] = [];

    for (const [id, node] of this.nodes.entries()) {
      nodes.push({ id, ...node });
    }

    for (const [source, targets] of this.edges.entries()) {
      for (const [target, type] of targets.entries()) {
        edges.push({ source, target, type });
      }
    }

    return JSON.stringify({ nodes, edges }, null, 2);
  }

  /**
   * 从JSON加载
   */
  static fromJSON(jsonStr: string): CharacterGraph {
    try {
      const data = JSON.parse(jsonStr);
      const graph = new CharacterGraph();

      for (const node of data.nodes) {
        graph.nodes.set(node.id, node);
      }

      for (const edge of data.edges) {
        if (!graph.edges.has(edge.source)) {
          graph.edges.set(edge.source, new Map());
        }
        graph.edges.get(edge.source)!.set(edge.target, edge.type);
      }

      return graph;
    } catch (error) {
      throw new Error('JSON解析失败');
    }
  }

  /**
   * 清空图
   */
  clear(): void {
    this.nodes.clear();
    this.edges.clear();
  }

  /**
   * 获取节点数量
   */
  get nodeCount(): number {
    return this.nodes.size;
  }

  /**
   * 获取边数量
   */
  get edgeCount(): number {
    let count = 0;
    for (const targets of this.edges.values()) {
      count += targets.size;
    }
    return count;
  }
}
