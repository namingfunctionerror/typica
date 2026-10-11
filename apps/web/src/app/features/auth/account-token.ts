export interface AccountAction {
  action: 'verify' | 'reset';
  token: string;
}

let pendingAction: AccountAction | null = null;

// Run before bootstrap/analytics. Tokens remain in memory and require an explicit POST.
export function captureAccountAction(window: Window): void {
  const url = new URL(window.location.href);
  if (!/\/account\/?$/.test(url.pathname)) return;
  const action = url.searchParams.get('action');
  if (action !== 'verify' && action !== 'reset') return;
  const token = new URLSearchParams(url.hash.slice(1)).get('token') ?? '';
  pendingAction = { action, token: /^[A-Za-z0-9_-]{32,256}$/.test(token) ? token : '' };
  url.hash = '';
  url.searchParams.delete('action');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
}

export function takeAccountAction(): AccountAction | null {
  const action = pendingAction;
  pendingAction = null;
  return action;
}
