import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { ApiService } from './api.service.js';
import { TimedTestsService } from './timed-tests.service.js';
import { idSchema, parse } from './validation.js';
import {
  validateTimedCreation,
  validateTimedFinish,
  validateTimedOptions,
} from './timed-validation.js';

@Controller('timed-tests')
export class TimedTestsController {
  constructor(
    private readonly api: ApiService,
    private readonly timed: TimedTestsService,
  ) {}

  @Post()
  async create(@Req() request: Request, @Body() body: unknown) {
    const { previewToken } = validateTimedCreation(body);
    return this.timed.create(await this.api.owner(request), previewToken);
  }

  @Post('preview')
  async preview(@Req() request: Request, @Body() body: unknown) {
    const options = validateTimedOptions(body);
    return this.timed.preview(await this.api.owner(request), options);
  }

  @Get(':id')
  async get(@Req() request: Request, @Param('id') id: string) {
    return this.timed.get(await this.api.owner(request), parse(idSchema, id));
  }

  @Post(':id/start')
  async start(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    parse(z.object({}).strict(), body);
    return this.timed.start(await this.api.owner(request), parse(idSchema, id));
  }

  @Post(':id/finish')
  async finish(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    const value = validateTimedFinish(body);
    return this.timed.finish(await this.api.owner(request), parse(idSchema, id), value);
  }

  @Post(':id/abandon')
  async abandon(@Req() request: Request, @Param('id') id: string, @Body() body: unknown) {
    parse(z.object({}).strict(), body);
    return this.timed.abandon(await this.api.owner(request), parse(idSchema, id));
  }
}
