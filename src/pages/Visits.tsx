import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Gift, Loader2 } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { CustomerPhoneAuthForm } from '../components/CustomerPhoneAuthForm';
import { supabase } from '../lib/supabase';
import { CheckinPage } from './CheckinPage';

function deviceId(){
 const valid=(s?:string|null)=>s && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(s)?s:null;
 let stored:string|null=null;
 try{stored=valid(localStorage.getItem('device_id'))}catch{/* Çerez yedeği */}
 const id=stored || valid(document.cookie.match(/(?:^|;\s*)device_id=([^;]+)/)?.[1]) || crypto.randomUUID();
 try{localStorage.setItem('device_id',id)}catch{/* Çerez yedeği */}
 document.cookie=`device_id=${id}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
 return id;
}
const busy=<div className="min-h-[60vh] grid place-items-center text-emerald-700"><Loader2 className="animate-spin" aria-label="İşlem kontrol ediliyor"/></div>;
export function ScanEntry({reward=false}:{reward?:boolean}){
 const {code:slug}=useParams(); const location=useLocation(); const navigate=useNavigate();
 const code=reward?new URLSearchParams(location.search).get('isletme'):slug;
 const [legacy,setLegacy]=useState(''); const [error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  async function start(){
   if(!code) throw Error('Geçersiz bağlantı.');
   if(!reward){
    const {data,error}=await supabase.rpc('visit_mode',{p_code:code});
    if(!active)return;
    if(error && !['PGRST202','42883'].includes(error.code))throw Error('İşletme bilgisi alınamadı.');
    if(data!=='ziyaret'){setLegacy(code);return}
   }
   const device=deviceId();
   const {data:ready,error:versionError}=await supabase.rpc('visit_counter_ready');
   if(!active)return;
   if(versionError || !ready)throw Error(versionError?.code==='PGRST202'?'İşletmenin ziyaret güncellemesi henüz kurulmadı.':'Ziyaret servisine ulaşılamadı. Lütfen tekrar deneyin.');
   const key=import.meta.env.VITE_SUPABASE_ANON_KEY;
   const query=new URLSearchParams({code,action:reward?'reward':'visit'});
   let scan_token:string|null=null;
   const controller=new AbortController();
   const timeout=window.setTimeout(()=>controller.abort(),5000);
   try {
    const response=await fetch(`${import.meta.env.VITE_SUPABASE_URL.replace(/\/$/,'')}/functions/v1/visit-scan?${query}`,{signal:controller.signal,cache:'no-store',referrerPolicy:'no-referrer',headers:{apikey:key,Authorization:`Bearer ${key}`,'x-device-id':device}});
    if(response.status===204 || response.status===403 || response.status===429){setError('Tarama şu anda kullanılamıyor. Lütfen daha sonra yeniden okutun.');return}
    if(response.status===200)scan_token=(await response.json()).scan_token;
   }catch { /* Ağ geçidine erişilemezse sunucu biletini REST üzerinden iste. */ }
   finally {window.clearTimeout(timeout)}
   if(!active)return;
   if(!scan_token){
    const {data,error}=await supabase.rpc('visit_browser_ticket',{p_code:code,p_device:device,p_reward:reward});
    if(error)throw Error('Ziyaret servisine ulaşılamadı. Lütfen tekrar deneyin.');
    if(!data)throw Error('Bu işletmenin ziyaret bağlantısı geçerli değil veya Ziyaret Modu kapalı.');
    scan_token=data;
   }
   if(!active)return;
   const path=reward?'/odul-sonuc':'/ziyaret-sonuc';
   try {sessionStorage.setItem(path,scan_token!)} catch { /* Geçerli sekmede yönlendirme durumu yeterli. */ }
   navigate(path,{replace:true,state:{scan_token}});
  }
  const run=()=>void start().catch(e=>{if(active)setError(e.message||'Tarama yapılamadı.')});
  if('prerendering' in document && document.prerendering)document.addEventListener('prerenderingchange',run,{once:true});else run();
  return ()=>{active=false;document.removeEventListener('prerenderingchange',run)};
 },[code,reward,navigate]);
 if(!reward && legacy && legacy===code)return <CheckinPage/>;
 return error?<p role="alert" className="p-10 text-center">{error}</p>:busy;
}
interface Card {name:string;balance:number;reward:string;target:number;wait?:number;notice?:string;short?:boolean;delta?:number;login?:boolean;error?:string}
export function VisitProgress({balance,target,reward}:Pick<Card,'balance'|'target'|'reward'>){
 const remaining=Math.max(0,Math.ceil(target-balance));
 const start=Math.max(1,Math.min(Math.floor(balance)-4,target-9));
 return <section className="rounded-3xl bg-gradient-to-br from-emerald-700 to-teal-900 p-5 text-white mt-4 text-left shadow-lg">
  <p className="text-sm text-emerald-100">Ziyaret kartınız</p><p className="text-3xl font-black my-2">{balance} <span className="text-lg font-medium">/ {target} Ziyaret</span></p>
  <div className="grid grid-cols-5 gap-2 py-3">{Array.from({length:Math.min(10,target)},(_,i)=>start+i).map(n=><div key={n} aria-label={`${n}. ziyaret`} className={`aspect-square grid place-items-center rounded-full border font-bold ${n<=balance?'bg-white text-emerald-800 motion-safe:animate-in motion-safe:zoom-in duration-500':'border-emerald-300/50'} ${n===target?'!bg-amber-300 !text-emerald-950':''}`}>{n===target?<Gift size={21}/>:n}</div>)}{start+9<target&&<Gift className="text-amber-300"/>}</div>
  <p className="font-bold break-words">{reward}</p><p className="text-sm mt-1">{remaining?`Ödülünüze ${remaining} ziyaret kaldı.`:'Tebrikler! Ödülünüzü kullanmaya hak kazandınız.'}</p>
  <p className="text-xs text-emerald-100 mt-4">Yalnızca bu işletmede geçerlidir.</p>
 </section>
}
export function VisitResult({reward=false}:{reward?:boolean}){
 const {user,loading}=useAuth(); const {pathname,state}=useLocation();
 const [card,setCard]=useState<Card|null>(null); const [refresh,setRefresh]=useState(0);
 useEffect(()=>{
  if(loading)return;
  let active=true; let version=0;
  async function load(read=false){
   const current=++version;
   try{
    const token=state?.scan_token||sessionStorage.getItem(pathname);
    if(!token)throw Error();
    const {data,error}=await supabase.rpc('visit_process',{p_token:token,p_device:deviceId(),p_reward:reward,p_read:read});
    if(error||!data)throw Error();
    if(active&&version===current)setCard(data);
   }catch{if(active&&version===current)setCard({error:'Kart alınamadı. Bağlantınızı kontrol edip yeniden okutun.'} as Card)}
  }
  void load();
  const resume=()=>{if(document.visibilityState==='visible')void load(true)};
  const restore=(e:PageTransitionEvent)=>{if(e.persisted)resume()};
  window.addEventListener('pageshow',restore);document.addEventListener('visibilitychange',resume);
  return ()=>{active=false;window.removeEventListener('pageshow',restore);document.removeEventListener('visibilitychange',resume)};
 },[user?.id,loading,reward,pathname,state,refresh]);
 if(!card||loading)return busy;
 if(card.delta && card.delta<0)return <main className="min-h-screen bg-emerald-700 text-white flex flex-col items-center justify-center text-center p-8 gap-6"><Gift size={86}/><h1 className="text-3xl font-bold">Tebrikler! Ziyaret Ödülünüz ({card.reward}) Kullanıldı!</h1><p>{card.name} · Kalan: {card.balance} Ziyaret</p></main>;
 return <main className="min-h-screen bg-emerald-50 px-4 py-12"><div className="max-w-md mx-auto bg-white rounded-3xl shadow-sm p-6 text-center">
 {card.login?<><h1 className="font-bold text-2xl mb-5">Telefonla giriş veya kayıt</h1><CustomerPhoneAuthForm onScanLogin={()=>setRefresh(v=>v+1)}/></>:<>
 <h1 className="font-black text-xl text-emerald-950">{card.name}</h1>
 {card.error&&<p role="alert" className="text-red-700 mt-3">{card.error}</p>}
 {card.notice&&<p className="mt-3">{card.notice}</p>}
 {card.wait&&<p className="text-amber-800 mt-3">Bu cihazdan veya hesaptan yakın zamanda ziyaret kaydedildi. Tekrar kazanmak için {Math.floor(card.wait/60)} saat {card.wait%60} dakika beklemelisiniz.</p>}
 {card.short&&<p className="text-red-700 mt-3">Henüz Hedefe Ulaşmadınız! {card.reward} için {Math.ceil(card.target-card.balance)} ziyaret daha yapmalısınız.</p>}
 {card.delta && card.delta>0&&<p className="text-emerald-700 font-bold mt-3">+{card.delta} Ziyaret kazandınız!</p>}
 {card.target&&<VisitProgress {...card}/>}</>}
 </div></main>
}
