import { useEffect, useState } from 'react';
import { Loader2, RotateCcw, History } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { toast } from '../lib/toast';

const CANCEL_WINDOW_MS = 5 * 60 * 1000;

export interface EarnTransaction {
  id: string;
  type: string;
  amount: number;
  points: number;
  status: string;
  created_at: string;
}

interface Props {
  transactions: EarnTransaction[];
  onCancelled: (message: string) => void;
}

/** Esnaf İşlem sayfası: son puan yüklemeleri ve 5 dakika içinde iptal. */
export function RecentEarnTransactions({ transactions, onCancelled }: Props) {
  const [now, setNow] = useState(Date.now());
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const recent = transactions
    .filter((t) => t.type === 'earn' && new Date(t.created_at).getTime() + CANCEL_WINDOW_MS > now)
    .slice(0, 5);
  if (recent.length === 0) return null;

  const handleCancel = async (tx: EarnTransaction) => {
    if (!window.confirm(`${Number(tx.points).toFixed(2)} puanlık yükleme iptal edilsin mi? Bu işlem geri alınamaz.`)) return;
    setCancellingId(tx.id);
    try {
      const { data, error } = await supabase.rpc('esnaf_puan_yukleme_iptal', { p_transaction_id: tx.id });
      const r = data as any;
      if (error && /schema cache|does not exist|Could not find the function/i.test(error.message)) {
        toast.error('İptal özelliği henüz kurulmadı', 'cancel_earn_transaction.sql betiğini Supabase SQL Editor\'da çalıştırın.');
        return;
      }
      if (error || !r?.success) {
        toast.error('İptal edilemedi', r?.error || error?.message || 'Lütfen tekrar deneyin.');
        return;
      }
      const message = 'Puan yükleme işlemi iptal edildi ve bakiye güncellendi.';
      toast.success('İşlem iptal edildi', message);
      onCancelled(message);
    } catch {
      toast.error('Bağlantı hatası', 'Lütfen tekrar deneyin.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="bg-white rounded-2xl shadow-lg p-5 border border-gray-100">
      <h2 className="font-bold text-gray-800 flex items-center gap-2 mb-3">
        <History className="w-5 h-5 text-primary-700" />
        Son Puan Yüklemeleri
      </h2>
      <ul className="space-y-2">
        {recent.map((tx) => {
          const cancelled = tx.status === 'cancelled';
          const remainingMs = new Date(tx.created_at).getTime() + CANCEL_WINDOW_MS - now;
          const canCancel = !cancelled && tx.status === 'completed' && remainingMs > 0;
          const secs = Math.max(0, Math.floor(remainingMs / 1000));
          return (
            <li key={tx.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
              <div className="min-w-0">
                <p className={`font-bold text-sm ${cancelled ? 'line-through text-gray-400' : 'text-emerald-700'}`}>
                  +{Number(tx.points).toFixed(2)} puan
                  <span className="ml-1 font-normal text-gray-500">({Number(tx.amount).toFixed(2)} TL)</span>
                </p>
                <p className="text-xs text-gray-500">
                  {new Date(tx.created_at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              {cancelled ? (
                <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-700 text-xs font-bold">İptal Edildi</span>
              ) : canCancel ? (
                <button
                  type="button"
                  onClick={() => handleCancel(tx)}
                  disabled={cancellingId !== null}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-60"
                >
                  {cancellingId === tx.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                  İptal Et ({Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')})
                </button>
              ) : (
                <span className="text-xs text-gray-400">İptal süresi doldu</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
