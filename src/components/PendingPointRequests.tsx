import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Volume2, VolumeX, Clock, ChevronRight } from 'lucide-react';
import { listPendingPointRequests, POINT_REQUEST_POLL_MS, type PointRequest } from '../lib/pointRequests';

function formatPhone(phone: string): string {
  const p = phone || '';
  return p.length === 11 ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7, 9)} ${p.slice(9)}` : p;
}

function minutesAgo(iso: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  return diff === 0 ? 'Az önce' : `${diff} dk önce`;
}

/** Kısa, dikkat çekici iki tonlu uyarı sesi. */
function playAlert(ctx: AudioContext) {
  const now = ctx.currentTime;
  [0, 0.22].forEach((offset, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = i === 0 ? 880 : 1320;
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.4, now + offset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.22);
  });
}

interface PendingPointRequestsProps {
  selectedId: string | null;
  /** Değiştiğinde liste hemen yenilenir (ör. talep tamamlandığında). */
  refreshKey: number;
  onSelect: (request: PointRequest) => void;
}

/** İşlem sayfasının en üstündeki "Bekleyen Puan Talepleri" alanı. */
export function PendingPointRequests({ selectedId, refreshKey, onSelect }: PendingPointRequestsProps) {
  const [requests, setRequests] = useState<PointRequest[]>([]);
  const [soundOn, setSoundOn] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const seenRef = useRef<Set<string> | null>(null);
  const soundOnRef = useRef(false);

  const refresh = useCallback(async () => {
    const res = await listPendingPointRequests();
    if (!res.success) return;
    const list = res.data;
    const seen = seenRef.current;
    const hasNew = seen !== null && list.some((r) => !seen.has(r.id));
    seenRef.current = new Set(list.map((r) => r.id));
    setRequests(list);
    if (hasNew && soundOnRef.current && audioRef.current) {
      try {
        playAlert(audioRef.current);
      } catch {
        /* ses çalınamazsa görsel kart yeterli */
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), POINT_REQUEST_POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh, refreshKey]);

  useEffect(() => () => void audioRef.current?.close(), []);

  const toggleSound = async () => {
    if (soundOn) {
      soundOnRef.current = false;
      setSoundOn(false);
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!audioRef.current) audioRef.current = new Ctx();
      await audioRef.current.resume();
      playAlert(audioRef.current);
      soundOnRef.current = true;
      setSoundOn(true);
    } catch {
      soundOnRef.current = false;
      setSoundOn(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl shadow-lg p-5 border-2 border-primary-100">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center flex-shrink-0">
            <BellRing className="w-5 h-5 text-primary-700" />
            {requests.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
                {requests.length}
              </span>
            )}
          </div>
          <h2 className="font-bold text-gray-800 truncate">Bekleyen Puan Talepleri</h2>
        </div>
        <button
          type="button"
          onClick={toggleSound}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition flex-shrink-0 ${
            soundOn ? 'bg-primary-600 text-white hover:bg-primary-700' : 'bg-secondary-500 text-primary-900 hover:bg-secondary-600'
          }`}
        >
          {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          {soundOn ? 'Bildirim Sesi Açık' : 'Bildirim Sesini Aç'}
        </button>
      </div>

      {requests.length === 0 ? (
        <p className="text-sm text-gray-500 py-2">Şu anda bekleyen puan talebi yok.</p>
      ) : (
        <ul className="space-y-2">
          {requests.map((req) => {
            const selected = req.id === selectedId;
            return (
              <li key={req.id}>
                <button
                  type="button"
                  onClick={() => onSelect(req)}
                  className={`w-full flex items-center gap-3 p-3.5 rounded-xl border-2 text-left transition ${
                    selected
                      ? 'border-primary-500 bg-primary-50'
                      : 'border-amber-300 bg-amber-50 hover:border-amber-400 animate-pulse'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-gray-900">{formatPhone(req.customer_phone)} puan bekliyor.</p>
                    <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3.5 h-3.5" />
                      {minutesAgo(req.created_at)}
                      {selected && <span className="ml-1 font-semibold text-primary-700">• İşlem formunda</span>}
                    </p>
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
