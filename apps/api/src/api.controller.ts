import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { assessText, isLanguage, prepareCustomText } from '@typica/typing-core';
import { z } from 'zod';
import { ApiService } from './api.service.js';
import { Database } from './database.js';
import { idSchema, languageSchema, parse, validateFinish, validateStart } from './validation.js';

@Controller()
export class ApiController {
  constructor(
    private readonly api: ApiService,
    private readonly database: Database,
  ) {}

  @Get('health')
  async health() {
    try {
      const ready = await this.database.pool.query<{ ready: boolean }>(
        `SELECT to_regclass('user_sessions') IS NOT NULL
          AND to_regclass('account_action_tokens') IS NOT NULL
          AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('users')
            AND attname='email_verified_at' AND NOT attisdropped)
          AND EXISTS (SELECT 1 FROM texts WHERE published AND current_version_id IS NOT NULL) AS ready`,
      );
      if (!ready.rows[0]?.ready) throw new Error('Migrations or catalog missing');
    } catch {
      throw new ServiceUnavailableException('Database unavailable');
    }
    return { status: 'ok' };
  }

  @Get('catalog')
  catalog() {
    return this.api.catalog();
  }

  @Get('texts/versions/:id')
  textVersion(@Param('id') id: string) {
    return this.api.textVersion(parse(idSchema, id));
  }

  @Post('assess')
  assess(@Body() body: unknown) {
    const value = parse(
      z
        .object({ text: z.string().min(1).max(20_000), language: languageSchema.optional() })
        .strict(),
      body,
    );
    if (value.language !== undefined && !isLanguage(value.language))
      throw new BadRequestException('Unsupported assessment language');
    const text = prepareCustomText(value.text).text;
    return assessText(text, value.language as Parameters<typeof assessText>[1]);
  }

  @Post('guest')
  guest(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    parse(z.object({}).strict(), body);
    return this.api.guest(request, response);
  }

  @Get('history')
  async history(@Req() request: Request, @Query() query: unknown) {
    const value = parse(
      z
        .object({
          page: z.coerce.number().int().min(1).max(1_000_000).default(1),
          pageSize: z.coerce.number().int().min(1).max(100).default(20),
          language: languageSchema.optional(),
        })
        .strict(),
      query,
    );
    return this.api.history(
      await this.api.owner(request),
      value.page,
      value.pageSize,
      value.language,
    );
  }

  @Get('attempts/:id')
  async attempt(@Req() request: Request, @Param('id') id: string) {
    return this.api.attempt(await this.api.owner(request), parse(idSchema, id));
  }

  @Get('history/:kind/:id')
  async historyDetail(
    @Req() request: Request,
    @Param('kind') kind: string,
    @Param('id') id: string,
  ) {
    return this.api.historyDetail(
      await this.api.owner(request),
      parse(z.enum(['practice', 'timed']), kind),
      parse(idSchema, id),
    );
  }

  @Put('attempts/:id/start')
  async start(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    const value = validateStart(body, id);
    return this.api.start(await this.api.owner(request), value);
  }

  @Put('attempts/:id/finish')
  async finish(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    const value = validateFinish(body, id);
    return this.api.finish(await this.api.owner(request), value);
  }

  @Post('attempts/:id/abandon')
  async abandon(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    parse(z.object({}).strict(), body);
    return this.api.abandon(await this.api.owner(request), parse(idSchema, id));
  }

  @Get('progress')
  async progress(@Req() request: Request) {
    return this.api.progress(await this.api.owner(request));
  }
}
