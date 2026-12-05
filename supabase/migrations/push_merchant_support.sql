-- ============================================================================
-- Web Push: esnaf aboneliği desteği (yeni puan talebi bildirimleri için)
-- Önkoşul: push_subscriptions.sql ve point_requests.sql. SQL Editor'da bir kez çalıştırın.
-- ============================================================================

ALTER TABLE public.push_subscriptions ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS merchant_id uuid REFERENCES public.merchants(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_push_subs_merchant_id ON public.push_subscriptions(merchant_id);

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

GRANT EXECUTE ON FUNCTION public.push_abonelik_kaydet(text, text) TO authenticated;
