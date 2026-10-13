import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TimedTestFinish, TimedTestPreview, TimedTestSnapshot } from '@typica/contracts';
import {
  createTimedSession,
  eraseTimedText,
  generateWords,
  getTimedMetrics,
  MAX_TIMED_INPUT_UNITS,
  refreshTimedSession,
  segmentText,
  TEST_DURATION_MS,
  typeTimedText,
  type TimedSession,
  type TimedMetrics,
  type WordOptions,
} from '@typica/typing-core';
import { Database } from './database.js';
import { resolveTimedMetrics, type StoredTimedSession } from './timed-result.js';
import { TimedPreviewTokens } from './timed-preview.js';

const READY_LIFETIME_MS = 5 * 60_000;
const PREVIEW_LIFETIME_MS = 24 * 60 * 60_000;
// Browsers can throttle timers in a hidden tab for a minute. This is a delivery
// allowance, not additional typing time; per-action timing is not verifiable here.
const SUBMIT_GRACE_MS = 120_000;
const MAX_ATTEMPTS_PER_MINUTE = 20;
// Entering even a skipped word costs at least a character and a Space, so this
// covers every valid transcript without further requests for generated words.
const TARGET_WORDS = 800;

interface TimedRow {
  id: string;
  profile_id: string;
  status: TimedTestSnapshot['status'];
  ready_expires_at_ms: number;
  deadline_at_ms: number | null;
  session: StoredTimedSession;
  finish_events_hash: string | null;
  result_metrics: TimedMetrics | null;
}

function storedSession(session: TimedRow['session']): Omit<TimedSession, 'characters'> {
  const { characters: _characters, ...stored } = session;
  return stored;
}

function hydrateSession(session: TimedRow['session']): TimedSession {
  return { ...session, characters: session.characters ?? segmentText(session.text) };
}

function secureRandom(): number {
  return randomInt(0, 2 ** 32) / 2 ** 32;
}

/**
 * The server owns the target, start/deadline and scoring. A final transcript is
 * untrusted evidence: this protocol cannot establish when each key was pressed
 * or distinguish automation from human input.
 */
@Injectable()
export class TimedTestsService {
  private readonly previews: TimedPreviewTokens;

  constructor(private readonly database: Database) {
    this.previews = new TimedPreviewTokens(database.pool);
  }

  private async now(client: PoolClient): Promise<number> {
    const result = await client.query<{ now: number }>(
      'SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::double precision AS now',
    );
    return result.rows[0].now;
  }

  private async row(client: PoolClient, owner: string, id: string): Promise<TimedRow> {
    const result = await client.query<TimedRow>(
      'SELECT * FROM timed_attempts WHERE id=$1 AND profile_id=$2 FOR UPDATE',
      [id, owner],
    );
    if (!result.rows[0]) throw new NotFoundException('Timed test not found');
    return result.rows[0];
  }

  private snapshot(row: TimedRow, now: number, includeText = false): TimedTestSnapshot {
    return {
      id: row.id,
      options: row.session.options,
      status: row.status,
      ...(includeText ? { text: row.session.text } : {}),
      metrics:
        row.status === 'finished'
          ? resolveTimedMetrics(row.session, row.result_metrics, now)
          : null,
      durationMs: TEST_DURATION_MS,
      serverNow: now,
      startedAt: row.session.startedAt,
      deadlineAt: row.deadline_at_ms,
      submitDeadlineAt: row.deadline_at_ms === null ? null : row.deadline_at_ms + SUBMIT_GRACE_MS,
      maxInputUnits: MAX_TIMED_INPUT_UNITS,
    };
  }

  private async save(client: PoolClient, row: TimedRow, now: number): Promise<void> {
    await client.query(
      `UPDATE timed_attempts SET status=$2, session=$3, deadline_at_ms=$4,
      finish_events_hash=$5, updated_at_ms=$6, result_metrics=$7 WHERE id=$1`,
      [
        row.id,
        row.status,
        storedSession(row.session),
        row.deadline_at_ms,
        row.finish_events_hash,
        now,
        row.result_metrics,
      ],
    );
  }

  private async expire(client: PoolClient, row: TimedRow, now: number): Promise<void> {
    if (
      (row.status === 'ready' && now >= row.ready_expires_at_ms) ||
      (row.status === 'running' &&
        row.deadline_at_ms !== null &&
        now > row.deadline_at_ms + SUBMIT_GRACE_MS)
    ) {
      row.status = 'abandoned';
      await this.save(client, row, now);
    }
  }

  async preview(owner: string, options: WordOptions): Promise<TimedTestPreview> {
    const id = randomUUID();
    const { text } = generateWords(options, TARGET_WORDS, '', secureRandom);
    const expiresAt = Date.now() + PREVIEW_LIFETIME_MS;
    const previewToken = await this.previews.issue({
      version: 1,
      id,
      owner,
      options,
      text,
      expiresAt,
    });
    return { id, options, text, previewToken, expiresAt };
  }

  async create(owner: string, previewToken: string): Promise<TimedTestSnapshot> {
    const preview = await this.previews.read(previewToken);
    return this.database.transaction(async (client) => {
      owner = await this.database.lockProfile(client, owner);
      const now = await this.now(client);
      // A guest preview may have been prepared immediately before account sign-in.
      // The profile lock holds the merge gate while resolving that original owner.
      const preparedOwner = await client.query<{ id: string }>(
        'SELECT COALESCE(merged_into_profile_id,id) AS id FROM profiles WHERE id=$1',
        [preview.owner],
      );
      if (preparedOwner.rows[0]?.id !== owner)
        throw new BadRequestException('Invalid test preview');
      const existing = await client.query<TimedRow>(
        'SELECT * FROM timed_attempts WHERE id=$1 AND profile_id=$2 FOR UPDATE',
        [preview.id, owner],
      );
      // A lost create acknowledgement can be retried without abandoning its
      // attempt, resetting the deadline or consuming the creation rate budget.
      if (existing.rows[0]) return this.snapshot(existing.rows[0], now, true);
      if (now >= preview.expiresAt) throw new BadRequestException('Test preview expired');
      const count = await client.query<{ total: number }>(
        'SELECT count(*)::integer AS total FROM timed_attempts WHERE profile_id=$1 AND created_at_ms > $2',
        [owner, now - 60_000],
      );
      if (count.rows[0].total >= MAX_ATTEMPTS_PER_MINUTE)
        throw new HttpException('Too many new tests; retry shortly', HttpStatus.TOO_MANY_REQUESTS);
      await client.query(
        "UPDATE timed_attempts SET status='abandoned',updated_at_ms=$2 WHERE profile_id=$1 AND status IN ('ready','running')",
        [owner, now],
      );
      const row: TimedRow = {
        id: preview.id,
        profile_id: owner,
        status: 'ready',
        ready_expires_at_ms: now + READY_LIFETIME_MS,
        deadline_at_ms: null,
        session: createTimedSession(preview.options as WordOptions, preview.text),
        finish_events_hash: null,
        result_metrics: null,
      };
      await client.query(
        `INSERT INTO timed_attempts
        (id,profile_id,status,created_at_ms,updated_at_ms,ready_expires_at_ms,session,rate_updated_at_ms)
        VALUES ($1,$2,$3,$4,$4,$5,$6,$4)`,
        [row.id, owner, row.status, now, row.ready_expires_at_ms, storedSession(row.session)],
      );
      return this.snapshot(row, now, true);
    });
  }

  async get(owner: string, id: string): Promise<TimedTestSnapshot> {
    return this.database.transaction(async (client) => {
      owner = await this.database.lockProfile(client, owner);
      const row = await this.row(client, owner, id);
      const now = await this.now(client);
      await this.expire(client, row, now);
      // A deadline alone cannot produce a result: the client still has to submit its transcript.
      return this.snapshot(row, now, true);
    });
  }

  async start(owner: string, id: string): Promise<TimedTestSnapshot> {
    return this.database.transaction(async (client) => {
      owner = await this.database.lockProfile(client, owner);
      const row = await this.row(client, owner, id);
      const now = await this.now(client);
      await this.expire(client, row, now);
      if (row.status === 'ready') {
        row.status = 'running';
        row.session = { ...row.session, status: 'running', startedAt: now };
        row.deadline_at_ms = now + TEST_DURATION_MS;
        await this.save(client, row, now);
      }
      // Retrying a lost acknowledgement cannot reset the clock.
      return this.snapshot(row, now);
    });
  }

  async finish(owner: string, id: string, transcript: TimedTestFinish): Promise<TimedTestSnapshot> {
    const hash = createHash('sha256').update(JSON.stringify(transcript.events)).digest('hex');
    return this.database.transaction(async (client) => {
      owner = await this.database.lockProfile(client, owner);
      const row = await this.row(client, owner, id);
      const now = await this.now(client);
      if (row.status === 'finished') {
        if (row.finish_events_hash !== hash)
          throw new ConflictException('The completed transcript cannot be changed');
        return this.snapshot(row, now);
      }
      await this.expire(client, row, now);
      if (row.status === 'abandoned') return this.snapshot(row, now);
      if (
        row.status !== 'running' ||
        row.deadline_at_ms === null ||
        row.session.startedAt === null ||
        now < row.deadline_at_ms
      )
        throw new ConflictException('Only an elapsed running test can be finished');

      let session = hydrateSession(row.session);
      // Only ordering is claimed by this protocol. Replay within the fixed server duration;
      // never use client timestamps, claimed metrics, options or target text.
      for (const event of transcript.events) {
        session =
          event.type === 'erase'
            ? eraseTimedText(session, row.session.startedAt)
            : typeTimedText(session, event.value, row.session.startedAt, { extend: false });
      }
      row.session = refreshTimedSession(session, row.deadline_at_ms);
      row.result_metrics = getTimedMetrics(hydrateSession(row.session), row.deadline_at_ms);
      row.status = 'finished';
      row.finish_events_hash = hash;
      await this.save(client, row, now);
      return this.snapshot(row, now);
    });
  }

  async abandon(owner: string, id: string): Promise<TimedTestSnapshot> {
    return this.database.transaction(async (client) => {
      owner = await this.database.lockProfile(client, owner);
      const row = await this.row(client, owner, id);
      const now = await this.now(client);
      if (row.status === 'ready' || row.status === 'running') {
        row.status = 'abandoned';
        await this.save(client, row, now);
      }
      return this.snapshot(row, now);
    });
  }
}
