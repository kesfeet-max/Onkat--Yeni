import { useEffect, useState, type ReactNode } from 'react';
import { Copy } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { toast } from '../lib/toast';

const defaults={loyalty_mode:'tutar_bazli',visit_increment:1,visit_target:5,visit_reward:'1 Adet Kahve Hediye',visit_lock:0};
const columns='loyalty_mode,visit_increment,visit_target,visit_reward,visit_lock';
const locks=['Sınır Yok (Peş Peşe Ziyaret Kaydedilebilir)','15 Dakika','1 Saat','2 Saat','12 Saat','24 Saat'];
export function useVisitSettings(id?:string){
 const [saved,setSaved]=useState(defaults);
 const [ready,setReady]=useState(false);
 useEffect(()=>{
  let live=true;
  if(id)void supabase.from('merchants').select(columns).eq('id',id).single().then(({data})=>{
   if(live){setSaved(data||defaults);setReady(Boolean(data))}
  });
  return ()=>{live=false};
 },[id]);
 return {id,saved,setSaved,ready,visit:saved.loyalty_mode==='ziyaret'};
}
export function VisitLinks({code}:{code:string}){
 return <div className="space-y-3">{[['Ziyaret bağlantısı',`https://onkati.com/checkin/${code}`],['Ödül bağlantısı',`https://onkati.com/odul-ver?isletme=${code}`]].map(([label,url])=><div key={label}><p className="font-semibold text-sm">{label}</p><div className="mt-1 flex items-center rounded-xl border bg-white p-2 gap-2"><input className="min-w-0 flex-1 text-xs" readOnly onFocus={e=>e.target.select()} aria-label={label} value={url}/><button type="button" className="text-emerald-800 flex gap-1 text-xs items-center p-1" onClick={async()=>{try{await navigator.clipboard.writeText(url);toast.success('Kopyalandı')}catch{toast.error('Bağlantıyı seçip kopyalayın.')}}}><Copy size={16}/> Kopyala</button></div></div>)}</div>
}
export function VisitSettings({model,code,children}:{model:ReturnType<typeof useVisitSettings>;code:string;children:ReactNode}){
 const {id,saved,setSaved,ready}=model;
 const [form,setForm]=useState(saved);
 const [busy,setBusy]=useState(false);
 useEffect(()=>setForm(saved),[saved]);
 const visit=form.loyalty_mode==='ziyaret';
 const input='block w-full mt-1 bg-white border border-gray-200 p-3 rounded-xl font-normal';
 async function save(){
  if(!ready || !id || busy) return;
  if(visit && (!form.visit_reward.trim() || [form.visit_increment,form.visit_target].some(n=>!Number.isSafeInteger(n)||n<1))) {
   toast.error('Pozitif tam sayı ve ödül açıklaması girin.');
   return;
  }
  const settings = visit
   ? {...form, visit_reward:form.visit_reward.trim()}
   : {loyalty_mode:form.loyalty_mode};
  setBusy(true);
  try {
   const {data,error}=await supabase.from('merchants').update(settings).eq('id',id).select(columns).single();
   if(error || !data || data.loyalty_mode!==settings.loyalty_mode){
    toast.error('Seçilen çalışma modu kaydedilemedi. Lütfen tekrar deneyin.');
    return;
   }
   setSaved(data);
   toast.success(visit?'Ziyaret Modu ayarları kaydedildi.':'Tutar bazlı mod kaydedildi.');
  } catch {
   toast.error('Kayıt doğrulanamadı. Bağlantınızı kontrol edin.');
  } finally {
   setBusy(false);
  }
 }
 return <><section className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 space-y-4 text-sm text-gray-800">
 <h2 className="font-bold text-lg">Sistem Çalışma Modu</h2>
 {['Alışveriş Tutarına Göre Puan','Ziyaret Modu (Sıfır Panel / Çift NFC)'].map((label,i)=><label key={label} className="flex gap-2 items-center font-semibold"><input className="accent-emerald-700" type="radio" checked={visit===Boolean(i)} onChange={()=>setForm({...form,loyalty_mode:i?'ziyaret':'tutar_bazli'})}/>{label}</label>)}
 {visit&&<>{(['visit_increment','visit_target'] as const).map((key,i)=><label className="block font-semibold" key={key}>{i?'Ödül Hedef Ziyaret Sayısı':'Geliş Başına Eklenecek Ziyaret Sayısı'}<input className={input} type="number" min="1" step="1" value={form[key]||''} onChange={e=>setForm({...form,[key]:Number(e.target.value)})}/></label>)}
 <label className="block font-semibold">Ödül Açıklaması<input className={input} maxLength={200} value={form.visit_reward} onChange={e=>setForm({...form,visit_reward:e.target.value})}/></label>
 <label className="block font-semibold">Tekrar Ziyaret Kaydetme Süre Kilidi<select className={input} value={form.visit_lock} onChange={e=>setForm({...form,visit_lock:Number(e.target.value)})}>{[0,15,60,120,720,1440].map((v,i)=><option key={v} value={v}>{locks[i]}</option>)}</select></label>
 <VisitLinks code={code}/></>}
 {!ready&&<p className="text-amber-900">Ziyaret ayarları sunucudan alınamadı.</p>}
 <button type="button" disabled={busy||!ready} onClick={save} className="w-full bg-emerald-700 text-white font-semibold p-3 rounded-xl disabled:opacity-60">{busy?'Kaydediliyor…':'Ayarları Kaydet'}</button>
 </section>{!visit&&children}</>
}
