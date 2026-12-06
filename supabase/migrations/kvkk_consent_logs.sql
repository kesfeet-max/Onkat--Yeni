-- ============================================================================
-- KVKK / Kullanım Koşulları onay kayıtları + Admin listesi
-- Supabase SQL Editor'da bir kez çalıştırın. Mevcut tablolara dokunmaz.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.kvkk_consent_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  phone text NOT NULL,
  full_name text,
  consented_at timestamptz NOT NULL DEFAULT now(),
  terms_url text DEFAULT 'https://onkati.com/yasal/musteri-kosullari',
  kvkk_url text DEFAULT 'https://onkati.com/yasal/kvkk'
);

CREATE INDEX IF NOT EXISTS idx_kvkk_logs_consented_at ON public.kvkk_consent_logs(consented_at DESC);
CREATE INDEX IF NOT EXISTS idx_kvkk_logs_phone ON public.kvkk_consent_logs(phone);

-- Doğrudan erişim kapalı: kayıt sunucu (service role) ile yazılır, okuma admin RPC ile yapılır.
ALTER TABLE public.kvkk_consent_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.admin_kvkk_loglari(p_search text DEFAULT NULL, p_limit integer DEFAULT 500)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_admin_id uuid;
  v_digits   text := regexp_replace(coalesce(p_search, ''), '[^0-9]', '', 'g');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Oturum bulunamadı');
  END IF;

  SELECT a.id INTO v_admin_id FROM public.admins a WHERE a.user_id = v_uid LIMIT 1;
  IF v_admin_id IS NULL THEN
    SELECT a.id INTO v_admin_id
      FROM public.admins a
      JOIN auth.users u ON lower(u.email) = lower(a.email)
     WHERE u.id = v_uid
     LIMIT 1;
  END IF;
  IF v_admin_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bu hesap yönetici olarak kayıtlı değil');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'logs', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.consented_at DESC)
        FROM (
          SELECT l.id, l.phone, l.full_name, l.consented_at
            FROM public.kvkk_consent_logs l
           WHERE v_digits = '' OR l.phone LIKE '%' || v_digits || '%'
           ORDER BY l.consented_at DESC
           LIMIT GREATEST(LEAST(COALESCE(p_limit, 500), 2000), 1)
        ) x
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_kvkk_loglari(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_kvkk_loglari(text, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
