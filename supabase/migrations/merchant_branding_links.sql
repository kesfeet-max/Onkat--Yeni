-- ============================================================================
-- İşletme logosu + Instagram + Google Haritalar yorum linki
-- Supabase SQL Editor'da bir kez çalıştırın. Mevcut verilere dokunmaz.
-- ============================================================================

ALTER TABLE public.merchants ADD COLUMN IF NOT EXISTS logo_url text;
ALTER TABLE public.merchants ADD COLUMN IF NOT EXISTS instagram_url text;
ALTER TABLE public.merchants ADD COLUMN IF NOT EXISTS google_review_url text;

-- Logo deposu (herkese açık okuma, 2 MB sınır, yalnızca görsel)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('merchant-logos', 'merchant-logos', true, 2097152,
        ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'])
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = 2097152,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "merchant_logos_public_read" ON storage.objects;
CREATE POLICY "merchant_logos_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'merchant-logos');

-- Esnaf yalnızca kendi klasörüne (kullanıcı kimliği) yükleyebilir / değiştirebilir / silebilir
DROP POLICY IF EXISTS "merchant_logos_owner_insert" ON storage.objects;
CREATE POLICY "merchant_logos_owner_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'merchant-logos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "merchant_logos_owner_update" ON storage.objects;
CREATE POLICY "merchant_logos_owner_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'merchant-logos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "merchant_logos_owner_delete" ON storage.objects;
CREATE POLICY "merchant_logos_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'merchant-logos' AND (storage.foldername(name))[1] = auth.uid()::text);

NOTIFY pgrst, 'reload schema';
