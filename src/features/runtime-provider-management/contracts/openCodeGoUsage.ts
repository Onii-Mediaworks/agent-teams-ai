export interface OpenCodeGoUsageWindow {
  usedPercent: number;
  resetsAt: string | null;
  rateLimited: boolean;
}

export type OpenCodeGoUsage =
  | {
      status: 'ok';
      rolling: OpenCodeGoUsageWindow | null;
      weekly: OpenCodeGoUsageWindow | null;
      monthly: OpenCodeGoUsageWindow | null;
      checkedAt: string;
    }
  | { status: 'missing-key' | 'unauthorized' | 'rate-limited' | 'unavailable' };
