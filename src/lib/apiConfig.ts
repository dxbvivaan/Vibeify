/**
 * Resolves the backend API base URL.
 * - On desktop Electron / local Vite dev, returns '' so relative `/api/...` routes hit localhost.
 * - On Capacitor mobile (iOS/Android), reads `VITE_API_BASE_URL` or a user-configured URL in localStorage.
 */
export function getApiBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');

  try {
    const saved = (localStorage.getItem('vibeify_api_base_url') || '').trim();
    if (saved) return saved.replace(/\/+$/, '');
  } catch {
    // ignore storage access issues
  }

  return '';
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}
