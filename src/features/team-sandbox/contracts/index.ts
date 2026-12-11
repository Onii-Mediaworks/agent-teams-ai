import type { SandboxBlock, SandboxMode } from '../core/domain/sandboxMode';

export type { SandboxBlock, SandboxMode };

export const TEAM_SANDBOX_CHANNELS = {
  get: 'teamSandbox:get',
  set: 'teamSandbox:set',
} as const;

export interface TeamSandboxView {
  /** False where there is no sandbox to choose: not Linux, or no launcher. */
  available: boolean;
  mode: SandboxMode;
  running: boolean;
  /** The modes that cannot be chosen right now, and why. */
  blocked: Partial<Record<SandboxMode, SandboxBlock>>;
}

export interface TeamSandboxApi {
  get: (teamName: string) => Promise<TeamSandboxView>;
  set: (teamName: string, mode: SandboxMode) => Promise<TeamSandboxView>;
}
