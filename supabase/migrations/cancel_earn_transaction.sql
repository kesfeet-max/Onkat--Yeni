-- ============================================================================
-- Puan yükleme iptali (5 dakika kuralı) + müşteri geçmişinde iptallerin görünmesi
-- Kayıt silinmez: status = 'cancelled', cancelled_at = now(). SQL Editor'da çalıştırın.
-- ============================================================================

ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS cancel_reason text;

CREATE OR REPLACE FUNCTION public.esnaf_puan_yukleme_iptal(p_transaction_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_merchant_id uuid;
  v_tx          RECORD;
  v_new_balance numeric := 0;
BEGIN
  SELECT id INTO v_merchant_id FROM public.merchants WHERE user_id = auth.uid() LIMIT 1;
  IF v_merchant_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Esnaf hesabı bulunamadı.');
  END IF;

  SELECT id, customer_id, merchant_id, type::text AS type, points, status::text AS status, created_at
    INTO v_tx
    FROM public.transactions
   WHERE id = p_transaction_id AND merchant_id = v_merchant_id
   FOR UPDATE;

  IF v_tx.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'İşlem bulunamadı.');
  END IF;
  IF v_tx.status = 'cancelled' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Bu işlem zaten iptal edilmiş.');
  END IF;
  IF v_tx.type <> 'earn' OR v_tx.status <> 'completed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Yalnızca tamamlanmış puan yükleme işlemleri iptal edilebilir.');
  END IF;
  IF v_tx.created_at < now() - interval '5 minutes' THEN
    RETURN jsonb_build_object('success', false, 'error', 'İptal süresi (5 dakika) doldu.');
  END IF;

  UPDATE public.transactions
     SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'Esnaf tarafından iptal edildi'
   WHERE id = v_tx.id;

  UPDATE public.store_customer_balances
     SET balance = GREATEST(balance - COALESCE(v_tx.points, 0), 0),
         total_earned = GREATEST(COALESCE(total_earned, 0) - COALESCE(v_tx.points, 0), 0),
         updated_at = now()
   WHERE customer_id = v_tx.customer_id AND merchant_id = v_merchant_id
  RETURNING balance INTO v_new_balance;

  RETURN jsonb_build_object('success', true, 'new_balance', COALESCE(v_new_balance, 0), 'points', v_tx.points);
END;
$$;

GRANT EXECUTE ON FUNCTION public.esnaf_puan_yukleme_iptal(uuid) TO authenticated;

-- Müşteri geçmişi: iptal edilen işlemler de listelenir
DROP FUNCTION IF EXISTS public.musteri_islem_gecmisi(integer);

CREATE OR REPLACE FUNCTION public.musteri_islem_gecmisi(p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id uuid;
  v_list        jsonb;
BEGIN
  SELECT id INTO v_customer_id FROM public.customers WHERE user_id = auth.uid() LIMIT 1;
  IF v_customer_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Müşteri hesabı bulunamadı');
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb)
    INTO v_list
    FROM (
      SELECT t.id, t.merchant_id, t.type::text AS type, t.amount, t.points,
             t.status::text AS status, t.created_at, t.cancelled_at, m.store_name,
             to_jsonb(t) ->> 'cashier_name' AS cashier_name
        FROM public.transactions t
        LEFT JOIN public.merchants m ON m.id = t.merchant_id
       WHERE t.customer_id = v_customer_id
         AND t.status IN ('completed', 'cancelled')
       ORDER BY t.created_at DESC
       LIMIT GREATEST(LEAST(COALESCE(p_limit, 100), 500), 1)
    ) x;

  RETURN jsonb_build_object('success', true, 'transactions', v_list);
END;
$$;

GRANT EXECUTE ON FUNCTION public.musteri_islem_gecmisi(integer) TO authenticated;

-- Supabase API şema önbelleğini yenile (fonksiyon hemen bulunabilsin)
NOTIFY pgrst, 'reload schema';
