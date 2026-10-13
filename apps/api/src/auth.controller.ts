import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AuthService } from './auth.service.js';
import { parse } from './validation.js';
import { readConfig } from './config.js';

const email = z.string().trim().toLowerCase().email().max(254);
const displayName = z
  .string()
  .trim()
  .max(50)
  .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u)
  .refine((value) => {
    const length = Array.from(value).length;
    return length >= 3 && length <= 25;
  }, 'Display name must contain 3–25 characters');
const identifier = z.string().trim().toLowerCase().min(1).max(254);
const strongPassword = z
  .string()
  .min(12)
  .max(128)
  .regex(/[0-9]/)
  .regex(/[^\p{L}\p{N}\s]/u);
const locale = z.enum(['en', 'es', 'de', 'fr', 'it', 'pt-br', 'pt-pt', 'ru']).optional();
const actionToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const providerSchema = z.enum(['google', 'apple']);
const callbackSchema = z.object({
  state: z.string().max(100).optional(),
  code: z.string().max(4096).optional(),
  error: z.string().max(200).optional(),
});

@Injectable()
class AccountsEnabledGuard implements CanActivate {
  private readonly accountsEnabled = readConfig().accountsEnabled;

  canActivate(context: ExecutionContext): boolean {
    // Guard the routed handler rather than URL text, including trailing slashes
    // and provider callbacks, before validation, cookies, mail or database writes.
    if (context.getHandler() === AuthController.prototype.session) return true;
    if (!this.accountsEnabled)
      throw new ServiceUnavailableException('Accounts are temporarily unavailable');
    return true;
  }
}

@Controller('auth')
@UseGuards(AccountsEnabledGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Get('session')
  session(@Req() request: Request) {
    return this.auth.status(request);
  }
  @Post('register')
  register(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: unknown,
  ) {
    return this.auth.register(
      request,
      response,
      parse(
        z
          .object({
            email,
            locale,
            password: strongPassword,
            displayName,
          })
          .strict(),
        body,
      ),
    );
  }
  @Post('login')
  @HttpCode(200)
  login(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: unknown,
  ) {
    return this.auth.login(
      request,
      response,
      parse(
        z.union([
          z.object({ identifier, password: z.string().min(1).max(128) }).strict(),
          z
            .object({ email, password: z.string().min(1).max(128) })
            .strict()
            .transform((value) => ({ identifier: value.email, password: value.password })),
        ]),
        body,
      ),
    );
  }
  @Post('logout')
  @HttpCode(204)
  logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: unknown,
  ) {
    parse(z.object({}).strict(), body);
    return this.auth.logout(request, response);
  }
  @Post('email/resend')
  @HttpCode(200)
  resend(@Req() request: Request, @Body() body: unknown) {
    const value = parse(z.object({ locale }).strict(), body);
    return this.auth.resendVerification(request, value.locale);
  }
  @Post('email/verify')
  @HttpCode(200)
  verify(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: unknown,
  ) {
    const value = parse(z.object({ token: actionToken }).strict(), body);
    return this.auth.verifyEmail(request, response, value.token);
  }
  @Post('password/request')
  @HttpCode(200)
  requestReset(@Req() request: Request, @Body() body: unknown) {
    const value = parse(z.object({ identifier, locale }).strict(), body);
    return this.auth.requestPasswordReset(request, value.identifier, value.locale);
  }
  @Post('password/request-current')
  @HttpCode(200)
  requestCurrentReset(@Req() request: Request, @Body() body: unknown) {
    const value = parse(z.object({ locale }).strict(), body);
    return this.auth.requestCurrentPasswordReset(request, value.locale);
  }
  @Post('password/reset')
  @HttpCode(200)
  reset(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() body: unknown,
  ) {
    const value = parse(z.object({ token: actionToken, password: strongPassword }).strict(), body);
    return this.auth.resetPassword(request, response, value.token, value.password);
  }
  @Post('profile')
  @HttpCode(200)
  profile(@Req() request: Request, @Body() body: unknown) {
    return this.auth.updateProfile(request, parse(z.object({ displayName }).strict(), body));
  }
  @Post('sessions/revoke')
  @HttpCode(200)
  revokeSessions(@Req() request: Request, @Body() body: unknown) {
    parse(z.object({}).strict(), body);
    return this.auth.revokeOtherSessions(request);
  }
  @Post(':provider/start')
  start(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Param('provider') provider: string,
    @Body() body: unknown,
  ) {
    parse(z.object({}).strict(), body);
    return this.auth.oauthStart(request, response, parse(providerSchema, provider));
  }
  @Get('google/callback')
  async google(@Req() request: Request, @Res() response: Response, @Query() query: unknown) {
    await this.callback(request, response, 'google', query);
  }
  @Post('apple/callback')
  async apple(@Req() request: Request, @Res() response: Response, @Body() body: unknown) {
    await this.callback(request, response, 'apple', body);
  }
  private async callback(
    request: Request,
    response: Response,
    provider: 'google' | 'apple',
    body: unknown,
  ) {
    try {
      await this.auth.oauthCallback(request, response, provider, parse(callbackSchema, body));
      response.redirect(303, '/account?welcome=1');
    } catch {
      // Never expose authorization codes, tokens, database errors or provider messages.
      response.redirect(303, '/account?error=signin');
    }
  }
}
