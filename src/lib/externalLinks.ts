/** Kullanıcının girdiği linki kaydetmeye hazırlar: boşlukları temizler, başında protokol yoksa https:// ekler. */
export function normalizeExternalUrl(value: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^\/+/, '')}`;
}

/** Yalnızca geçerli http(s) linklerini döndürür; aksi halde null (buton gizlenir). */
export function safeExternalUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(normalizeExternalUrl(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}
