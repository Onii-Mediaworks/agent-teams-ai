export type WorkspaceScope = 'team' | 'organization' | 'global';
export interface WorkspaceRecord {
  id: string;
  kind: string;
  body: string;
  provenance: string;
  version: number;
  updated: string;
  author: string;
}
export type WorkspaceRequest =
  | { scope: WorkspaceScope; action: 'search'; query: string; kind: string }
  | { scope: WorkspaceScope; action: 'history'; id: string }
  | { scope: WorkspaceScope; action: 'share'; target: WorkspaceScope; id: string; version: number }
  | { scope: WorkspaceScope; action: 'save'; id: string; version: number; body: string };
export const MEMORY_WORKSPACE = 'organizations:memoryWorkspace';
export const KNOWLEDGE_LOOKUP = 'organizations:knowledgeLookup';
export interface KnowledgeCitation {
  id: string;
  title: string;
  url: string;
}
export interface KnowledgeDocument extends KnowledgeCitation {
  text: string;
}
export type KnowledgeRequest =
  | { action: 'search'; scope: 'team' | 'organization'; query: string }
  | { action: 'read'; scope: 'team' | 'organization'; id: string };
export type KnowledgeResult =
  | { connected: false }
  | { connected: true; citations: KnowledgeCitation[]; document?: KnowledgeDocument };
