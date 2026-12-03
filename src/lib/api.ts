let inMemoryBearerToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryBearerToken = token;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryBearerToken) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const rawMsg =
      (typeof data?.error === 'string' && data.error) ||
      (typeof data?.message === 'string' && data.message) ||
      (typeof data?.error_description === 'string' && data.error_description) ||
      (typeof data?.msg === 'string' && data.msg) ||
      '';
    const fallback =
      res.status === 403
        ? 'Доступ запрещён (403): недостаточно прав или тест недоступен вашей группе'
        : res.status === 401
        ? 'Требуется авторизация (401)'
        : `Request failed (${res.status})`;
    throw new ApiError(rawMsg || fallback, res.status);
  }
  return data as T;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function fetchProtectedBlob(
  url: string
): Promise<{ objectUrl: string; mimeType: string }> {
  const headers = new Headers();
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (inMemoryBearerToken) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }

  const res = await fetch(url, {
    method: 'GET',
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    throw new ApiError(
      res.status === 401
        ? 'Требуется авторизация (401)'
        : res.status === 403
        ? 'Доступ запрещён (403)'
        : `Не удалось загрузить файл (${res.status})`,
      res.status
    );
  }

  const blob = await res.blob();

  return {
    objectUrl: URL.createObjectURL(blob),
    mimeType: res.headers.get('Content-Type') || blob.type || '',
  };
}
