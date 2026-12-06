import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface KvkkLog {
  id: string;
  phone: string;
  full_name: string | null;
  consented_at: string;
}

/** Admin: müşterilerin KVKK / Kullanım Koşulları onay kayıtları. */
export function KvkkLogsTab() {
  const [logs, setLogs] = useState<KvkkLog[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (term: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('admin_kvkk_loglari', { p_search: term || null });
      const r = data as any;
      if (rpcError) {
        setError(
          /schema cache|does not exist|Could not find the function/i.test(rpcError.message)
            ? 'KVKK kayıtları henüz kurulmadı. kvkk_consent_logs.sql betiğini Supabase SQL Editor\'da çalıştırın.'
            : rpcError.message
        );
        setLogs([]);
      } else if (!r?.success) {
        setError(r?.error || 'Kayıtlar alınamadı');
        setLogs([]);
      } else {
        setLogs(r.logs || []);
      }
    } catch {
      setError('Bağlantı hatası. Lütfen tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(search), 300);
    return () => window.clearTimeout(timer);
  }, [search, load]);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100">
      <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <h2 className="font-bold text-gray-800 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary-600" />
          KVKK Logları
          <span className="text-xs font-normal text-gray-500">({logs.length} kayıt)</span>
        </h2>
        <div className="flex gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="tel"
              inputMode="numeric"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Telefon numarası ara"
              className="pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm w-56 focus:ring-2 focus:ring-primary-200 focus:border-primary-500"
            />
          </div>
          <button
            type="button"
            onClick={() => void load(search)}
            className="px-3 py-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200"
            aria-label="Yenile"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
        </div>
      ) : error ? (
        <p className="p-6 text-sm text-red-600">{error}</p>
      ) : logs.length === 0 ? (
        <p className="p-6 text-sm text-gray-500">Kayıt bulunamadı.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">Onay Tarihi / Saati</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">Telefon</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">Ad Soyad</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">Onaylanan Metinler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-800 whitespace-nowrap">
                    {new Date(log.consented_at).toLocaleString('tr-TR', {
                      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-3 text-sm font-mono text-gray-800">{log.phone}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">{log.full_name || '-'}</td>
                  <td className="px-4 py-3 text-xs text-gray-500">Kullanım Koşulları + KVKK Aydınlatma Metni</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
