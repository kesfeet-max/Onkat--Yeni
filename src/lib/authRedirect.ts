/**
 * Giriş / üyelik sonrası geri dönülecek hedefi saklar (yalnızca /checkin/... sayfaları).
 * Okuma işlemi hedefi silmez; hedef sayfa açıldığında clearPostLoginRedirect çağrılır.
 */
const STORAGE_KEY = 'onkati_post_login_redirect';
const DEFAULT_TARGET = '/panel';

function isAllowed(path: string | null | undefined): path is string {
  return typeof path === 'string' && /^\/checkin\/[A-Za-z0-9-]+$/.test(path);
}

export function savePostLoginRedirect(path: string): void {
  if (!isAllowed(path)) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, path);
  } catch {
    /* depolama kapalıysa URL parametresi yeterli */
  }
}

export function getPostLoginRedirect(queryValue?: string | null): string {
  if (isAllowed(queryValue)) return queryValue;
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (isAllowed(stored)) return stored;
  } catch {
    /* yoksay */
  }
  return DEFAULT_TARGET;
}

export function clearPostLoginRedirect(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* yoksay */
  }
}
