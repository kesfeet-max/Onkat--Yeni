import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const headers = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, x-device-id',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Referrer-Policy': 'no-referrer',
};
Deno.serve(async req => {
  const empty = (status:number) => new Response(null,{status,headers});
  if (req.method === 'OPTIONS' || req.method === 'HEAD') return empty(204);
  if (req.method !== 'GET') return empty(405);
  const h=req.headers;
  const ua=h.get('user-agent') || '';
  const purpose=['purpose','sec-purpose','x-purpose','x-moz','x-request-purpose'].map(k=>h.get(k)).join(' ');
  if (!/mozilla/i.test(ua) || /bot|crawl|spider|whatsapp|telegram|preview|facebookexternalhit|facebot|slack|discord|linkedin|headless|skype|pinterest|unfurl/i.test(ua) || /preview|prefetch|prerender/i.test(purpose)) return empty(204);
  const q=new URL(req.url).searchParams;
  const code=q.get('code'), device=h.get('x-device-id');
  if(!code || !/^ONK-\d{1,10}$/i.test(code) || !device || !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(device)) return empty(400);
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const reward=q.get('action')==='reward';
  const {data,error}=await db.rpc('visit_issue',{p_code:code,p_device:device,p_reward:reward});
  if(error || !data) return empty(error?503:404);
  return Response.json({scan_token:data,path:reward?'/odul-sonuc':'/ziyaret-sonuc'},{headers});
});
