/**
 * 角色状态相关类型定义
 */

export interface CharacterEmotionalState {
  mood: string;
  energy: number;
  stress: number;
  confidence: number;
  relationships: Record<string, number>;
}

export interface CharacterPhysicalState {
  health: number;
  injuries: string[];
  location: string;
  possessions: string[];
}

export interface CharacterKnowledgeState {
  knownFacts: string[];
  secretsKnown: string[];
  skills: string[];
  goals: string[];
}

export interface CharacterState {
  emotional: CharacterEmotionalState;
  physical: CharacterPhysicalState;
  knowledge: CharacterKnowledgeState;
  summary: string;
}
