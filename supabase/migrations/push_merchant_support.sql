-- ============================================================================
-- Web Push aboneliği (müşteri + esnaf) — TEK VE BAĞIMSIZ BETİK
-- push_subscriptions tablosu yoksa oluşturur, varsa eksiklerini tamamlar.
-- Birden çok kez güvenle çalıştırılabilir. Supabase SQL Editor'da çalıştırın.
-- ============================================================================

BEGIN;

-- 1) Tablo
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  merchant_id uuid REFERENCES public.merchants(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  subscription_json jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2) Tablo önceden eksik kurulduysa tamamla
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS merchant_id uuid REFERENCES public.merchants(id) ON DELETE CASCADE;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.push_subscriptions ALTER COLUMN customer_id DROP NOT NULL;

-- 3) İndeksler
CREATE INDEX IF NOT EXISTS idx_push_subs_customer_id ON public.push_subscriptions(customer_id);
CREATE INDEX IF NOT EXISTS idx_push_subs_merchant_id ON public.push_subscriptions(merchant_id);
CREATE INDEX IF NOT EXISTS idx_push_subs_is_active ON public.push_subscriptions(is_active);

-- 4) RLS: kullanıcı yalnızca kendi aboneliğini görür; kayıt RPC ile yapılır
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customers_view_own_push_subs" ON public.push_subscriptions;
DROP POLICY IF EXISTS "customers_insert_push_subs" ON public.push_subscriptions;
DROP POLICY IF EXISTS "customers_update_push_subs" ON public.push_subscriptions;
DROP POLICY IF EXISTS "service_role_push_subs_all" ON public.push_subscriptions;
DROP POLICY IF EXISTS "push_subs_view_own" ON public.push_subscriptions;

CREATE POLICY "push_subs_view_own" ON public.push_subscriptions
  FOR SELECT TO authenticated USING (
    customer_id IN (SELECT id FROM public.customers WHERE user_id = auth.uid())
    OR merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid())
  );

-- 5) Abonelik kaydetme RPC (müşteri veya esnaf)
DROP FUNCTION IF EXISTS public.push_abonelik_kaydet(text, text);
DROP FUNCTION IF EXISTS public.push_abonelik_kaydet(jsonb, text);

CREATE OR REPLACE FUNCTION public.push_abonelik_kaydet(p_subscription text, p_endpoint text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id uuid;
  v_merchant_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Oturum bulunamadı');
  END IF;

  SELECT id INTO v_customer_id FROM public.customers WHERE user_id = auth.uid() LIMIT 1;
  SELECT id INTO v_merchant_id FROM public.merchants WHERE user_id = auth.uid() LIMIT 1;

  IF v_customer_id IS NULL AND v_merchant_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Hesap bulunamadı');
  END IF;

  INSERT INTO public.push_subscriptions (customer_id, merchant_id, endpoint, subscription_json, is_active)
  VALUES (v_customer_id, v_merchant_id, p_endpoint, p_subscription::jsonb, true)
  ON CONFLICT (endpoint) DO UPDATE
    SET customer_id = EXCLUDED.customer_id,
        merchant_id = EXCLUDED.merchant_id,
        subscription_json = EXCLUDED.subscription_json,
        is_active = true,
        updated_at = now();

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.push_abonelik_kaydet(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.push_abonelik_kaydet(text, text) TO authenticated;

COMMIT;
