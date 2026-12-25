-- Onkatı | SQL Editor için ziyaret RPC alternatifi
-- Önkoşul: mevcut Onkatı şeması, kasa ayarları, kasiyer, telefon normalizasyonu ve point_requests kurulu olmalı.
-- Bu dosya ziyaret altyapısını da içerir. Eski visit_mode.sql dosyasını bunun ardından çalıştırmayın.
-- Önce okuyun: Mevcut islem_puan_yukle ve islem_puan_harca işletme oturumu gerektirir.
-- Bu alternatif onları değiştirmez veya çağırmaz. Sadece ziyaret modunda aynı bakiye ve işlem tablolarına yazar.
-- Doğrudan eski RPC'leri çağırmak zorunluysa bu alternatifi uygulamayın.
-- amount > 0 kısıtı nedeniyle amount ziyaret adedidir, TL değildir. Tüm ciro sorguları visit_scan IS NULL kullanmalıdır.
-- visit-scan servisini ayrıca dağıtın. Sabit ONK bağlantısı fiziksel mevcudiyet veya kasiyer onayı kanıtı değildir.
-- Hiçbir işletmeyi otomatik olarak ziyaret moduna geçirmez. Örnek etkinleştirme en altta yorumdadır.
-- Ziyaretler ayrı sayaçta tutulur. Önceki sürümden yalnızca biletle eşleşen hareketler ayrılır.
-- SQL Editor'de bir kez tamamını çalıştırın. Eski sürümü üzerine çalıştırmayın.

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



-- Önceki ortak sayaç sürümünden tek seferlik geçiş.
LOCK TABLE public.visit_tickets, public.store_customer_balances, public.transactions IN SHARE ROW EXCLUSIVE MODE;
ALTER TABLE public.store_customer_balances ADD COLUMN IF NOT EXISTS visit_balance numeric,
 ADD COLUMN IF NOT EXISTS visit_last_at timestamptz;
DO $split$
DECLARE item record;
BEGIN
 FOR item IN
   SELECT b.customer_id,b.merchant_id,b.balance,b.total_earned,b.total_spent,
     coalesce(sum(x.points) FILTER (WHERE x.type='earn'),0) AS earned,
     coalesce(sum(x.points) FILTER (WHERE x.type='spend'),0) AS spent,max(x.created_at) AS latest
   FROM public.store_customer_balances b
   JOIN public.visit_tickets t ON t.customer_id=b.customer_id AND t.merchant_id=b.merchant_id
   JOIN public.transactions x ON x.id=t.transaction_id AND x.visit_scan=t.scan_token
    AND x.customer_id=b.customer_id AND x.merchant_id=b.merchant_id AND x.status='completed'
   WHERE b.visit_balance IS NULL
   GROUP BY b.customer_id,b.merchant_id,b.balance,b.total_earned,b.total_spent
 LOOP
   IF item.balance<item.earned-item.spent OR item.total_earned<item.earned OR item.total_spent<item.spent THEN
     RAISE EXCEPTION 'Bilet ve bakiye tutarsız. Değişiklikler geri alındı: %',item.merchant_id;
   END IF;
   UPDATE public.store_customer_balances SET
     balance=balance-item.earned+item.spent, total_earned=total_earned-item.earned,
     total_spent=total_spent-item.spent, visit_balance=greatest(0,item.earned-item.spent),visit_last_at=item.latest
   WHERE customer_id=item.customer_id AND merchant_id=item.merchant_id;
 END LOOP;
 UPDATE public.store_customer_balances SET visit_balance=0 WHERE visit_balance IS NULL;
END $split$;
ALTER TABLE public.store_customer_balances ALTER COLUMN visit_balance SET DEFAULT 0;

-- Sadece tarama sayfasında çalışan istemcinin bilet isteği. Supabase REST, yazma için POST gerektirir.
-- İşletme kimliği ya da miktar istemciden alınmaz. HEAD/GET ve önizleme istekleri bilet alamaz.
CREATE OR REPLACE FUNCTION public.visit_browser_ticket(p_code text,p_device uuid,p_reward boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $ticket$
DECLARE
  h jsonb:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
  ua text:=coalesce(h->>'user-agent','');
BEGIN
  IF current_setting('request.method',true) IS DISTINCT FROM 'POST'
     OR ua !~* 'mozilla' OR ua ~* 'bot|crawl|spider|whatsapp|telegram|preview|facebookexternalhit|facebot|slack|discord|linkedin|headless|skype|pinterest|unfurl'
     OR concat_ws(' ',h->>'purpose',h->>'sec-purpose',h->>'x-purpose',h->>'x-moz',h->>'x-request-purpose') ~* 'preview|prefetch|prerender'
     OR p_device IS NULL OR p_reward IS NULL OR p_code !~* '^ONK-[0-9]{1,10}$' THEN RETURN NULL; END IF;
  PERFORM set_config('response.headers','[{"Cache-Control":"no-store, no-cache, must-revalidate"}]',true);
  RETURN public.visit_issue(p_code,p_device,p_reward);
END $ticket$;
REVOKE ALL ON FUNCTION public.visit_browser_ticket(text,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.visit_browser_ticket(text,uuid,boolean) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.visit_process(
  p_token uuid, p_device uuid, p_reward boolean, p_read boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
AS $rpc$
DECLARE
  v_uid uuid := auth.uid();
  t public.visit_tickets%ROWTYPE;
  m public.merchants%ROWTYPE;
  c public.customers%ROWTYPE;
  s public.merchant_settings%ROWTYPE;
  v_phone text;
  v_balance numeric;
  v_before numeric;
  v_delta numeric;
  v_card jsonb;
  v_tx uuid;
  v_now timestamptz;
  v_last timestamptz;
  v_wait integer;
  v_hour integer;
BEGIN
  IF p_read IS NULL OR p_reward IS NULL THEN
    RETURN jsonb_build_object('error','Geçersiz işlem.');
  END IF;
  SELECT * INTO t FROM public.visit_tickets
   WHERE scan_token=p_token AND device_id=p_device AND reward=p_reward FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error','Bağlantıyı yeniden okutun.');
  END IF;

  -- Oturumsuz çağrı yalnızca bir kez süre uzatabilir. Bakiye ve müşteri bilgisi dönmez.
  SELECT * INTO c FROM public.customers WHERE user_id=v_uid LIMIT 1 FOR SHARE;
  IF NOT FOUND THEN
    v_now := clock_timestamp();
    IF t.used_at IS NULL AND t.expires_at<=v_now THEN
      RETURN jsonb_build_object('error','Süre doldu. Yeniden okutun.');
    END IF;
    IF t.used_at IS NULL AND NOT t.extended AND NOT p_read THEN
      UPDATE public.visit_tickets SET extended=true, expires_at=v_now+interval '3 minutes'
       WHERE scan_token=t.scan_token;
    END IF;
    RETURN jsonb_build_object('login',true);
  END IF;
  IF t.customer_id IS NOT NULL AND t.customer_id<>c.id THEN
    RETURN jsonb_build_object('error','Bu bağlantı başka bir hesaba ait.');
  END IF;

  -- Aynı işletmenin farklı biletlerini sıraya alır; farklı hesaplarda aynı cihaz da korunur.
  SELECT * INTO m FROM public.merchants WHERE id=t.merchant_id FOR UPDATE;
  IF NOT FOUND OR m.loyalty_mode IS DISTINCT FROM 'ziyaret' OR m.is_active IS NOT TRUE
     OR c.is_active IS NOT TRUE OR coalesce((to_jsonb(c)->>'is_suspended')::boolean,false)
     OR lower(trim(coalesce(to_jsonb(m)->>'subscription_status',''))) IN
       ('suspended','cancelled','canceled','passive','inactive','blocked') THEN
    RETURN jsonb_build_object('error','Ziyaret işlemi kullanılamıyor.');
  END IF;
  v_phone := public.onkati_normalize_phone(c.phone);
  IF nullif(v_phone,'') IS NULL OR m.user_id=v_uid
     OR public.onkati_normalize_phone(m.phone)=v_phone
     OR EXISTS(SELECT 1 FROM public.cashiers k WHERE k.merchant_id=m.id
       AND (k.customer_id=c.id OR public.onkati_normalize_phone(k.phone)=v_phone)) THEN
    RETURN jsonb_build_object('error','İşletme ve kasiyer kendi hesabıyla işlem yapamaz.');
  END IF;
  SELECT b.visit_balance INTO v_balance FROM public.store_customer_balances b
   WHERE b.customer_id=c.id AND b.merchant_id=m.id FOR UPDATE;
  v_before := coalesce(v_balance,0);
  v_card := jsonb_build_object('name',m.store_name,'balance',v_before,
    'target',m.visit_target,'reward',m.visit_reward);
  IF p_read OR t.used_at IS NOT NULL THEN RETURN v_card; END IF;

  SELECT * INTO s FROM public.merchant_settings WHERE merchant_id=m.id LIMIT 1 FOR SHARE;
  v_now := clock_timestamp();
  IF t.expires_at<=v_now THEN
    RETURN v_card || jsonb_build_object('notice','Süre doldu. Yeniden okutun.');
  END IF;
  IF s.store_open IS FALSE THEN
    RETURN v_card || jsonb_build_object('error','İşletmenin kasası kapalı.');
  END IF;
  IF s.auto_schedule_enabled AND s.opening_hour IS NOT NULL AND s.closing_hour IS NOT NULL THEN
    v_hour := extract(hour FROM v_now AT TIME ZONE 'Europe/Istanbul');
    IF v_hour<split_part(s.opening_hour::text,':',1)::integer
       OR v_hour>=split_part(s.closing_hour::text,':',1)::integer THEN
      RETURN v_card || jsonb_build_object('error','İşletme mesai saatleri dışında.');
    END IF;
  END IF;
  IF coalesce(m.visit_target,0)<1 OR coalesce(m.visit_increment,0)<1
     OR nullif(trim(m.visit_reward),'') IS NULL OR m.visit_lock IS NULL
     OR m.visit_lock NOT IN (0,15,60,120,720,1440) THEN
    RETURN v_card || jsonb_build_object('error','Ziyaret ayarları geçersiz.');
  END IF;

  -- Ret sonucu da tek kullanımlıktır. SQL hatasında tüm değişiklikler geri alınır.
  UPDATE public.visit_tickets SET used_at=v_now, customer_id=c.id, customer_phone=v_phone
   WHERE scan_token=t.scan_token AND used_at IS NULL AND expires_at>clock_timestamp();
  IF NOT FOUND THEN RETURN v_card || jsonb_build_object('notice','Süre doldu. Yeniden okutun.'); END IF;
  IF NOT t.reward AND m.visit_lock>0 THEN
    SELECT max(v.used_at) INTO v_last FROM public.visit_tickets v
     WHERE v.merchant_id=m.id AND NOT v.reward AND v.transaction_id IS NOT NULL
       AND v.used_at>v_now-make_interval(mins=>m.visit_lock)
       AND (v.customer_id=c.id OR v.customer_phone=v_phone OR v.device_id=t.device_id);
    IF v_last IS NOT NULL THEN
      v_wait := ceil(extract(epoch FROM (v_last+make_interval(mins=>m.visit_lock)-v_now))/60);
      RETURN v_card || jsonb_build_object('wait',greatest(1,v_wait));
    END IF;
  END IF;

  IF t.reward THEN
    IF v_before<m.visit_target THEN RETURN v_card || jsonb_build_object('short',true); END IF;
    v_delta := -m.visit_target;
    UPDATE public.store_customer_balances AS b
       SET visit_balance=b.visit_balance-m.visit_target,visit_last_at=v_now,updated_at=v_now
     WHERE b.customer_id=c.id AND b.merchant_id=m.id AND b.visit_balance>=m.visit_target
     RETURNING b.visit_balance INTO STRICT v_balance;
    INSERT INTO public.transactions(idempotency_key,customer_id,merchant_id,type,amount,points,
      status,created_at,device_id,visit_scan)
    VALUES(gen_random_uuid()::text,c.id,m.id,'spend',m.visit_target,m.visit_target,
      'completed',v_now,t.device_id,t.scan_token) RETURNING id INTO STRICT v_tx;
  ELSE
    v_delta := m.visit_increment;
    INSERT INTO public.store_customer_balances AS b
      (customer_id,merchant_id,balance,total_earned,total_spent,visit_balance,visit_last_at,updated_at)
    VALUES(c.id,m.id,0,0,0,m.visit_increment,v_now,v_now)
    ON CONFLICT(customer_id,merchant_id) DO UPDATE SET
      visit_balance=coalesce(b.visit_balance,0)+excluded.visit_balance,
      visit_last_at=v_now,updated_at=v_now
    RETURNING b.visit_balance INTO STRICT v_balance;
    INSERT INTO public.transactions(idempotency_key,customer_id,merchant_id,type,amount,points,
      status,created_at,device_id,visit_scan)
    VALUES(gen_random_uuid()::text,c.id,m.id,'earn',m.visit_increment,m.visit_increment,
      'completed',v_now,t.device_id,t.scan_token) RETURNING id INTO STRICT v_tx;
  END IF;
  IF v_balance IS DISTINCT FROM v_before+v_delta OR v_tx IS NULL THEN
    RAISE EXCEPTION 'Ziyaret kaydı doğrulanamadı';
  END IF;
  UPDATE public.visit_tickets SET transaction_id=v_tx WHERE scan_token=t.scan_token;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bilet kaydı doğrulanamadı'; END IF;
  RETURN v_card || jsonb_build_object('balance',v_balance,'delta',v_delta);
END;
$rpc$;
REVOKE ALL ON FUNCTION public.visit_process(uuid,uuid,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.visit_process(uuid,uuid,boolean,boolean) TO anon,authenticated;
CREATE OR REPLACE FUNCTION public.visit_counter_ready() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT true $$;
GRANT EXECUTE ON FUNCTION public.visit_counter_ready() TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;

-- İsteğe bağlı: hizmet dağıtımı ve rapor uyumluluğu sonrasında yalnızca doğru işletme için
-- aşağıdaki örnekte 961816 yerine kendi sayısal mağaza kodunuzu yazıp ayrı çalıştırın.
-- UPDATE public.merchants SET loyalty_mode='ziyaret' WHERE store_id=961816 AND is_active IS TRUE;
-- Tutar moduna dönüş (bakiyeleri geri almaz):
-- UPDATE public.merchants SET loyalty_mode='tutar_bazli' WHERE store_id=961816;
-- İşletme çalışma modu Profilim > Ayarlar bölümünden de kaydedilebilir.
