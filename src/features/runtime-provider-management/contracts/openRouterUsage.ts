export type OpenRouterUsage =
  | {
      status: 'ok';
      monthlySpendUsd: number | null;
      keyBudgetRemainingUsd: number | null;
      freeRequests: { used: number; limit: number; remaining: number } | null;
      checkedAt: string;
    }
  | { status: 'missing-key' | 'unauthorized' | 'rate-limited' | 'unavailable' };
