-- ============================================================================
-- Giriş ekranı: telefon numarası kayıtlı mı? (KVKK onay kutusunu yalnızca yeni
-- numaralarda göstermek için). Yalnızca true/false döner, kişisel veri döndürmez.
-- Supabase SQL Editor'da bir kez çalıştırın.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.musteri_telefon_kayitli_mi(p_phone text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.customers
     WHERE phone = regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')
  );
$$;

REVOKE ALL ON FUNCTION public.musteri_telefon_kayitli_mi(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.musteri_telefon_kayitli_mi(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
