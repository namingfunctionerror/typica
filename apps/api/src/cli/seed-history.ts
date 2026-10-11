import { createHash } from 'node:crypto';
import { createApp } from '../app.js';
import { ApiService } from '../api.service.js';
import { Database } from '../database.js';
import { readConfig } from '../config.js';

// Deliberately separate from the production catalog seed.
const config = readConfig();
const databaseUrl = new URL(config.databaseUrl);
if (
  process.env['NODE_ENV'] === 'production' ||
  !['localhost', '127.0.0.1', '[::1]'].includes(databaseUrl.hostname)
)
  throw new Error('Demo history can only be seeded in a local development database');
const profileId = process.argv[2];
if (!profileId || !/^[a-f0-9-]{36}$/i.test(profileId))
  throw new Error('Usage: npm run db:seed:history -- <local-profile-id>');
const app = await createApp({ logger: false });
try {
  const database = app.get(Database);
  const api = app.get(ApiService);
  if (
    !(
      await database.pool.query('SELECT id FROM profiles WHERE id=$1 AND expires_at>now()', [
        profileId,
      ])
    ).rowCount
  )
    throw new Error('No active local profile with this ID');
  const catalog = await api.catalog();
  const passages = catalog.texts.filter((text) => text.language === 'en').slice(0, 3);
  if (passages.length < 3) throw new Error('Seed the catalog first');
  let inserted = 0;
  for (const [index, daysAgo] of [0, 1, 7].entries()) {
    const hex = createHash('sha256')
      .update(`typica:demo-history:${profileId}:${index}`)
      .digest('hex');
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    if ((await database.pool.query('SELECT id FROM typing_attempts WHERE id=$1', [id])).rowCount)
      continue;
    const text = passages[index];
    const end = new Date();
    end.setDate(end.getDate() - daysAgo);
    end.setMinutes(Math.max(0, end.getMinutes() - 3));
    const characters = text.assessment.characterCount;
    const duration = Math.max(60_000, Math.round((characters / (250 + index * 35)) * 60_000));
    await api.finish(profileId, {
      id,
      origin: 'catalog',
      textVersionId: text.versionId,
      language: text.language,
      totalCharacters: characters,
      startedAt: new Date(end.getTime() - duration).toISOString(),
      finishedAt: end.toISOString(),
      activeDurationMs: duration,
      typedCharacters: characters,
      correctCharacters: characters,
      scoringErrors: 3 + index,
      displayErrors: 3 + index,
      countedInputs: characters + 3 + index,
      averageKeyIntervalMs: Math.round(duration / characters),
      keyIntervalSamples: characters - 1,
      pausedDurationMs: 0,
      recoveredDurationMs: 0,
      rules: { stopOnError: false, mergeErrors: true, recoverPauseTime: false },
      rulesChanges: [],
      keyboardPlatform: 'windows',
      assessment: null,
    });
    inserted++;
  }
  console.log(
    `Added ${inserted} demo results to local profile ${profileId} (today, yesterday, and an earlier date).`,
  );
} finally {
  await app.close();
}
