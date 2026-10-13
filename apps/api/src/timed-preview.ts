import { BadRequestException } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import { z } from 'zod';
import { timedOptionsSchema } from './timed-validation.js';

const payloadSchema = z
  .object({
    version: z.literal(1),
    id: z.uuid(),
    owner: z.uuid(),
    options: timedOptionsSchema,
    text: z.string().min(1).max(32_000),
    expiresAt: z.number().int().positive(),
  })
  .strict();

export type TimedPreviewPayload = z.infer<typeof payloadSchema>;

/** The browser carries the preview; only the API can authorize its target and options. */
export class TimedPreviewTokens {
  private key: Promise<Buffer> | undefined;

  constructor(private readonly pool: Pool) {}

  private signingKey(): Promise<Buffer> {
    this.key ??= (async () => {
      await this.pool.query(
        'INSERT INTO timed_preview_key(singleton,secret) VALUES(true,$1) ON CONFLICT DO NOTHING',
        [randomBytes(32)],
      );
      const result = await this.pool.query<{ secret: Buffer }>(
        'SELECT secret FROM timed_preview_key WHERE singleton=true',
      );
      return result.rows[0].secret;
    })().catch((error) => {
      this.key = undefined;
      throw error;
    });
    return this.key;
  }

  async issue(payload: TimedPreviewPayload): Promise<string> {
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = createHmac('sha256', await this.signingKey())
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${signature}`;
  }

  async read(token: string): Promise<TimedPreviewPayload> {
    if (token.length > 64_000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
      throw new BadRequestException('Invalid test preview');
    const [encoded, signature] = token.split('.');
    const expected = createHmac('sha256', await this.signingKey())
      .update(encoded)
      .digest();
    const received = Buffer.from(signature ?? '', 'base64url');
    if (
      received.toString('base64url') !== signature ||
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    )
      throw new BadRequestException('Invalid test preview');
    try {
      return payloadSchema.parse(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')));
    } catch {
      throw new BadRequestException('Invalid test preview');
    }
  }
}
