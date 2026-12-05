-- ============================================================================
-- Canlı Puan Talepleri (Kasa QR / NFC → /checkin/[işletme_kodu])
-- Önkoşul: phone_only_auth_and_audit.sql (onkati_normalize_phone fonksiyonu).
-- Supabase SQL Editor'da bir kez çalıştırın.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.point_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_code text NOT NULL,
  merchant_id uuid REFERENCES public.merchants(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_phone text,
  status text NOT NULL DEFAULT 'pending',
  purchase_amount numeric,
  points_earned numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

-- Tablo önceden varsa eksik alanları tamamla
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS business_code text;
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS merchant_id uuid REFERENCES public.merchants(id) ON DELETE CASCADE;
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE;
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS customer_phone text;
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS purchase_amount numeric;
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS points_earned numeric;
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.point_requests ADD COLUMN IF NOT EXISTS completed_at timestamptz;

ALTER TABLE public.point_requests DROP CONSTRAINT IF EXISTS point_requests_status_check;
ALTER TABLE public.point_requests
  ADD CONSTRAINT point_requests_status_check CHECK (status IN ('pending', 'completed', 'expired'));

CREATE INDEX IF NOT EXISTS idx_point_requests_merchant_status ON public.point_requests(merchant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_point_requests_customer ON public.point_requests(customer_id, created_at);

-- Doğrudan erişim kapalı; tüm işlemler aşağıdaki güvenli RPC'ler üzerinden yapılır.
ALTER TABLE public.point_requests ENABLE ROW LEVEL SECURITY;

-- 15 dakikayı geçen bekleyen talepleri 'expired' yapar
CREATE OR REPLACE FUNCTION public.onkati_expire_point_requests()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.point_requests
     SET status = 'expired'
   WHERE status = 'pending'
     AND created_at < now() - interval '15 minutes';
$$;

-- Müşteri: işletme koduna puan talebi gönderir
CREATE OR REPLACE FUNCTION public.musteri_puan_talebi_olustur(p_business_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code     text := upper(trim(coalesce(p_business_code, '')));
  v_store_id integer;
  v_merchant RECORD;
  v_customer RECORD;
  v_existing RECORD;
  v_new_id   uuid;
BEGIN
  PERFORM public.onkati_expire_point_requests();

  BEGIN
    v_store_id := nullif(regexp_replace(v_code, '[^0-9]', '', 'g'), '')::integer;
  EXCEPTION WHEN others THEN
    v_store_id := NULL;
  END;

  IF v_store_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Geçersiz işletme kodu.');
  END IF;

  SELECT id, user_id, store_id, store_name, phone, is_active
    INTO v_merchant
    FROM public.merchants
   WHERE store_id = v_store_id
   LIMIT 1;

  IF v_merchant.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'İşletme bulunamadı.');
  END IF;
  IF v_merchant.is_active = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bu işletme şu anda puan işlemi yapamıyor.');
  END IF;

  SELECT id, phone, is_active
    INTO v_customer
    FROM public.customers
   WHERE user_id = auth.uid()
   LIMIT 1;

  IF v_customer.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Puan talebi için müşteri hesabınızla giriş yapmalısınız.');
  END IF;
  IF v_customer.is_active = false THEN
    RETURN jsonb_build_object('success', false, 'error', 'Hesabınız askıya alınmıştır.');
  END IF;

  -- Güvenlik: işletme veya kasiyer kendi telefon numarasına puan talebi oluşturamaz
  IF v_merchant.user_id = auth.uid()
     OR public.onkati_normalize_phone(v_merchant.phone) = public.onkati_normalize_phone(v_customer.phone)
     OR EXISTS (
       SELECT 1 FROM public.cashiers c
        WHERE c.merchant_id = v_merchant.id
          AND (c.customer_id = v_customer.id
               OR public.onkati_normalize_phone(c.phone) = public.onkati_normalize_phone(v_customer.phone))
     ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'İşletme veya kasiyer kendi telefon numarasına puan talebi gönderemez.');
  END IF;

  -- Aynı işletmede bekleyen talep varsa yenisini açma, onu kullan
  SELECT id INTO v_existing
    FROM public.point_requests
   WHERE merchant_id = v_merchant.id
     AND customer_id = v_customer.id
     AND status = 'pending'
   ORDER BY created_at DESC
   LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    v_new_id := v_existing.id;
  ELSE
    INSERT INTO public.point_requests (business_code, merchant_id, customer_id, customer_phone, status)
    VALUES ('ONK-' || lpad(v_merchant.store_id::text, 4, '0'), v_merchant.id, v_customer.id,
            public.onkati_normalize_phone(v_customer.phone), 'pending')
    RETURNING id INTO v_new_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'request_id', v_new_id, 'store_name', v_merchant.store_name);
END;
$$;

-- Müşteri: talebinin anlık durumunu sorgular
CREATE OR REPLACE FUNCTION public.musteri_puan_talebi_durumu(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req     RECORD;
  v_balance numeric := 0;
BEGIN
  PERFORM public.onkati_expire_point_requests();

  SELECT r.id, r.status, r.purchase_amount, r.points_earned, r.merchant_id, r.customer_id, m.store_name
    INTO v_req
    FROM public.point_requests r
    JOIN public.customers c ON c.id = r.customer_id
    JOIN public.merchants m ON m.id = r.merchant_id
   WHERE r.id = p_request_id
     AND c.user_id = auth.uid();

  IF v_req.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Talep bulunamadı.');
  END IF;

  SELECT COALESCE(balance, 0) INTO v_balance
    FROM public.store_customer_balances
   WHERE customer_id = v_req.customer_id AND merchant_id = v_req.merchant_id;

  RETURN jsonb_build_object(
    'success', true,
    'status', v_req.status,
    'store_name', v_req.store_name,
    'purchase_amount', v_req.purchase_amount,
    'points_earned', v_req.points_earned,
    'balance', COALESCE(v_balance, 0)
  );
END;
$$;

-- Esnaf: bekleyen talepleri listeler
CREATE OR REPLACE FUNCTION public.esnaf_bekleyen_puan_talepleri()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_merchant_id uuid;
BEGIN
  PERFORM public.onkati_expire_point_requests();

  SELECT id INTO v_merchant_id FROM public.merchants WHERE user_id = auth.uid() LIMIT 1;
  IF v_merchant_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Esnaf hesabı bulunamadı.');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'requests', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', r.id,
               'customer_phone', r.customer_phone,
               'created_at', r.created_at
             ) ORDER BY r.created_at)
        FROM public.point_requests r
       WHERE r.merchant_id = v_merchant_id
         AND r.status = 'pending'
    ), '[]'::jsonb)
  );
END;
$$;

-- Esnaf: mevcut puan yükleme/harcama işlemi bitince talebi kapatır
CREATE OR REPLACE FUNCTION public.esnaf_puan_talebi_tamamla(
  p_request_id uuid,
  p_purchase_amount numeric,
  p_points numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.point_requests r
     SET status = 'completed',
         purchase_amount = p_purchase_amount,
         points_earned = p_points,
         completed_at = now()
    FROM public.merchants m
   WHERE r.id = p_request_id
     AND r.merchant_id = m.id
     AND m.user_id = auth.uid()
     AND r.status = 'pending';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Talep bulunamadı veya süresi doldu.');
  END IF;
  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.musteri_puan_talebi_olustur(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.musteri_puan_talebi_durumu(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.esnaf_bekleyen_puan_talepleri() TO authenticated;
GRANT EXECUTE ON FUNCTION public.esnaf_puan_talebi_tamamla(uuid, numeric, numeric) TO authenticated;
