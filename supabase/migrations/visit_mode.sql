BEGIN;
ALTER TABLE public.merchants
 ADD COLUMN IF NOT EXISTS loyalty_mode text NOT NULL DEFAULT 'tutar_bazli' CHECK (loyalty_mode IN ('tutar_bazli','ziyaret')),
 ADD COLUMN IF NOT EXISTS visit_increment integer NOT NULL DEFAULT 1 CHECK (visit_increment>0),
 ADD COLUMN IF NOT EXISTS visit_target integer NOT NULL DEFAULT 5 CHECK (visit_target>0),
 ADD COLUMN IF NOT EXISTS visit_reward text NOT NULL DEFAULT '1 Adet Kahve Hediye',
 ADD COLUMN IF NOT EXISTS visit_lock integer NOT NULL DEFAULT 0 CHECK (visit_lock IN (0,15,60,120,720,1440));
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS device_id uuid, ADD COLUMN IF NOT EXISTS visit_scan uuid;
CREATE TABLE IF NOT EXISTS public.visit_tickets (
 scan_token uuid PRIMARY KEY DEFAULT gen_random_uuid(), merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
 device_id uuid NOT NULL, reward boolean NOT NULL, issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '30 seconds', extended boolean NOT NULL DEFAULT false,
 used_at timestamptz, customer_id uuid, customer_phone text, transaction_id uuid UNIQUE
);
ALTER TABLE public.visit_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.visit_tickets FROM public, anon, authenticated;
CREATE INDEX IF NOT EXISTS visit_last ON public.visit_tickets(merchant_id,used_at DESC) WHERE NOT reward AND transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS visit_tx_once ON public.transactions(visit_scan) WHERE visit_scan IS NOT NULL;

CREATE OR REPLACE FUNCTION public.visit_mode(p_code text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT loyalty_mode FROM public.merchants WHERE store_id=substring(upper(p_code) from '^ONK-([0-9]{1,10})$')::bigint LIMIT 1
$$;
CREATE OR REPLACE FUNCTION public.visit_issue(p_code text,p_device uuid,p_reward boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE ticket uuid;
BEGIN
 INSERT INTO public.visit_tickets(merchant_id,device_id,reward)
 SELECT id,p_device,p_reward FROM public.merchants WHERE is_active AND loyalty_mode='ziyaret' AND store_id=substring(upper(p_code) from '^ONK-([0-9]{1,10})$')::bigint LIMIT 1 RETURNING scan_token INTO ticket;
 RETURN ticket;
END $$;
REVOKE ALL ON FUNCTION public.visit_issue(text,uuid,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.visit_issue(text,uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.visit_request_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.merchants WHERE id=new.merchant_id AND loyalty_mode='ziyaret') THEN RAISE EXCEPTION 'Bu işletmede Ziyaret Modu etkin.'; END IF;
 RETURN new;
END $$;
DROP TRIGGER IF EXISTS visit_request_guard ON public.point_requests;
CREATE TRIGGER visit_request_guard BEFORE INSERT ON public.point_requests FOR EACH ROW EXECUTE FUNCTION public.visit_request_guard();

CREATE OR REPLACE FUNCTION public.visit_process(p_token uuid,p_device uuid,p_reward boolean,p_read boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
 t public.visit_tickets%rowtype; m public.merchants%rowtype; c public.customers%rowtype;
 phone_key text; last_time timestamptz; wait_minutes int; current_balance numeric:=0; card jsonb; result jsonb; delta numeric; tx uuid;
BEGIN
 SELECT * INTO t FROM public.visit_tickets WHERE scan_token=p_token AND device_id=p_device AND reward=p_reward FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','Bağlantıyı yeniden okutun.'); END IF;
 SELECT * INTO c FROM public.customers WHERE user_id=auth.uid() LIMIT 1;
 IF NOT FOUND THEN
  IF t.used_at IS NULL AND NOT t.extended AND t.expires_at>clock_timestamp() AND NOT p_read THEN
   UPDATE public.visit_tickets SET extended=true,expires_at=clock_timestamp()+interval '3 minutes' WHERE scan_token=p_token;
  ELSIF t.used_at IS NULL AND t.expires_at<=clock_timestamp() THEN RETURN jsonb_build_object('error','Süre doldu. Lütfen yeniden okutun.'); END IF;
  RETURN jsonb_build_object('login',true);
 END IF;
 SELECT * INTO m FROM public.merchants WHERE id=t.merchant_id FOR UPDATE;
 IF m.loyalty_mode<>'ziyaret' OR NOT m.is_active OR NOT c.is_active THEN RETURN jsonb_build_object('error','Ziyaret işlemi kullanılamıyor.'); END IF;
 phone_key:=public.onkati_normalize_phone(c.phone);
 IF nullif(phone_key,'') IS NULL OR m.user_id=auth.uid() OR public.onkati_normalize_phone(m.phone)=phone_key OR EXISTS(SELECT 1 FROM public.cashiers k WHERE k.merchant_id=m.id AND (k.customer_id=c.id OR public.onkati_normalize_phone(k.phone)=phone_key)) THEN RETURN jsonb_build_object('error','İşletme ve kasiyer kendi hesabıyla işlem yapamaz.'); END IF;
 SELECT balance INTO current_balance FROM public.store_customer_balances WHERE customer_id=c.id AND merchant_id=m.id FOR UPDATE;
 current_balance:=coalesce(current_balance,0);
 card:=jsonb_build_object('name',m.store_name,'balance',current_balance,'target',m.visit_target,'reward',m.visit_reward);
 IF p_read OR t.used_at IS NOT NULL THEN RETURN card; END IF;
 IF t.expires_at<=clock_timestamp() THEN RETURN card||jsonb_build_object('notice','Süre doldu. Lütfen yeniden okutun.'); END IF;
 UPDATE public.visit_tickets SET used_at=clock_timestamp(),customer_id=c.id,customer_phone=phone_key WHERE scan_token=p_token;
 IF NOT t.reward AND m.visit_lock>0 THEN
  SELECT max(v.used_at) INTO last_time FROM public.visit_tickets v WHERE v.merchant_id=m.id AND NOT v.reward AND v.transaction_id IS NOT NULL AND (v.customer_id=c.id OR v.customer_phone=phone_key OR v.device_id=p_device);
  wait_minutes:=ceil(extract(epoch FROM (last_time+make_interval(mins=>m.visit_lock)-clock_timestamp()))/60);
  IF wait_minutes>0 THEN RETURN card||jsonb_build_object('wait',wait_minutes); END IF;
 END IF;
 IF t.reward AND current_balance<m.visit_target THEN RETURN card||jsonb_build_object('short',true); END IF;
 delta:=CASE WHEN t.reward THEN -m.visit_target ELSE m.visit_increment END;
 -- Yalnızca biletin işletmesine ve sabit işleme izin veren bir yetkilendirme sözleşmesi gereklidir.
 IF m.user_id IS DISTINCT FROM auth.uid() THEN RETURN card||jsonb_build_object('error','Otomatik ziyaret işlemi için işletme yetkilendirmesi henüz kurulu değil.'); END IF;
 IF t.reward THEN result:=public.islem_puan_harca(c.id,m.visit_target::numeric,NULL::uuid,NULL::text);
 ELSE result:=public.islem_puan_yukle(c.id,m.visit_increment*100::numeric/m.cash_points_rate,'cash',NULL::uuid,NULL::text); END IF;
 IF NOT coalesce((result->>'success')::boolean,false) THEN RETURN card||jsonb_build_object('error',coalesce(result->>'error','İşlem yapılamadı.')); END IF;
 tx:=(result->>'transaction_id')::uuid;
 UPDATE public.transactions SET device_id=p_device,visit_scan=p_token WHERE id=tx AND merchant_id=m.id AND customer_id=c.id AND points=abs(delta) AND type=CASE WHEN t.reward THEN 'spend' ELSE 'earn' END AND status='completed' AND visit_scan IS NULL;
 IF NOT FOUND OR (result->>'new_balance')::numeric IS DISTINCT FROM current_balance+delta THEN RAISE EXCEPTION 'Ziyaret bakiyesi doğrulanamadı'; END IF;
 UPDATE public.visit_tickets SET transaction_id=tx WHERE scan_token=p_token;
 RETURN card||jsonb_build_object('balance',current_balance+delta,'delta',delta);
END $$;
REVOKE ALL ON FUNCTION public.visit_process(uuid,uuid,boolean,boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.visit_process(uuid,uuid,boolean,boolean) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
