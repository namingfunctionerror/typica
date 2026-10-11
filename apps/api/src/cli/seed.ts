import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { z } from 'zod';
import { assessCatalogText, isLanguage, segmentText } from '@typica/typing-core';
import { readConfig } from '../config.js';
import { languageSchema } from '../validation.js';

const sourceSchema = z
  .object({
    kind: z.literal('literature'),
    author: z.string().min(1).max(300),
    work: z.string().min(1).max(500),
    url: z.url({ protocol: /^https?$/ }).max(2_000),
  })
  .strict();
const seedSchema = z
  .object({
    languages: z
      .array(
        z
          .object({
            code: languageSchema,
            nativeName: z.string().min(1).max(100),
            direction: z.enum(['ltr', 'rtl']),
          })
          .strict(),
      )
      .min(1)
      .max(200),
    texts: z
      .array(
        z
          .object({
            id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/),
            language: languageSchema,
            title: z.string().min(1).max(500),
            category: z.string().min(1).max(100),
            tags: z.array(z.string().min(1).max(100)).max(30),
            text: z.string().min(1).max(400_000),
            source: sourceSchema,
          })
          .strict(),
      )
      .min(1)
      .max(100_000),
  })
  .strict();

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export async function seedCatalog(
  pool: pg.Pool,
  input: unknown,
): Promise<{ languages: number; texts: number; versionsCreated: number }> {
  const seed = seedSchema.parse(input);
  const languageIds = new Set(seed.languages.map((language) => language.code));
  if (languageIds.size !== seed.languages.length) throw new Error('Duplicate language codes');
  if (new Set(seed.texts.map((text) => text.id)).size !== seed.texts.length)
    throw new Error('Duplicate text IDs');
  const prepared = seed.texts.map((text) => {
    if (!languageIds.has(text.language))
      throw new Error(`Missing language metadata for ${text.id}`);
    if (!isLanguage(text.language))
      throw new Error(`Assessment does not yet support ${text.language}`);
    const characterCount = segmentText(text.text).length;
    if (!text.text.trim() || characterCount > 100_000)
      throw new Error(`Invalid text size: ${text.id}`);
    // Metadata is part of the immutable revision: a source/title correction must
    // apply to new attempts without rewriting the information in old history.
    const contentHash = hash(
      JSON.stringify({
        text: text.text,
        title: text.title,
        category: text.category,
        tags: text.tags,
        source: text.source,
      }),
    );
    return {
      ...text,
      characterCount,
      assessment: assessCatalogText(text.text, text.language),
      contentHash,
      sourceHash: hash(JSON.stringify(text.source)),
    };
  });
  const client = await pool.connect();
  let versionsCreated = 0;
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('typica:catalog-seed', 0))");
    for (const language of seed.languages) {
      await client.query(
        'INSERT INTO languages(code,native_name,direction) VALUES($1,$2,$3) ON CONFLICT(code) DO UPDATE SET native_name=EXCLUDED.native_name,direction=EXCLUDED.direction',
        [language.code, language.nativeName, language.direction],
      );
    }
    for (const text of prepared) {
      const old = await client.query<{ language_code: string }>(
        'SELECT language_code FROM texts WHERE id=$1',
        [text.id],
      );
      if (old.rows[0] && old.rows[0].language_code !== text.language)
        throw new Error(`Changing language requires a new text ID: ${text.id}`);
      const source = await client.query<{ id: string }>(
        `INSERT INTO text_sources(id,source_hash,kind,author,work,url) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(source_hash) DO UPDATE SET source_hash=EXCLUDED.source_hash RETURNING id`,
        [
          randomUUID(),
          text.sourceHash,
          text.source.kind,
          text.source.author,
          text.source.work,
          text.source.url,
        ],
      );
      await client.query(
        `INSERT INTO texts(id,language_code,title,category,tags,source_id) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,category=EXCLUDED.category,tags=EXCLUDED.tags,source_id=EXCLUDED.source_id,published=true,updated_at=now()`,
        [text.id, text.language, text.title, text.category, text.tags, source.rows[0].id],
      );
      let version = (
        await client.query<{ id: string }>(
          'SELECT id FROM text_versions WHERE text_id=$1 AND content_hash=$2 AND assessment_version=$3',
          [text.id, text.contentHash, text.assessment.version],
        )
      ).rows[0];
      if (!version) {
        const next = await client.query<{ version: number }>(
          'SELECT COALESCE(max(version),0)+1 AS version FROM text_versions WHERE text_id=$1',
          [text.id],
        );
        version = { id: randomUUID() };
        await client.query(
          `INSERT INTO text_versions(id,text_id,version,body,content_hash,assessment_version,character_count,language_code,title,assessment,catalog_metadata)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            version.id,
            text.id,
            next.rows[0].version,
            text.text,
            text.contentHash,
            text.assessment.version,
            text.characterCount,
            text.language,
            text.title,
            text.assessment,
            { category: text.category, tags: text.tags, source: text.source },
          ],
        );
        versionsCreated += 1;
      }
      await client.query('UPDATE texts SET current_version_id=$2 WHERE id=$1', [
        text.id,
        version.id,
      ]);
    }
    // The file is the complete published catalogue; history keeps all old versions.
    await client.query(
      'UPDATE texts SET published=false,updated_at=now() WHERE NOT (id = ANY($1::text[]))',
      [prepared.map((text) => text.id)],
    );
    await client.query('COMMIT');
    return { languages: seed.languages.length, texts: seed.texts.length, versionsCreated };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: npm run seed --workspace @typica/api -- path/to/catalog.json');
  const input: unknown = JSON.parse(await readFile(file, 'utf8'));
  const pool = new pg.Pool({ connectionString: readConfig().databaseUrl });
  try {
    console.log(await seedCatalog(pool, input));
  } finally {
    await pool.end();
  }
}
