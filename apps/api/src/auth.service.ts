import {
  ConflictException,
  HttpException,
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { PoolClient, Pool } from 'pg';
import type { AuthProvider, AuthSession, AuthUser } from '@typica/contracts';
import { Database } from './database.js';
import { readConfig } from './config.js';
import { configuredProviders, providerConfig } from './auth-config.js';
import { assertMailConfigured, sendAuthMail } from './auth-mail.js';
import {
  checkPassword,
  cookieToken,
  freshToken,
  hashPassword,
  hashToken,
  verifyIdentityToken,
} from './auth-crypto.js';

const GUEST_COOKIE = 'typica_guest';
const SESSION_COOKIE = 'typica_session';
const OAUTH_COOKIE = 'typica_oauth';
const AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Provider names obey the same length bounds as names entered in the profile. */
const providerDisplayName = (name: string | undefined, email: string): string => {
  const normalized = Array.from(
    (name || email.split('@')[0]).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').trim(),
  )
    .slice(0, 25)
    .join('');
  return Array.from(normalized).length >= 3 ? normalized : 'Typist';
};
interface UserRow {
  id: string;
  profile_id: string;
  email: string;
  display_name: string;
  password_hash: string | null;
  username: string;
  email_verified_at: Date | null;
}
interface SessionRow extends UserRow {
  expires_at: Date;
}
const userOf = (row: UserRow): AuthUser => ({
  id: row.id,
  email: row.email,
  displayName: row.display_name,
  emailVerified: Boolean(row.email_verified_at),
  hasPassword: Boolean(row.password_hash),
});

@Injectable()
export class AuthService {
  private readonly accountsEnabled = readConfig().accountsEnabled;
  private readonly recoveryQueue: {
    user: Pick<UserRow, 'id' | 'email'>;
    action: 'reset' | 'password-changed';
    locale?: string;
  }[] = [];
  private readonly pendingRecovery = new Set<string>();
  private activeRecovery = 0;

  constructor(private readonly database: Database) {}

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: readConfig().cookieSecure,
      sameSite: 'lax' as const,
      path: '/api',
    };
  }
  private async session(request: Request): Promise<SessionRow | null> {
    // Existing account cookies must not regain access to account history while
    // the application is running with accounts disabled.
    if (!this.accountsEnabled) return null;
    const token = cookieToken(request, SESSION_COOKIE);
    if (!token) return null;
    const result = await this.database.pool.query<SessionRow>(
      `SELECT u.*,s.expires_at FROM user_sessions s JOIN users u ON u.id=s.user_id
       WHERE s.token_hash=$1 AND s.expires_at>now()`,
      [hashToken(token)],
    );
    return result.rows[0] ?? null;
  }
  private async guestProfile(
    request: Request,
    client: Pool | PoolClient = this.database.pool,
  ): Promise<string | null> {
    const token = cookieToken(request, GUEST_COOKIE);
    if (!token) return null;
    const result = await client.query<{ id: string }>(
      `SELECT p.id FROM profiles p WHERE p.token_hash=$1 AND p.expires_at>now()
       AND NOT EXISTS (SELECT 1 FROM users u WHERE u.profile_id=p.id)`,
      [hashToken(token)],
    );
    return result.rows[0]?.id ?? null;
  }
  async status(request: Request): Promise<AuthSession> {
    const session = await this.session(request);
    return {
      accountsEnabled: this.accountsEnabled,
      user: session ? userOf(session) : null,
      profileId: session?.email_verified_at ? session.profile_id : await this.guestProfile(request),
      providers: this.accountsEnabled ? configuredProviders() : [],
    };
  }
  async owner(request: Request): Promise<string> {
    const session = await this.session(request);
    const profile = session?.email_verified_at
      ? session.profile_id
      : await this.guestProfile(request);
    if (!profile) throw new UnauthorizedException('Session required');
    const expected = request.headers['x-typica-profile'];
    if (expected !== undefined && expected !== profile) {
      // A durable write can outlive the guest-to-account cookie transition. Only
      // the verified destination account may replay its mapped guest's records.
      const validId =
        typeof expected === 'string' &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(expected);
      const merged =
        session?.email_verified_at && validId
          ? await this.database.pool.query(
              'SELECT id FROM profiles WHERE id=$1 AND merged_into_profile_id=$2',
              [expected, session.profile_id],
            )
          : null;
      if (!merged?.rowCount)
        throw new ConflictException('Session changed; this attempt belongs to another profile');
    }
    return profile;
  }
  async guest(
    request: Request,
    response: Response,
  ): Promise<{ id: string; expiresAt: string; mergedProfileIds?: string[] }> {
    const session = await this.session(request);
    if (session?.email_verified_at) {
      const merged = await this.database.pool.query<{ id: string }>(
        'SELECT id FROM profiles WHERE merged_into_profile_id=$1 ORDER BY created_at,id',
        [session.profile_id],
      );
      return {
        id: session.profile_id,
        expiresAt: session.expires_at.toISOString(),
        mergedProfileIds: merged.rows.map((row) => row.id),
      };
    }
    let token = cookieToken(request, GUEST_COOKIE);
    const expiresAt = new Date(Date.now() + AGE_MS);
    const result = token
      ? await this.database.pool.query<{ id: string }>(
          `UPDATE profiles p SET expires_at=$2 WHERE token_hash=$1 AND expires_at>now()
       AND NOT EXISTS (SELECT 1 FROM users u WHERE u.profile_id=p.id) RETURNING id`,
          [hashToken(token), expiresAt],
        )
      : null;
    let id = result?.rows[0]?.id;
    if (!id) {
      id = randomUUID();
      token = freshToken();
      await this.database.pool.query(
        'INSERT INTO profiles(id,token_hash,expires_at) VALUES ($1,$2,$3)',
        [id, hashToken(token), expiresAt],
      );
    }
    response.cookie(GUEST_COOKIE, token, { ...this.cookieOptions(), maxAge: AGE_MS });
    return { id, expiresAt: expiresAt.toISOString() };
  }
  async rateLimit(request: Request, email?: string): Promise<void> {
    const keys = [
      { value: `ip:${request.ip ?? request.socket.remoteAddress ?? 'unknown'}`, limit: 30 },
    ];
    if (email) keys.push({ value: `email:${email}`, limit: 10 });
    for (const key of keys) {
      const result = await this.database.pool.query<{ attempts: number }>(
        `INSERT INTO auth_rate_limits(key_hash,attempts,resets_at) VALUES ($1,1,now()+interval '15 minutes')
         ON CONFLICT (key_hash) DO UPDATE SET
          attempts=CASE WHEN auth_rate_limits.resets_at<=now() THEN 1 ELSE auth_rate_limits.attempts+1 END,
          resets_at=CASE WHEN auth_rate_limits.resets_at<=now() THEN now()+interval '15 minutes' ELSE auth_rate_limits.resets_at END
         RETURNING attempts`,
        [hashToken(key.value)],
      );
      if (result.rows[0].attempts > key.limit)
        throw new HttpException('Too many attempts. Please try again later.', 429);
    }
  }
  private async requireGuestMode(request: Request): Promise<void> {
    if (await this.session(request))
      throw new ConflictException('Sign out before switching accounts');
  }
  private async revokeGuest(client: PoolClient, profileId: string): Promise<void> {
    await client.query('UPDATE profiles SET token_hash=$2,expires_at=now() WHERE id=$1', [
      profileId,
      hashToken(freshToken()),
    ]);
  }
  private async createUser(
    client: PoolClient,
    email: string,
    name: string,
    password: string | null,
    guestId: string | null,
    verified = false,
  ): Promise<UserRow> {
    await client.query('SELECT pg_advisory_xact_lock(19770419)');
    if (guestId) {
      const valid = await client.query<{ id: string }>(
        `SELECT p.id FROM profiles p WHERE p.id=$1 AND p.expires_at>now() AND p.merged_into_profile_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM users u WHERE u.profile_id=p.id) FOR UPDATE`,
        [guestId],
      );
      if (!valid.rows[0]) guestId = null;
    }
    const profileId = guestId ?? randomUUID();
    if (guestId) {
      await client.query('SELECT id FROM profiles WHERE id=$1 FOR UPDATE', [guestId]);
      if ((await client.query('SELECT id FROM users WHERE profile_id=$1', [guestId])).rowCount) {
        throw new ConflictException('Session changed. Please try again.');
      }
      await this.revokeGuest(client, guestId);
    } else {
      await client.query('INSERT INTO profiles(id,token_hash,expires_at) VALUES ($1,$2,now())', [
        profileId,
        hashToken(freshToken()),
      ]);
    }
    const result = await client.query<UserRow>(
      `INSERT INTO users(id,profile_id,email,display_name,password_hash,username,email_verified_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        randomUUID(),
        profileId,
        email,
        name,
        password,
        `user_${randomUUID().replaceAll('-', '')}`,
        verified ? new Date() : null,
      ],
    );
    return result.rows[0];
  }
  private async mergeGuest(
    client: PoolClient,
    guestId: string | null,
    profileId: string,
  ): Promise<void> {
    if (!guestId || guestId === profileId) return;
    await client.query('SELECT pg_advisory_xact_lock(19770419)');
    await client.query('SELECT id FROM profiles WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [
      [guestId, profileId],
    ]);
    // A second concurrent upgrade must never transfer another account's history.
    if (
      (
        await client.query(
          `SELECT id FROM profiles p WHERE id=$1 AND (expires_at<=now() OR merged_into_profile_id IS NOT NULL
      OR EXISTS (SELECT 1 FROM users u WHERE u.profile_id=p.id))`,
          [guestId],
        )
      ).rowCount
    )
      return;
    await client.query('UPDATE typing_attempts SET profile_id=$2 WHERE profile_id=$1', [
      guestId,
      profileId,
    ]);
    // Preserve completed tests; close the guest's active test before combining owners.
    await client.query(
      `UPDATE timed_attempts SET status='abandoned',session=jsonb_set(session,'{status}','"abandoned"')
      WHERE profile_id=$1 AND status IN ('ready','running')`,
      [guestId],
    );
    await client.query('UPDATE timed_attempts SET profile_id=$2 WHERE profile_id=$1', [
      guestId,
      profileId,
    ]);
    await this.revokeGuest(client, guestId);
    await client.query('UPDATE profiles SET merged_into_profile_id=$2 WHERE id=$1', [
      guestId,
      profileId,
    ]);
  }
  private async issueSession(client: PoolClient, user: UserRow): Promise<string> {
    const token = freshToken();
    await client.query(
      'INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,$3)',
      [hashToken(token), user.id, new Date(Date.now() + AGE_MS)],
    );
    return token;
  }
  private finishSession(
    response: Response,
    token: string,
    user: UserRow,
    guestId: string | null = null,
  ): AuthSession {
    if (user.email_verified_at) response.clearCookie(GUEST_COOKIE, this.cookieOptions());
    response.clearCookie(OAUTH_COOKIE, {
      ...this.cookieOptions(),
      path: '/api/auth',
      sameSite: readConfig().cookieSecure ? 'none' : 'lax',
    });
    response.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), maxAge: AGE_MS });
    return {
      accountsEnabled: this.accountsEnabled,
      user: userOf(user),
      profileId: user.email_verified_at ? user.profile_id : guestId,
      providers: configuredProviders(),
    };
  }
  async register(
    request: Request,
    response: Response,
    value: {
      email: string;
      password: string;
      displayName: string;
      locale?: string;
    },
  ): Promise<AuthSession> {
    assertMailConfigured();
    await this.requireGuestMode(request);
    await this.rateLimit(request, value.email);
    const password = await hashPassword(value.password);
    try {
      const result = await this.database.transaction(async (client) => {
        // The mailbox is not proved yet: keep practice under its separate guest
        // cookie and do not attach it to a potentially preregistered email account.
        const user = await this.createUser(client, value.email, value.displayName, password, null);
        return { user, token: await this.issueSession(client, user) };
      });
      const session = this.finishSession(
        response,
        result.token,
        result.user,
        await this.guestProfile(request),
      );
      try {
        await this.deliverAction(result.user, 'verify', value.locale);
      } catch {
        console.error('Initial verification email delivery failed.');
        return { ...session, verificationDeliveryFailed: true };
      }
      return session;
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new ConflictException('Email is unavailable. Try signing in.');
      throw error;
    }
  }
  async login(
    request: Request,
    response: Response,
    value: { identifier: string; password: string },
  ): Promise<AuthSession> {
    await this.requireGuestMode(request);
    await this.rateLimit(request, value.identifier);
    const result = await this.database.pool.query<UserRow>(
      'SELECT * FROM users WHERE email=$1 OR username=$1',
      [value.identifier],
    );
    const snapshot = result.rows[0];
    if (!(await checkPassword(value.password, snapshot?.password_hash ?? null)) || !snapshot)
      throw new UnauthorizedException('Email, username or password is incorrect');
    const auth = await this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(19770419)');
      const current = await client.query<UserRow>('SELECT * FROM users WHERE id=$1 FOR UPDATE', [
        snapshot.id,
      ]);
      const user = current.rows[0];
      // A reset racing the expensive password check must not mint a fresh session
      // for credentials that have just been revoked.
      if (!user || user.password_hash !== snapshot.password_hash)
        throw new UnauthorizedException('Email, username or password is incorrect');
      if (user.email_verified_at)
        await this.mergeGuest(client, await this.guestProfile(request, client), user.profile_id);
      return { user, token: await this.issueSession(client, user) };
    });
    return this.finishSession(response, auth.token, auth.user, await this.guestProfile(request));
  }

  private async requireAccount(request: Request, verified = true): Promise<SessionRow> {
    const user = await this.session(request);
    if (!user) throw new UnauthorizedException('Sign in required');
    if (verified && !user.email_verified_at)
      throw new ForbiddenException('Verify your email first');
    return user;
  }
  private async deliverAction(
    user: Pick<UserRow, 'id' | 'email'>,
    purpose: 'verify' | 'reset',
    locale = 'en',
    request?: Request,
  ): Promise<void> {
    const token = await this.database.transaction(async (client) => {
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [user.id]);
      if (request) await this.assertCurrentSession(client, request, user.id);
      const recent = await client.query(
        `SELECT token_hash FROM account_action_tokens
        WHERE user_id=$1 AND purpose=$2 AND expires_at>now() AND created_at>now()-interval '60 seconds'`,
        [user.id, purpose],
      );
      if (recent.rows[0]) return null;
      const token = freshToken();
      await client.query('DELETE FROM account_action_tokens WHERE user_id=$1 AND purpose=$2', [
        user.id,
        purpose,
      ]);
      await client.query(
        `INSERT INTO account_action_tokens(token_hash,user_id,purpose,expires_at)
        VALUES ($1,$2,$3,now()+($4::integer * interval '1 minute'))`,
        [hashToken(token), user.id, purpose, purpose === 'verify' ? 1440 : 30],
      );
      return token;
    });
    if (!token) return;
    const allowed = ['en', 'es', 'de', 'fr', 'it', 'pt-br', 'pt-pt', 'ru'];
    const language = allowed.includes(locale) ? locale : 'en';
    const url = `${readConfig().webOrigin}/${language}/account/?action=${purpose}#token=${token}`;
    try {
      await sendAuthMail({ to: user.email, action: purpose, url, locale: language });
    } catch {
      // Permit an explicit retry after a delivery failure, without persisting the
      // secret or printing provider response bodies that could contain it.
      await this.database.pool.query('DELETE FROM account_action_tokens WHERE token_hash=$1', [
        hashToken(token),
      ]);
      throw new ServiceUnavailableException('Email delivery is unavailable. Please try again.');
    }
  }
  async resendVerification(request: Request, locale?: string): Promise<{ status: 'sent' }> {
    assertMailConfigured();
    const user = await this.requireAccount(request, false);
    await this.rateLimit(request, user.email);
    if (!user.email_verified_at) await this.deliverAction(user, 'verify', locale);
    return { status: 'sent' };
  }
  async verifyEmail(request: Request, response: Response, token: string): Promise<AuthSession> {
    const session = await this.requireAccount(request, false);
    await this.rateLimit(request, session.email);
    const auth = await this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(19770419)');
      const current = await client.query<UserRow>('SELECT * FROM users WHERE id=$1 FOR UPDATE', [
        session.id,
      ]);
      const user = current.rows[0];
      const valid = await client.query(
        `DELETE FROM account_action_tokens WHERE token_hash=$1 AND user_id=$2
        AND purpose='verify' AND expires_at>now() RETURNING user_id`,
        [hashToken(token), user.id],
      );
      if (!valid.rowCount) throw new BadRequestException('Verification link is invalid or expired');
      // Recheck the browser session inside the transaction: a concurrent reset
      // may have revoked it since requireAccount ran.
      await this.assertCurrentSession(client, request, user.id);
      await client.query(
        'UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1',
        [user.id],
      );
      user.email_verified_at ??= new Date();
      await this.mergeGuest(client, await this.guestProfile(request, client), user.profile_id);
      await client.query('DELETE FROM user_sessions WHERE user_id=$1', [user.id]);
      return { user, token: await this.issueSession(client, user) };
    });
    return this.finishSession(response, auth.token, auth.user);
  }
  private async assertCurrentSession(
    client: PoolClient,
    request: Request,
    userId: string,
  ): Promise<void> {
    const token = cookieToken(request, SESSION_COOKIE);
    const current = token
      ? await client.query(
          'SELECT user_id FROM user_sessions WHERE token_hash=$1 AND user_id=$2 AND expires_at>now()',
          [hashToken(token), userId],
        )
      : null;
    if (!current?.rowCount) throw new UnauthorizedException('Session expired');
  }
  async requestPasswordReset(
    request: Request,
    identifier: string,
    locale?: string,
  ): Promise<{ status: 'sent' }> {
    assertMailConfigured();
    await this.rateLimit(request, identifier);
    const result = await this.database.pool.query<UserRow>(
      'SELECT * FROM users WHERE email=$1 OR username=$1',
      [identifier],
    );
    const user = result.rows[0];
    // Do not await provider latency only for existing users: the generic response
    // must not expose account existence through a slow or unavailable mail service.
    if (user) this.enqueueAccountMail(user, 'reset', locale);
    return { status: 'sent' };
  }
  async requestCurrentPasswordReset(
    request: Request,
    locale?: string,
  ): Promise<{ status: 'sent' }> {
    const user = await this.requireAccount(request);
    assertMailConfigured();
    await this.rateLimit(request, user.email);
    // The recipient comes only from the authenticated account. Unlike the public
    // recovery request, this known-account flow can report a delivery failure.
    await this.deliverAction(user, 'reset', locale, request);
    return { status: 'sent' };
  }
  private enqueueAccountMail(
    user: Pick<UserRow, 'id' | 'email'>,
    action: 'reset' | 'password-changed',
    locale?: string,
  ): void {
    const key = `${action}:${user.id}`;
    if (this.pendingRecovery.has(key) || this.pendingRecovery.size >= 100) return;
    this.pendingRecovery.add(key);
    this.recoveryQueue.push({ user, action, locale });
    setImmediate(() => this.dispatchRecovery());
  }
  private dispatchRecovery(): void {
    while (this.activeRecovery < 4 && this.recoveryQueue.length) {
      const job = this.recoveryQueue.shift()!;
      this.activeRecovery++;
      const work =
        job.action === 'reset'
          ? this.deliverAction(job.user, 'reset', job.locale)
          : sendAuthMail({
              to: job.user.email,
              action: 'password-changed',
              url: `${readConfig().webOrigin}/en/account/`,
              locale: 'en',
            });
      void work
        .catch(() => console.error('Account email delivery failed.'))
        .finally(() => {
          this.activeRecovery--;
          this.pendingRecovery.delete(`${job.action}:${job.user.id}`);
          this.dispatchRecovery();
        });
    }
  }
  async resetPassword(
    request: Request,
    response: Response,
    token: string,
    password: string,
  ): Promise<{ status: 'reset' }> {
    await this.rateLimit(request);
    const passwordHash = await hashPassword(password);
    const resetUser = await this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(19770419)');
      const action = await client.query<{ user_id: string }>(
        `SELECT user_id FROM account_action_tokens
        WHERE token_hash=$1 AND purpose='reset' AND expires_at>now()`,
        [hashToken(token)],
      );
      if (!action.rows[0]) throw new BadRequestException('Reset link is invalid or expired');
      const userId = action.rows[0].user_id;
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
      const consumed = await client.query(
        `DELETE FROM account_action_tokens WHERE token_hash=$1
        AND purpose='reset' AND expires_at>now() RETURNING user_id`,
        [hashToken(token)],
      );
      if (!consumed.rowCount) throw new BadRequestException('Reset link is invalid or expired');
      await client.query('UPDATE users SET password_hash=$2,email_verified_at=now() WHERE id=$1', [
        userId,
        passwordHash,
      ]);
      await client.query('DELETE FROM account_action_tokens WHERE user_id=$1', [userId]);
      await client.query('DELETE FROM user_sessions WHERE user_id=$1', [userId]);
      const email = await client.query<{ email: string }>('SELECT email FROM users WHERE id=$1', [
        userId,
      ]);
      return { id: userId, email: email.rows[0].email };
    });
    // Resetting a different account must not sign the current browser out of its
    // unrelated account. The target's sessions are already revoked server-side.
    const tokenCookie = cookieToken(request, SESSION_COOKIE);
    if (tokenCookie) {
      const current = await this.session(request);
      if (!current || current.id === resetUser.id)
        response.clearCookie(SESSION_COOKIE, this.cookieOptions());
    }
    this.enqueueAccountMail(resetUser, 'password-changed');
    return { status: 'reset' };
  }
  async updateProfile(request: Request, value: { displayName: string }): Promise<AuthSession> {
    const session = await this.requireAccount(request);
    await this.rateLimit(request, session.email);
    const user = await this.database.transaction(async (client) => {
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [session.id]);
      await this.assertCurrentSession(client, request, session.id);
      const result = await client.query<UserRow>(
        'UPDATE users SET display_name=$2 WHERE id=$1 RETURNING *',
        [session.id, value.displayName],
      );
      return result.rows[0];
    });
    return {
      accountsEnabled: this.accountsEnabled,
      user: userOf(user),
      profileId: user.profile_id,
      providers: configuredProviders(),
    };
  }
  async revokeOtherSessions(request: Request): Promise<{ revoked: number }> {
    const session = await this.requireAccount(request);
    await this.rateLimit(request, session.email);
    return this.database.transaction(async (client) => {
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [session.id]);
      await this.assertCurrentSession(client, request, session.id);
      const result = await client.query(
        'DELETE FROM user_sessions WHERE user_id=$1 AND token_hash<>$2',
        [session.id, hashToken(cookieToken(request, SESSION_COOKIE)!)],
      );
      return { revoked: result.rowCount ?? 0 };
    });
  }
  async logout(request: Request, response: Response): Promise<void> {
    const account = await this.session(request);
    const token = cookieToken(request, SESSION_COOKIE);
    if (token)
      await this.database.pool.query('DELETE FROM user_sessions WHERE token_hash=$1', [
        hashToken(token),
      ]);
    response.clearCookie(SESSION_COOKIE, this.cookieOptions());
    response.clearCookie(OAUTH_COOKIE, {
      ...this.cookieOptions(),
      path: '/api/auth',
      sameSite: readConfig().cookieSecure ? 'none' : 'lax',
    });
    // A pending account has never claimed its guest history. Keep that cookie
    // usable when the person signs out to correct an email or choose a provider.
    if (account?.email_verified_at) response.clearCookie(GUEST_COOKIE, this.cookieOptions());
  }
  async oauthStart(
    request: Request,
    response: Response,
    provider: AuthProvider,
  ): Promise<{ url: string }> {
    await this.requireGuestMode(request);
    await this.rateLimit(request);
    if (!configuredProviders().includes(provider))
      throw new BadRequestException('Sign-in provider is unavailable');
    const config = providerConfig(provider);
    const state = freshToken(),
      browser = freshToken(),
      nonce = freshToken(),
      verifier = freshToken();
    await this.database.pool.query('DELETE FROM oauth_states WHERE expires_at<=now()');
    await this.database.pool.query(
      `INSERT INTO oauth_states(state_hash,browser_hash,provider,nonce,verifier,guest_profile_id,expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,now()+interval '10 minutes')`,
      [
        hashToken(state),
        hashToken(browser),
        provider,
        nonce,
        verifier,
        await this.guestProfile(request),
      ],
    );
    response.cookie(OAUTH_COOKIE, browser, {
      ...this.cookieOptions(),
      path: '/api/auth',
      sameSite: readConfig().cookieSecure ? 'none' : 'lax',
      maxAge: 10 * 60 * 1000,
    });
    const url = new URL(config.authorizationUrl);
    const params: Record<string, string> = {
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: provider === 'google' ? 'openid email profile' : 'name email',
      state,
      nonce,
    };
    if (provider === 'google')
      Object.assign(params, {
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        prompt: 'select_account',
      });
    else params['response_mode'] = 'form_post';
    url.search = new URLSearchParams(params).toString();
    return { url: url.href };
  }
  async oauthCallback(
    request: Request,
    response: Response,
    provider: AuthProvider,
    payload: { state?: string; code?: string; error?: string },
  ): Promise<void> {
    const browser = cookieToken(request, OAUTH_COOKIE);
    response.clearCookie(OAUTH_COOKIE, {
      ...this.cookieOptions(),
      path: '/api/auth',
      sameSite: readConfig().cookieSecure ? 'none' : 'lax',
    });
    if (!browser || !payload.state || !/^[A-Za-z0-9_-]{43}$/.test(payload.state))
      throw new UnauthorizedException('Invalid sign-in session');
    const result = await this.database.pool.query<{
      nonce: string;
      verifier: string;
      guest_profile_id: string | null;
    }>(
      `DELETE FROM oauth_states WHERE state_hash=$1 AND browser_hash=$2 AND provider=$3
       AND expires_at>now() RETURNING nonce,verifier,guest_profile_id`,
      [hashToken(payload.state), hashToken(browser), provider],
    );
    const state = result.rows[0];
    if (!state || payload.error || !payload.code || payload.code.length > 4096)
      throw new UnauthorizedException('Sign-in could not be completed');
    await this.requireGuestMode(request);
    const config = providerConfig(provider);
    const form: Record<string, string> = {
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'authorization_code',
      code: payload.code,
      redirect_uri: config.redirectUri,
    };
    if (provider === 'google') form['code_verifier'] = state.verifier;
    const exchange = await fetch(config.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    });
    if (!exchange.ok) throw new UnauthorizedException('Identity provider rejected sign-in');
    const tokens = (await exchange.json()) as { id_token?: string };
    if (typeof tokens.id_token !== 'string')
      throw new UnauthorizedException('Identity token missing');
    const identity = await verifyIdentityToken(tokens.id_token, config, state.nonce);
    const auth = await this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(19770419)');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        `${provider}:${identity.sub}`,
      ]);
      const existing = await client.query<UserRow>(
        'SELECT u.* FROM users u JOIN oauth_identities i ON i.user_id=u.id WHERE i.provider=$1 AND i.subject=$2',
        [provider, identity.sub],
      );
      let user = existing.rows[0];
      // The start request captured this guest in a browser-bound, one-use state.
      // It may have been upgraded in another tab while the provider was open.
      const guest = state.guest_profile_id;
      if (!user) {
        const emailMatch = await client.query<UserRow>(
          'SELECT * FROM users WHERE email=$1 FOR UPDATE',
          [identity.email],
        );
        const pending = emailMatch.rows[0];
        if (pending?.email_verified_at)
          throw new ConflictException('Use your existing sign-in method');
        if (pending) {
          // Verified provider proof can recover an unverified preregistration,
          // but never inherit its attacker-chosen password or pending sessions.
          const recovered = await client.query<UserRow>(
            `UPDATE users SET email_verified_at=now(),password_hash=NULL,
            display_name=$2 WHERE id=$1 RETURNING *`,
            [pending.id, providerDisplayName(identity.name, identity.email)],
          );
          user = recovered.rows[0];
          await client.query('DELETE FROM user_sessions WHERE user_id=$1', [user.id]);
          await client.query('DELETE FROM account_action_tokens WHERE user_id=$1', [user.id]);
          await this.mergeGuest(client, guest, user.profile_id);
        } else {
          user = await this.createUser(
            client,
            identity.email,
            providerDisplayName(identity.name, identity.email),
            null,
            guest,
            true,
          );
        }
        await client.query(
          'INSERT INTO oauth_identities(provider,subject,user_id) VALUES ($1,$2,$3)',
          [provider, identity.sub, user.id],
        );
      } else await this.mergeGuest(client, guest, user.profile_id);
      return { user, token: await this.issueSession(client, user) };
    });
    this.finishSession(response, auth.token, auth.user);
  }
}
