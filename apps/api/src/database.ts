import { ConflictException, Injectable, OnApplicationShutdown } from '@nestjs/common';
import pg from 'pg';
import { readConfig } from './config.js';

@Injectable()
export class Database implements OnApplicationShutdown {
  private readonly accountsEnabled = readConfig().accountsEnabled;
  readonly pool = new pg.Pool({
    connectionString: readConfig().databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
  });

  constructor() {
    this.pool.on('error', (error) =>
      console.error('Idle database connection error:', error.message),
    );
  }

  /** Serialize writes with account migration, including requests authenticated before a merge. */
  async lockProfile(client: pg.PoolClient, id: string): Promise<string> {
    // Shared for normal writes, exclusive for rare guest/account merges. Acquire
    // this before profile rows to keep merge redirects free of lock-order cycles.
    await client.query('SELECT pg_advisory_xact_lock_shared(19770419)');
    const result = await client.query<{ merged_into_profile_id: string | null }>(
      'SELECT merged_into_profile_id FROM profiles WHERE id=$1 FOR UPDATE',
      [id],
    );
    if (!result.rows[0]) throw new ConflictException('Profile no longer exists');
    const target = result.rows[0].merged_into_profile_id;
    if (
      !this.accountsEnabled &&
      (target || (await client.query('SELECT id FROM users WHERE profile_id=$1', [id])).rowCount)
    )
      throw new ConflictException('Session changed; this attempt belongs to another profile');
    if (!target) return id;
    await client.query('SELECT id FROM profiles WHERE id=$1 FOR UPDATE', [target]);
    return target;
  }

  async transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
