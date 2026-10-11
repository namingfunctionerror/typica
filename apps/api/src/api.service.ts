import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import type {
  AttemptFinish,
  AttemptStart,
  CatalogProgress,
  CatalogResponse,
  CatalogText,
  HistoryResponse,
  HistoryAttempt,
  SavedTimedAttempt,
  SavedAttempt,
  TextAssessment,
} from '@typica/contracts';
import { calculateTypingScore, SCORE_VERSION } from '@typica/typing-core';
import { Database } from './database.js';
import { AuthService } from './auth.service.js';
import { startOf } from './validation.js';
import { resolveTimedMetrics, type StoredTimedSession } from './timed-result.js';

interface VersionRow {
  id: string;
  text_id: string;
  character_count: number;
  language_code: string;
  title: string;
  assessment: TextAssessment;
}
interface AttemptRow {
  profile_id: string;
  status: 'started' | 'completed' | 'abandoned';
  start_payload: AttemptStart;
  finish_payload: AttemptFinish | null;
  result: SavedAttempt | null;
}
type HistoryRow =
  | { kind: 'practice'; result: SavedAttempt }
  | {
      kind: 'timed';
      id: string;
      deadline: number;
      session: StoredTimedSession;
      metrics: SavedTimedAttempt['metrics'] | null;
    };

function historyAttempt(row: HistoryRow): HistoryAttempt {
  if (row.kind === 'practice') return { ...row.result, kind: 'practice' };
  return {
    kind: 'timed',
    id: row.id,
    status: 'finished',
    language: row.session.options.language,
    startedAt: new Date(row.session.startedAt!).toISOString(),
    finishedAt: new Date(row.deadline).toISOString(),
    durationMs: 30000,
    options: row.session.options,
    metrics: resolveTimedMetrics(row.session, row.metrics, row.deadline),
  };
}

@Injectable()
export class ApiService {
  constructor(
    private readonly database: Database,
    private readonly auth: AuthService,
  ) {}

  guest(
    request: Request,
    response: Response,
  ): Promise<{ id: string; expiresAt: string; mergedProfileIds?: string[] }> {
    return this.auth.guest(request, response);
  }
  owner(request: Request): Promise<string> {
    return this.auth.owner(request);
  }

  async catalog(): Promise<CatalogResponse> {
    const [languages, texts] = await Promise.all([
      this.database.pool.query(
        'SELECT code, native_name AS "nativeName", direction FROM languages ORDER BY code',
      ),
      this.database.pool.query(`SELECT t.id, v.id AS "versionId", v.version,
        t.language_code AS language, t.title, t.category, t.tags, v.body AS text,
        jsonb_build_object('kind', s.kind, 'author', s.author, 'work', s.work, 'url', s.url) AS source,
        v.assessment FROM texts t JOIN text_versions v ON v.id = t.current_version_id
        JOIN text_sources s ON s.id = t.source_id WHERE t.published ORDER BY t.language_code, t.id`),
    ]);
    return { languages: languages.rows, texts: texts.rows };
  }

  async textVersion(id: string): Promise<CatalogText> {
    const result = await this.database.pool.query<CatalogText>(
      `SELECT text_id AS id,
      id AS "versionId", version, language_code AS language, title, body AS text,
      catalog_metadata->>'category' AS category, catalog_metadata->'tags' AS tags,
      catalog_metadata->'source' AS source, assessment FROM text_versions WHERE id=$1`,
      [id],
    );
    if (!result.rows[0]) throw new NotFoundException('Catalog version not found');
    return result.rows[0];
  }

  private async reference(client: PoolClient, value: AttemptStart): Promise<VersionRow | null> {
    if (value.origin === 'custom') return null;
    const result = await client.query<VersionRow>(
      'SELECT id, text_id, character_count, language_code, title, assessment FROM text_versions WHERE id = $1',
      [value.textVersionId],
    );
    const version = result.rows[0];
    if (!version) throw new BadRequestException('Unknown catalog version');
    if (
      version.character_count !== value.totalCharacters ||
      version.language_code !== value.language
    ) {
      throw new BadRequestException('Attempt does not match catalog version');
    }
    return version;
  }

  private async lockAttempt(client: PoolClient, id: string): Promise<AttemptRow | null> {
    // The advisory lock also serializes creation: a row lock alone cannot lock an absent row.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [id]);
    const result = await client.query<AttemptRow>(
      'SELECT profile_id, status, start_payload, finish_payload, result FROM typing_attempts WHERE id = $1 FOR UPDATE',
      [id],
    );
    return result.rows[0] ?? null;
  }

  private assertOwner(row: AttemptRow, owner: string): void {
    if (row.profile_id !== owner) throw new ConflictException('Attempt ID is unavailable');
  }

  async start(owner: string, value: AttemptStart): Promise<{ id: string; status: string }> {
    return this.database.transaction(async (client) => {
      owner = await this.database.lockProfile(client, owner);
      const row = await this.lockAttempt(client, value.id);
      if (row) {
        this.assertOwner(row, owner);
        if (!isDeepStrictEqual(row.start_payload, value))
          throw new ConflictException('Attempt start is immutable');
        return { id: value.id, status: row.status };
      }
      const version = await this.reference(client, value);
      await client.query(
        `INSERT INTO typing_attempts(id,profile_id,origin,text_version_id,text_id,language_code,status,started_at,start_payload)
        VALUES ($1,$2,$3,$4,$5,$6,'started',$7,$8)`,
        [
          value.id,
          owner,
          value.origin,
          value.textVersionId,
          version?.text_id ?? null,
          value.language,
          value.startedAt,
          value,
        ],
      );
      return { id: value.id, status: 'started' };
    });
  }

  async finish(owner: string, payload: AttemptFinish): Promise<SavedAttempt> {
    // Unsupported-character samples can reconstruct a short private text. They
    // are useful only for local assessment UI, never history or idempotency.
    const value: AttemptFinish =
      payload.origin === 'custom' && payload.assessment
        ? { ...payload, assessment: { ...payload.assessment, unsupportedCharacters: [] } }
        : payload;
    return this.database.transaction(async (client) => {
      owner = await this.database.lockProfile(client, owner);
      const row = await this.lockAttempt(client, value.id);
      if (row) {
        this.assertOwner(row, owner);
        if (row.status === 'completed') {
          if (!isDeepStrictEqual(row.finish_payload, value))
            throw new ConflictException('Completed attempt is immutable');
          return row.result!;
        }
        // Completion wins over a racing navigation/abandon request in either delivery order.
        if (!isDeepStrictEqual(row.start_payload, startOf(value)))
          throw new ConflictException('Attempt start is immutable');
      }
      const version = await this.reference(client, value);
      const cpm =
        value.activeDurationMs > 0
          ? (value.correctCharacters * 60_000) / value.activeDurationMs
          : 0;
      if (!Number.isFinite(cpm))
        throw new BadRequestException('Attempt duration produces an invalid speed');
      const saved: SavedAttempt = {
        ...value,
        assessment: version?.assessment ?? value.assessment,
        status: 'completed',
        textId: version?.text_id ?? null,
        title: version?.title ?? null,
        cpm,
        score: calculateTypingScore(cpm, value.scoringErrors, value.totalCharacters),
        errorRatio: value.scoringErrors / value.totalCharacters,
        scoreVersion: SCORE_VERSION,
        receivedAt: new Date().toISOString(),
      };
      if (row) {
        await client.query(
          `UPDATE typing_attempts SET status='completed',finished_at=$2,finish_payload=$3,result=$4,updated_at=now() WHERE id=$1`,
          [value.id, value.finishedAt, value, saved],
        );
      } else {
        await client.query(
          `INSERT INTO typing_attempts(id,profile_id,origin,text_version_id,text_id,language_code,status,started_at,finished_at,start_payload,finish_payload,result)
          VALUES ($1,$2,$3,$4,$5,$6,'completed',$7,$8,$9,$10,$11)`,
          [
            value.id,
            owner,
            value.origin,
            value.textVersionId,
            version?.text_id ?? null,
            value.language,
            value.startedAt,
            value.finishedAt,
            startOf(value),
            value,
            saved,
          ],
        );
      }
      return saved;
    });
  }

  async abandon(owner: string, id: string): Promise<{ id: string; status: string }> {
    return this.database.transaction(async (client) => {
      owner = await this.database.lockProfile(client, owner);
      const row = await this.lockAttempt(client, id);
      if (!row) throw new NotFoundException('Attempt not found');
      this.assertOwner(row, owner);
      // A late navigation event must not erase an already completed result.
      if (row.status === 'completed') return { id, status: 'completed' };
      if (row.status === 'started')
        await client.query(
          "UPDATE typing_attempts SET status='abandoned',updated_at=now() WHERE id=$1",
          [id],
        );
      return { id, status: 'abandoned' };
    });
  }

  async history(
    owner: string,
    page: number,
    pageSize: number,
    language?: string,
  ): Promise<HistoryResponse> {
    const result = await this.database.pool.query<{ items: HistoryRow[]; total: number }>(
      `WITH selected AS (
      SELECT id, finished_at, 'practice' AS kind
      FROM typing_attempts WHERE profile_id=$1 AND status='completed'
        AND ($2::text IS NULL OR language_code=$2)
      UNION ALL
      SELECT id, to_timestamp(deadline_at_ms / 1000), 'timed' AS kind
      FROM timed_attempts WHERE profile_id=$1 AND status='finished'
        AND ($2::text IS NULL OR session->'options'->>'language'=$2)
    ), slice AS (SELECT * FROM selected ORDER BY finished_at DESC,id DESC,kind DESC LIMIT $3 OFFSET $4),
    details AS (
      SELECT slice.*, CASE WHEN slice.kind='practice'
        THEN jsonb_build_object('kind','practice','result',practice.result)
        ELSE jsonb_build_object('kind','timed','id',timed.id,'deadline',timed.deadline_at_ms,
          'session',timed.session,'metrics',timed.result_metrics) END AS payload
      FROM slice
      LEFT JOIN typing_attempts practice ON slice.kind='practice' AND practice.id=slice.id
      LEFT JOIN timed_attempts timed ON slice.kind='timed' AND timed.id=slice.id
    )
    SELECT COALESCE((SELECT jsonb_agg(payload ORDER BY finished_at DESC,id DESC,kind DESC) FROM details),'[]'::jsonb) AS items,
      (SELECT count(*)::integer FROM selected) AS total`,
      [owner, language ?? null, pageSize, (page - 1) * pageSize],
    );
    return {
      items: result.rows[0].items.map(historyAttempt),
      total: result.rows[0].total,
      page,
      pageSize,
    };
  }

  async historyDetail(
    owner: string,
    kind: 'practice' | 'timed',
    id: string,
  ): Promise<HistoryAttempt> {
    if (kind === 'practice') return { ...(await this.attempt(owner, id)), kind };
    const result = await this.database.pool.query<HistoryRow & { kind: 'timed' }>(
      `SELECT 'timed' AS kind,id,deadline_at_ms AS deadline,session,result_metrics AS metrics
       FROM timed_attempts WHERE id=$1 AND profile_id=$2 AND status='finished'`,
      [id, owner],
    );
    if (!result.rows[0]) throw new NotFoundException('Completed timed test not found');
    return historyAttempt(result.rows[0]);
  }

  async attempt(owner: string, id: string): Promise<SavedAttempt> {
    const result = await this.database.pool.query<{ result: SavedAttempt }>(
      "SELECT result FROM typing_attempts WHERE id=$1 AND profile_id=$2 AND status='completed'",
      [id, owner],
    );
    if (!result.rows[0]) throw new NotFoundException('Completed attempt not found');
    return result.rows[0].result;
  }

  async progress(owner: string): Promise<CatalogProgress> {
    const result = await this.database.pool.query<{
      completedTextIds: string[];
      lastStartedTextId: string | null;
    }>(
      `SELECT
      ARRAY(SELECT DISTINCT text_id FROM typing_attempts WHERE profile_id=$1 AND status='completed' AND text_id IS NOT NULL ORDER BY text_id) AS "completedTextIds",
      (SELECT text_id FROM typing_attempts WHERE profile_id=$1 AND status='started' AND text_id IS NOT NULL ORDER BY started_at DESC,id DESC LIMIT 1) AS "lastStartedTextId"`,
      [owner],
    );
    return result.rows[0];
  }
}
