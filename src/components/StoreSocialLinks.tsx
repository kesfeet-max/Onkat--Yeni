import { Instagram, MapPin } from 'lucide-react';
import { safeExternalUrl } from '../lib/externalLinks';

interface Props {
  instagramUrl?: string | null;
  googleReviewUrl?: string | null;
}

/**
 * Esnaf kartının altındaki Instagram / Google yorum butonları.
 * Link girilmemişse buton gösterilmez; tıklama yalnızca istemcide yeni sekmede açılır (sunucuya istek yok).
 */
export function StoreSocialLinks({ instagramUrl, googleReviewUrl }: Props) {
  const instagram = safeExternalUrl(instagramUrl);
  const review = safeExternalUrl(googleReviewUrl);
  if (!instagram && !review) return null;

  return (
    <div className="mt-3 flex gap-2">
      {instagram && (
        <a
          href={instagram}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border border-pink-200 bg-pink-50 text-pink-700 text-xs font-semibold hover:bg-pink-100 transition"
        >
          <Instagram className="w-3.5 h-3.5" />
          Instagram'da Takip Et
        </a>
      )}
      {review && (
        <a
          href={review}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition"
        >
          <MapPin className="w-3.5 h-3.5" />
          Yorum Yap (Google)
        </a>
      )}
    </div>
  );
}
