import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import {
  type ApiTokenRecord,
  type ApiTokenView,
  assertWithinCreator,
  formatToken,
  isApiScope,
  isExpired,
  isUserTokenRole,
  MAX_TOKENS,
  mayManageToken,
  parseBearer,
  principalForToken,
  validateNewToken,
  validTeamBinding,
} from '../../core/domain/apiTokens';

import { hashSecret, secretMatches } from './apiTokenCrypto';

import type { CreatedApiToken } from '../../contracts/apiTokens';
import type { Principal } from '../../core/domain/roles';

const LAST_USED_WRITE_INTERVAL_MS = 5 * 60_000;

function view(record: ApiTokenRecord): ApiTokenView {
  const { hash: _hash, ...rest } = record;
  void _hash;
  return rest;
}

export class ApiTokenStore {
  private records: ApiTokenRecord[] | null = null;
  private lastWrite = 0;
  /** One change at a time, so two saves cannot overwrite each other. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now
  ) {}

  private async load(): Promise<ApiTokenRecord[]> {
    if (this.records) return this.records;
    let parsed: unknown = [];
    try {
      parsed = JSON.parse(await readFile(this.file, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const list = Array.isArray(parsed) ? parsed : [];
    if (this.records) return this.records;
    this.records = list.filter(
      (entry): entry is ApiTokenRecord =>
        typeof entry?.id === 'string' &&
        typeof entry.name === 'string' &&
        typeof entry.hash === 'string' &&
        typeof entry.createdBy === 'string' &&
        (entry.teamName === undefined ||
          (entry.kind === 'machine' && validTeamBinding(entry.teamName))) &&
        (entry.expiresAt === null ||
          (typeof entry.expiresAt === 'string' && Number.isFinite(Date.parse(entry.expiresAt)))) &&
        (entry.kind === 'user'
          ? typeof entry.user === 'string' && isUserTokenRole(entry.role)
          : entry.kind === 'machine' &&
            Array.isArray(entry.scopes) &&
            entry.scopes.every(isApiScope))
    );
    return this.records;
  }

  private async persist(records: ApiTokenRecord[]): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.tmp`;
    await writeFile(temporary, JSON.stringify(records, null, 2), { mode: 0o600 });
    await rename(temporary, this.file);
    this.lastWrite = this.now();
  }

  private inTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Everything for an admin; otherwise only the tokens the person made. */
  async list(creator?: Principal): Promise<ApiTokenView[]> {
    const records = await this.load();
    return records.filter((record) => !creator || mayManageToken(creator, record)).map(view);
  }

  create(
    input: Parameters<typeof validateNewToken>[0],
    creator: Principal,
    policy?: (record: ApiTokenRecord) => boolean
  ): Promise<CreatedApiToken> {
    return this.inTurn(async () => {
      if (creator.viaToken || creator.source === 'loopback' || creator.source === 'bootstrap')
        throw new Error('Use a named account or the desktop to issue tokens.');
      const valid = validateNewToken(input);
      if (
        valid.kind === 'user' &&
        creator.source &&
        creator.source !== 'desktop' &&
        valid.user !== creator.name
      )
        throw new Error('A token can only represent your own account.');
      assertWithinCreator(creator, valid);
      const records = await this.load();
      if (records.length >= MAX_TOKENS) throw new Error(`At most ${MAX_TOKENS} tokens.`);
      const id = randomBytes(6).toString('hex');
      const secret = randomBytes(32).toString('base64url');
      const created = this.now();
      const record: ApiTokenRecord = {
        id,
        name: valid.name,
        kind: valid.kind,
        createdBy: creator.name,
        issuer: creator.source ?? 'desktop',
        ...(valid.kind === 'machine' && valid.teamName ? { teamName: valid.teamName } : {}),
        scopes: valid.kind === 'machine' ? valid.scopes : [],
        user: valid.kind === 'user' ? valid.user : null,
        role: valid.kind === 'user' ? valid.role : null,
        hash: hashSecret(secret),
        createdAt: new Date(created).toISOString(),
        expiresAt:
          valid.expiresInDays === null
            ? null
            : new Date(created + valid.expiresInDays * 86_400_000).toISOString(),
        lastUsedAt: null,
      };
      if (policy && !policy(record))
        throw new Error(
          'Assign this account a role that covers the requested permissions before issuing a token.'
        );
      const next = [...records, record];
      await this.persist(next);
      this.records = next;
      return { token: view(record), secret: formatToken(id, secret) };
    });
  }

  revoke(id: string, creator: Principal): Promise<void> {
    return this.inTurn(async () => {
      const records = await this.load();
      const target = records.find((record) => record.id === id);
      if (!target) return;
      if (!mayManageToken(creator, target)) throw new Error('That token is not yours to revoke.');
      const next = records.filter((record) => record.id !== id);
      await this.persist(next);
      this.records = next;
    });
  }

  /** Check an already authenticated stream against the live cache without recording activity. */
  isActive(header: string | undefined, policy?: (record: ApiTokenRecord) => boolean): boolean {
    const record = this.validRecord(parseBearer(header));
    return record !== null && (!policy || policy(record));
  }

  private validRecord(parsed: ReturnType<typeof parseBearer>): ApiTokenRecord | null {
    if (!parsed) return null;
    const record = this.records?.find((entry) => entry.id === parsed.id);
    if (!record || !secretMatches(record, parsed.secret) || isExpired(record, this.now())) {
      return null;
    }
    return record;
  }

  async authenticate(
    header: string | undefined,
    policy?: (record: ApiTokenRecord) => boolean
  ): Promise<Principal | null> {
    const parsed = parseBearer(header);
    if (!parsed) return null;
    await this.load();
    const record = this.validRecord(parsed);
    if (!record || (policy && !policy(record))) return null;
    const now = this.now();
    if (now - this.lastWrite > LAST_USED_WRITE_INTERVAL_MS) {
      void this.inTurn(async () => {
        const current = await this.load();
        const next = current.map((entry) =>
          entry.id === record.id ? { ...entry, lastUsedAt: new Date(now).toISOString() } : entry
        );
        await this.persist(next);
        this.records = next;
      }).catch(() => undefined);
    }
    return principalForToken(record);
  }
}
