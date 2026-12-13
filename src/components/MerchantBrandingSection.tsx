import { useEffect, useRef, useState } from 'react';
import { Instagram, Loader2, MapPin, Save, Store, Upload, Info } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { toast } from '../lib/toast';
import { normalizeExternalUrl, safeExternalUrl } from '../lib/externalLinks';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_BUCKET = 'merchant-logos';
const SETUP_HINT = 'Bu özellik için merchant_branding_links.sql betiğini Supabase SQL Editor\'da çalıştırın.';

interface Props {
  merchantId?: string;
  userId?: string;
}

function isMissingSetup(message?: string) {
  return /column|schema cache|does not exist|bucket not found|not found/i.test(message || '');
}

/** Esnaf Bilgilerim: işletme logosu, Instagram ve Google Haritalar yorum linki. */
export function MerchantBrandingSection({ merchantId, userId }: Props) {
  const [logoUrl, setLogoUrl] = useState('');
  const [instagram, setInstagram] = useState('');
  const [googleReview, setGoogleReview] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!merchantId) return;
    let cancelled = false;
    supabase
      .from('merchants')
      .select('logo_url, instagram_url, google_review_url')
      .eq('id', merchantId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        const d = data as any;
        setLogoUrl(d.logo_url || '');
        setInstagram(d.instagram_url || '');
        setGoogleReview(d.google_review_url || '');
      });
    return () => {
      cancelled = true;
    };
  }, [merchantId]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Geçersiz dosya', 'Lütfen bir görsel dosyası seçin.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error('Dosya çok büyük', 'Logo en fazla 2 MB olabilir.');
      return;
    }
    if (!userId) return;

    setUploading(true);
    try {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const path = `${userId}/logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(LOGO_BUCKET).upload(path, file, {
        upsert: true,
        contentType: file.type,
        cacheControl: '3600',
      });
      if (error) throw error;
      const { data } = supabase.storage.from(LOGO_BUCKET).getPublicUrl(path);
      setLogoUrl(data.publicUrl);
      toast.success('Logo yüklendi', 'Kalıcı olması için "Değişiklikleri Kaydet" butonuna basın.');
    } catch (err: any) {
      toast.error('Logo yüklenemedi', isMissingSetup(err?.message) ? SETUP_HINT : err?.message || 'Lütfen tekrar deneyin.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!merchantId) return;
    const insta = normalizeExternalUrl(instagram);
    const review = normalizeExternalUrl(googleReview);
    if ((insta && !safeExternalUrl(insta)) || (review && !safeExternalUrl(review))) {
      toast.error('Geçersiz link', 'Lütfen geçerli bir web adresi girin.');
      return;
    }
    setInstagram(insta);
    setGoogleReview(review);
    setSaving(true);
    try {
      const { error } = await supabase
        .from('merchants')
        .update({ logo_url: logoUrl || null, instagram_url: insta || null, google_review_url: review || null })
        .eq('id', merchantId);
      if (error) throw error;
      toast.success('Değişiklikler kaydedildi');
    } catch (err: any) {
      toast.error('Kaydedilemedi', isMissingSetup(err?.message) ? SETUP_HINT : err?.message || 'Lütfen tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-lg p-5 border border-gray-100 space-y-4">
      {/* İşletme Logosu */}
      <div>
        <p className="text-xs font-medium text-gray-500 mb-2">İşletme Logosu</p>
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-full overflow-hidden bg-gradient-to-br from-emerald-100 to-teal-100 flex items-center justify-center border-2 border-emerald-100 flex-shrink-0">
            {logoUrl ? (
              <img src={logoUrl} alt="İşletme logosu" className="w-full h-full object-cover" />
            ) : (
              <Store className="w-8 h-8 text-emerald-600" />
            )}
          </div>
          <div className="min-w-0">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-sm font-semibold hover:bg-emerald-100 disabled:opacity-60 transition"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {logoUrl ? 'Logo Değiştir' : 'Logo Yükle'}
            </button>
            <p className="text-xs text-gray-400 mt-1.5">En fazla 2 MB, kare format önerilir</p>
          </div>
        </div>
      </div>

      {/* Instagram */}
      <div>
        <label htmlFor="merchant-instagram" className="text-xs font-medium text-gray-500 mb-1.5 block">
          Instagram Profil Linki
        </label>
        <div className="relative">
          <Instagram className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-pink-500" />
          <input
            id="merchant-instagram"
            type="url"
            inputMode="url"
            value={instagram}
            onChange={(e) => setInstagram(e.target.value)}
            onBlur={() => setInstagram((v) => normalizeExternalUrl(v))}
            placeholder="https://instagram.com/kullaniciadi"
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition"
          />
        </div>
      </div>

      {/* Google Haritalar */}
      <div>
        <label htmlFor="merchant-google-review" className="text-xs font-medium text-gray-500 mb-1.5 block">
          Google Haritalar Yorum Linki
        </label>
        <div className="relative">
          <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-600" />
          <input
            id="merchant-google-review"
            type="url"
            inputMode="url"
            value={googleReview}
            onChange={(e) => setGoogleReview(e.target.value)}
            onBlur={() => setGoogleReview((v) => normalizeExternalUrl(v))}
            placeholder="https://g.page/r/... veya Google Harita linki"
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 text-sm transition"
          />
        </div>
      </div>

      <p className="flex items-start gap-2 text-xs text-gray-500 bg-gray-50 rounded-xl p-3">
        <Info className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
        Bu linkler müşteri panelinde doğrudan takip ve yorum butonları olarak görünür. Yeni sekmede açılır.
      </p>

      <button
        type="button"
        onClick={handleSave}
        disabled={saving || uploading}
        className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl font-semibold hover:from-emerald-700 hover:to-teal-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
        Değişiklikleri Kaydet
      </button>
    </div>
  );
}
