import { DOCUMENT, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import type {
  AttemptFinish,
  AttemptStart,
  CatalogLanguage,
  CatalogProgress,
  HistoryResponse,
  HistoryAttempt,
  SavedAttempt,
} from '@typica/contracts';

interface PendingWrite {
  key: string;
  path: string;
  method: 'PUT' | 'POST';
  body: AttemptStart | AttemptFinish | Record<string, never>;
  /** A permanent rejection stays visible and durable until an explicit retry. */
  failedStatus?: number;
  /** Bind each durable write to the profile that created it. */
  profileId?: string;
}
const LEGACY_OUTBOX_KEY = 'typica.attempt-outbox.v1';
const OUTBOX_PREFIX = 'typica.attempt-outbox.v2:';
export const HISTORY_OWNER_KEY = 'typica.history-owner.v1';

function isPendingWrite(value: unknown): value is PendingWrite {
  if (!value || typeof value !== 'object') return false;
  const write = value as Partial<PendingWrite>;
  const match =
    typeof write.path === 'string' &&
    /^\/attempts\/([\da-f-]+)\/(start|finish|abandon)$/.exec(write.path);
  return Boolean(
    match &&
    write.key === `${match[1]}:${match[2]}` &&
    write.method === (match[2] === 'abandon' ? 'POST' : 'PUT') &&
    (write.profileId === undefined || (typeof write.profileId === 'string' && !!write.profileId)) &&
    write.body &&
    typeof write.body === 'object',
  );
}

function sameOperation(left: PendingWrite, right: PendingWrite): boolean {
  return (
    left.profileId === right.profileId &&
    left.key === right.key &&
    left.path === right.path &&
    left.method === right.method &&
    JSON.stringify(left.body) === JSON.stringify(right.body)
  );
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Same-origin API; the server derives ownership from its HttpOnly session cookie. */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...init.headers },
    signal: init.signal ?? AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new ApiError(response.status, `Request failed (${response.status})`);
  return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
}

@Injectable({ providedIn: 'root' })
export class HistoryService {
  private readonly document = inject(DOCUMENT);
  readonly items = signal<HistoryAttempt[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly syncError = signal(false);
  readonly languages = signal<CatalogLanguage[]>([]);
  readonly progress = signal<CatalogProgress>({ completedTextIds: [], lastStartedTextId: null });
  readonly pageSize = 20;
  private readonly pending = signal<PendingWrite[]>([]);
  private readonly unsavedKeys = new Set<string>();
  private storageError = false;
  readonly pendingCount = computed(
    () => new Set(this.pending().map((write) => write.key.split(':')[0])).size,
  );
  private guest: Promise<void> | null = null;
  private syncing: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private requestRevision = 0;
  private language = '';
  private initialized = false;
  private profileId: string | null = null;
  private mergedProfileIds = new Set<string>();
  private readonly onOnline = () => this.syncStoredWrites();
  private readonly onFocus = () => this.syncStoredWrites();
  private readonly onStorage = (event: StorageEvent) => {
    if (event.key === HISTORY_OWNER_KEY && this.profileId && event.newValue !== this.profileId) {
      // Account cookies are shared across tabs; discard the previous account's UI state.
      this.document.defaultView?.location.reload();
      return;
    }
    if (
      event.key === null ||
      event.key === LEGACY_OUTBOX_KEY ||
      event.key.startsWith(OUTBOX_PREFIX)
    ) {
      this.syncStoredWrites();
    }
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.retryTimer);
      this.document.defaultView?.removeEventListener('online', this.onOnline);
      this.document.defaultView?.removeEventListener('focus', this.onFocus);
      this.document.defaultView?.removeEventListener('storage', this.onStorage);
    });
  }

  initialize(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.restore();
    this.document.defaultView?.addEventListener('online', this.onOnline);
    this.document.defaultView?.addEventListener('focus', this.onFocus);
    this.document.defaultView?.addEventListener('storage', this.onStorage);
    void this.refreshProgress();
    void this.flush();
  }

  start(attempt: AttemptStart): void {
    this.enqueue({
      key: `${attempt.id}:start`,
      path: `/attempts/${attempt.id}/start`,
      method: 'PUT',
      body: attempt,
    });
  }
  finish(attempt: AttemptFinish): void {
    this.initialize();
    this.enqueue({
      key: `${attempt.id}:finish`,
      path: `/attempts/${attempt.id}/finish`,
      method: 'PUT',
      body: attempt,
    });
    // Persist the complete facts before superseding an unsent start.
    const start = this.pending().find((write) => write.key === `${attempt.id}:start`);
    if (start && !this.unsavedKeys.has(`${attempt.id}:finish`)) this.remove(start);
  }
  abandon(id: string): void {
    this.enqueue({
      key: `${id}:abandon`,
      path: `/attempts/${id}/abandon`,
      method: 'POST',
      body: {},
    });
  }
  private enqueue(write: PendingWrite): void {
    this.initialize();
    try {
      const owner =
        this.profileId ?? this.document.defaultView?.localStorage.getItem(HISTORY_OWNER_KEY);
      if (owner) write.profileId = owner;
    } catch {
      /* An unbound first-visit write is bound during guest bootstrap. */
    }
    this.restore();
    this.persist(write);
    void this.flush();
  }
  private syncStoredWrites(): void {
    this.restore();
    if (!this.retryTimer && this.pendingCount()) void this.flush();
  }
  private restore(): void {
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) return;
      const legacyRaw = storage.getItem(LEGACY_OUTBOX_KEY);
      if (legacyRaw) {
        const legacy: unknown = JSON.parse(legacyRaw);
        if (Array.isArray(legacy)) {
          for (const write of legacy.filter(isPendingWrite)) {
            const key = OUTBOX_PREFIX + write.key;
            if (!storage.getItem(key)) storage.setItem(key, JSON.stringify(write));
          }
          // Remove the old array only after every operation is copied successfully.
          storage.removeItem(LEGACY_OUTBOX_KEY);
        }
      }
      const stored = new Map<string, PendingWrite>();
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (!key?.startsWith(OUTBOX_PREFIX)) continue;
        const value: unknown = JSON.parse(storage.getItem(key) ?? 'null');
        if (isPendingWrite(value) && key === OUTBOX_PREFIX + value.key && this.ownsWrite(value))
          stored.set(value.key, value);
      }
      // Failed localStorage writes remain in memory and can still reach the API.
      for (const write of this.pending()) {
        if (this.unsavedKeys.has(write.key) && this.ownsWrite(write)) stored.set(write.key, write);
      }
      const priority = (write: PendingWrite) =>
        write.key.endsWith(':start') ? 0 : write.key.endsWith(':finish') ? 1 : 2;
      this.pending.set(
        [...stored.values()].sort((left, right) => priority(left) - priority(right)),
      );
      if (this.pending().some((write) => write.failedStatus !== undefined))
        this.syncError.set(true);
    } catch {
      this.storageError = true;
      this.syncError.set(true);
    }
  }
  private ownsWrite(write: PendingWrite): boolean {
    return (
      !this.profileId ||
      !write.profileId ||
      write.profileId === this.profileId ||
      this.mergedProfileIds.has(write.profileId)
    );
  }
  private persist(write: PendingWrite): void {
    this.pending.update((items) => [...items.filter((item) => item.key !== write.key), write]);
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) throw new Error('Local storage is unavailable');
      storage.setItem(OUTBOX_PREFIX + write.key, JSON.stringify(write));
      this.unsavedKeys.delete(write.key);
      this.storageError = false;
    } catch {
      this.unsavedKeys.add(write.key);
      this.storageError = true;
      this.syncError.set(true);
    }
  }
  private remove(write: PendingWrite): void {
    try {
      const storage = this.document.defaultView?.localStorage;
      const key = OUTBOX_PREFIX + write.key;
      const raw = storage?.getItem(key);
      const stored: unknown = raw ? JSON.parse(raw) : null;
      // Never rewrite the entire queue or erase another operation's newer payload.
      if (isPendingWrite(stored) && sameOperation(stored, write)) storage?.removeItem(key);
      this.storageError = false;
    } catch {
      this.storageError = true;
      this.syncError.set(true);
    }
    this.unsavedKeys.delete(write.key);
    this.pending.update((items) => items.filter((item) => !sameOperation(item, write)));
  }
  /** Share one cookie bootstrap between history and server-controlled typing tests. */
  ensureGuest(): Promise<void> {
    return (this.guest ??= this.initializeGuest().catch((error) => {
      this.guest = null;
      throw error;
    }));
  }
  invalidateGuest(): void {
    this.guest = null;
  }
  private async initializeGuest(): Promise<void> {
    let entered = false;
    const request = async () => {
      entered = true;
      const session = await apiRequest<{ id: string; mergedProfileIds?: string[] }>('/guest', {
        method: 'POST',
        body: '{}',
      });
      if (typeof session.id !== 'string' || !session.id) throw new Error('Invalid session');
      this.profileId = session.id;
      // Only the authenticated server can prove which former guests belong to
      // this account. Keep their original IDs on durable writes; the API checks
      // that same merge mapping when accepting an expected-owner header.
      this.mergedProfileIds = new Set(
        Array.isArray(session.mergedProfileIds)
          ? session.mergedProfileIds.filter((id) => typeof id === 'string' && !!id)
          : [],
      );
      try {
        this.document.defaultView?.localStorage.setItem(HISTORY_OWNER_KEY, session.id);
      } catch {
        /* Optional cross-tab signal. */
      }
      this.restore();
    };
    try {
      const locks = this.document.defaultView?.navigator.locks;
      if (locks) {
        // Cookies are shared across tabs. Serializing bootstrap ensures each
        // later request resumes the first token instead of replacing its owner.
        await locks.request('typica.guest', { mode: 'exclusive' }, request);
        return;
      }
    } catch (error) {
      // An unavailable LockManager may fall back to per-tab initialization. A
      // failed HTTP request must retain its normal retry path, not run twice.
      if (entered) throw error;
    }
    await request();
  }
  private flush(): Promise<void> {
    if (this.syncing) return this.syncing;
    this.syncing = this.flushPending().finally(() => {
      this.syncing = null;
      // A write can arrive while the previous batch refreshes catalog progress.
      // Do not bypass the retry delay after a transient failure.
      if (!this.retryTimer && this.pending().some((write) => write.failedStatus === undefined)) {
        void this.flush();
      }
    });
    return this.syncing;
  }
  private async flushPending(): Promise<void> {
    if (!this.pending().some((write) => write.failedStatus === undefined)) {
      if (this.pending().length) this.syncError.set(true);
      return;
    }
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    try {
      await this.ensureGuest();
      let write: PendingWrite | undefined;
      while ((write = this.pending().find((item) => item.failedStatus === undefined))) {
        if (!write.profileId && this.profileId) {
          write = { ...write, profileId: this.profileId };
          this.persist(write);
        }
        const current = write;
        try {
          await apiRequest(current.path, {
            method: current.method,
            body: JSON.stringify(current.body),
            headers: current.profileId ? { 'X-Typica-Profile': current.profileId } : {},
          });
        } catch (error) {
          if (
            error instanceof ApiError &&
            error.status >= 400 &&
            error.status < 500 &&
            ![401, 408, 425, 429].includes(error.status)
          ) {
            // In particular, a 409 after guest expiry belongs to the old owner.
            // Preserve its ID and payload; never recreate it under a new owner.
            this.restore();
            if (this.pending().some((item) => sameOperation(item, current))) {
              this.persist({ ...current, failedStatus: error.status });
            }
            this.syncError.set(true);
            continue;
          }
          throw error;
        }
        this.remove(current);
      }
      this.syncError.set(
        this.storageError || this.pending().some((write) => write.failedStatus !== undefined),
      );
      await this.refreshProgress();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) this.guest = null;
      this.syncError.set(true);
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined;
        void this.flush();
      }, 15_000);
    }
  }
  async prepareForIdentityChange(): Promise<void> {
    await this.ensureGuest();
    this.restore();
    await this.flush();
    if (this.pendingCount())
      throw new Error('Save your pending practice before changing accounts.');
  }
  async retry(): Promise<void> {
    this.initialize();
    this.restore();
    for (const { failedStatus, ...write } of this.pending()) {
      if (failedStatus !== undefined) this.persist(write);
    }
    await this.flush();
    await this.load(this.page(), this.language);
  }
  async load(page = 1, language = ''): Promise<void> {
    this.initialize();
    this.restore();
    const revision = ++this.requestRevision;
    this.loading.set(true);
    this.error.set(null);
    this.language = language;
    try {
      await this.ensureGuest();
      await this.flush();
      const query = new URLSearchParams({ page: String(page), pageSize: String(this.pageSize) });
      if (language) query.set('language', language);
      const result = await apiRequest<HistoryResponse>(`/history?${query}`);
      if (revision !== this.requestRevision) return;
      this.items.set(result.items);
      this.total.set(result.total);
      this.page.set(result.page);
    } catch (error) {
      if (revision !== this.requestRevision) return;
      if (error instanceof ApiError && error.status === 401) this.guest = null;
      this.error.set('history.loadError');
    } finally {
      if (revision === this.requestRevision) this.loading.set(false);
    }
  }
  async getAttempt(id: string): Promise<SavedAttempt> {
    await this.ensureGuest();
    return apiRequest<SavedAttempt>(`/attempts/${encodeURIComponent(id)}`);
  }
  async getHistoryAttempt(kind: HistoryAttempt['kind'], id: string): Promise<HistoryAttempt> {
    await this.ensureGuest();
    return apiRequest<HistoryAttempt>(`/history/${kind}/${encodeURIComponent(id)}`);
  }
  async refreshProgress(): Promise<void> {
    try {
      await this.ensureGuest();
      this.progress.set(await apiRequest<CatalogProgress>('/progress'));
    } catch {
      /* Catalog and active typing remain usable without a guest connection. */
    }
  }
}
