import { auth } from './firebase.ts';

// Kept strictly in React/JS memory — never persisted to localStorage or sessionStorage
let inMemoryJwtToken: string | null = null;

export function setMemoryAuthToken(token: string | null) {
  inMemoryJwtToken = token;
}

export function clearMemoryAuthToken() {
  inMemoryJwtToken = null;
}

export async function getActiveBearerToken(): Promise<string | null> {
  if (inMemoryJwtToken) {
    return inMemoryJwtToken;
  }
  await auth.authStateReady();
  const firebaseUser = auth.currentUser;
  if (firebaseUser) {
    return firebaseUser.getIdToken();
  }
  return null;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  requireToken = true,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (requireToken) {
    const token = await getActiveBearerToken();
    if (!token) {
      throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
    }
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(path, { ...options, headers });
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : { error: await response.text() };

  if (!response.ok) {
    throw new Error(data?.error || 'Ocurrió un error al procesar la solicitud.');
  }

  return data as T;
}

export function formatCurrency(amount: number): string {
  return `S/ ${Number(amount || 0).toFixed(2)}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
