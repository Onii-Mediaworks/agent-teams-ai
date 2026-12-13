import { createHash, timingSafeEqual } from 'node:crypto';

import type { ApiTokenRecord } from '../../core/domain/apiTokens';

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export function secretMatches(record: Pick<ApiTokenRecord, 'hash'>, secret: string): boolean {
  const expected = Buffer.from(record.hash, 'hex');
  const actual = Buffer.from(hashSecret(secret), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
