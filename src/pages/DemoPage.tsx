import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, Smartphone, Store, User, Wifi } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { POSTER_IMAGE_SRC, renderPosterWithQr } from '../components/StorePosterSection';
import { DemoCustomerPanel } from '../demo/DemoCustomerPanel';
import { DemoMerchantPanel } from '../demo/DemoMerchantPanel';
import { createInitialState, demoReducer, DEMO_STORE } from '../demo/demoState';

/** Animasyon adımlarının süreleri (ms). */
const STEP_MS = { scanning: 1500, connecting: 1300, sending: 1700 } as const;

const DEMO_STYLES = `
@keyframes demo-phone-in {
  0% { transform: translate(-50%, 60%) rotate(-14deg); opacity: 0; }
  60% { opacity: 1; }
  100% { transform: translate(-50%, -50%) rotate(-6deg); opacity: 1; }
}
@keyframes demo-phone-shake {
  0%, 100% { transform: translate(-50%, -50%) rotate(-6deg); }
  25% { transform: translate(-52%, -50%) rotate(-9deg); }
  75% { transform: translate(-48%, -50%) rotate(-3deg); }
}
@keyframes demo-wave {
  0% { transform: translate(-50%, -50%) scale(0.4); opacity: 0.9; }
  100% { transform: translate(-50%, -50%) scale(2.6); opacity: 0; }
}
@keyframes demo-pop {
  0% { transform: translate(-50%, -50%) scale(0.3); opacity: 0; }
  50% { transform: translate(-50%, -50%) scale(1.25); opacity: 1; }
  100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}
`;

/** Afişteki sağ "TELEFONU YAKLAŞTIR" (NFC) alanının merkez konumu (yüzde). */
const NFC_TARGET = { left: '68%', top: '42%' };

/** Yalnızca tarayıcı hafızasında çalışan, etkileşimli Onkatı demosu. Sunucuya hiçbir veri yazmaz. */
export function DemoPage() {
  const [state, dispatch] = useReducer(demoReducer, undefined, createInitialState);
  const [mobileView, setMobileView] = useState<'customer' | 'merchant'>('customer');
  const [posterUrl, setPosterUrl] = useState<string>(POSTER_IMAGE_SRC);
  const [resetKey, setResetKey] = useState(0);
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const startScan = useCallback(() => {
    if (['scanning', 'connecting', 'sending'].includes(state.stage)) return;
    clearTimers();
    setMobileView('customer');
    dispatch({ type: 'START_SCAN' });
    const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    at(STEP_MS.scanning, () => dispatch({ type: 'SET_STAGE', stage: 'connecting' }));
    at(STEP_MS.scanning + STEP_MS.connecting, () => dispatch({ type: 'SET_STAGE', stage: 'sending' }));
    at(STEP_MS.scanning + STEP_MS.connecting + STEP_MS.sending, () => dispatch({ type: 'REQUEST_SENT' }));
  }, [state.stage]);

  useEffect(() => {
    let cancelled = false;
    renderPosterWithQr(DEMO_STORE.link)
      .then((url) => !cancelled && setPosterUrl(url))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Sayfa açıldığında okutma animasyonunu otomatik başlat
  useEffect(() => {
    const t = window.setTimeout(() => dispatch({ type: 'START_SCAN' }), 900);
    return () => window.clearTimeout(t);
  }, [resetKey]);

  // Otomatik başlayan okutmanın sonraki adımları
  useEffect(() => {
    if (state.stage !== 'scanning' || timers.current.length > 0) return;
    const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    at(STEP_MS.scanning, () => dispatch({ type: 'SET_STAGE', stage: 'connecting' }));
    at(STEP_MS.scanning + STEP_MS.connecting, () => dispatch({ type: 'SET_STAGE', stage: 'sending' }));
    at(STEP_MS.scanning + STEP_MS.connecting + STEP_MS.sending, () => {
      dispatch({ type: 'REQUEST_SENT' });
      timers.current = [];
    });
  }, [state.stage]);

  useEffect(() => {
    if (state.stage === 'waiting' || state.stage === 'done') timers.current = [];
  }, [state.stage]);

  useEffect(() => () => clearTimers(), []);

  const handleReset = () => {
    clearTimers();
    dispatch({ type: 'RESET' });
    setMobileView('customer');
    setResetKey((k) => k + 1);
  };

  const animating = state.stage === 'scanning' || state.stage === 'connecting';

  return (
    <div className="min-h-screen bg-gray-50">
      <style>{DEMO_STYLES}</style>

      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo to="/" size="sm" />
            <div className="min-w-0">
              <p className="font-bold text-gray-900 leading-tight">Canlı Demo</p>
              <p className="text-xs text-gray-500 truncate">
                {DEMO_STORE.name} • {DEMO_STORE.code} • Veriler yalnızca bu tarayıcıda tutulur
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 flex-shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="hidden sm:inline">Demoyu Sıfırla</span>
            <span className="sm:hidden">Sıfırla</span>
          </button>
        </div>

        <div className="lg:hidden max-w-7xl mx-auto px-4 pb-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-gray-100">
            {([
              { id: 'customer', label: 'Müşteri', icon: User, badge: 0 },
              { id: 'merchant', label: 'İşletme', icon: Store, badge: state.requests.length },
            ] as const).map(({ id, label, icon: Icon, badge }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMobileView(id)}
                className={`relative py-2.5 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition ${
                  mobileView === id ? 'bg-white text-primary-700 shadow' : 'text-gray-600'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
                {badge > 0 && (
                  <span className="absolute top-1 right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
                    {badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 grid lg:grid-cols-2 gap-6">
        <section className={`space-y-4 ${mobileView === 'customer' ? '' : 'hidden lg:block'}`}>
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Müşteri &amp; Kasa Afişi</h2>

          <div className="relative mx-auto max-w-md select-none">
            <button
              type="button"
              onClick={startScan}
              className="block w-full rounded-2xl overflow-hidden shadow-2xl ring-4 ring-secondary-400/40 focus:outline-none focus-visible:ring-primary-500"
              aria-label="Afişteki NFC / QR alanını okut"
            >
              <img src={posterUrl} alt={`${DEMO_STORE.name} kasa afişi — ${DEMO_STORE.code}`} className="w-full h-auto block" />
            </button>

            {animating && (
              <div className="pointer-events-none absolute inset-0">
                {state.stage === 'connecting' && (
                  <>
                    {[0, 0.35, 0.7].map((delay) => (
                      <span
                        key={delay}
                        className="absolute w-24 h-24 rounded-full border-4 border-secondary-400"
                        style={{ ...NFC_TARGET, animation: `demo-wave 1.2s ease-out ${delay}s infinite` }}
                      />
                    ))}
                    <span
                      className="absolute px-3 py-1.5 rounded-full bg-secondary-500 text-primary-900 font-extrabold text-lg shadow-lg"
                      style={{ left: NFC_TARGET.left, top: '22%', animation: 'demo-pop 0.5s ease-out forwards' }}
                    >
                      DIT!
                    </span>
                  </>
                )}
                <div
                  className="absolute w-20 h-36 rounded-[1.4rem] bg-gray-900 border-4 border-gray-700 shadow-2xl flex flex-col items-center justify-center gap-1"
                  style={{
                    ...NFC_TARGET,
                    animation:
                      state.stage === 'scanning'
                        ? 'demo-phone-in 1.4s cubic-bezier(.2,.8,.2,1) forwards'
                        : 'demo-phone-shake 0.3s ease-in-out infinite',
                  }}
                >
                  {state.stage === 'connecting' ? (
                    <Wifi className="w-7 h-7 text-secondary-400" />
                  ) : (
                    <Smartphone className="w-7 h-7 text-gray-500" />
                  )}
                  <span className="text-[8px] font-bold text-white/80 px-1 text-center leading-tight">
                    {state.stage === 'connecting' ? 'Bağlanıyor' : 'Onkatı'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div
            className={`mx-auto max-w-md rounded-xl px-4 py-3 text-xs font-mono break-all border transition ${
              state.stage === 'connecting'
                ? 'bg-secondary-50 border-secondary-300 text-primary-900'
                : 'bg-white border-gray-200 text-gray-500'
            }`}
          >
            {state.stage === 'connecting' ? '🔗 Bağlanılıyor: ' : 'Check-in / NFC linki: '}
            {DEMO_STORE.link}
          </div>
          <p className="text-center text-xs text-gray-500">Animasyonu tekrar izlemek için afişe dokunun.</p>

          <div className="mx-auto max-w-md">
            <DemoCustomerPanel state={state} dispatch={dispatch} onScan={startScan} />
          </div>
        </section>

        <section className={`space-y-4 ${mobileView === 'merchant' ? '' : 'hidden lg:block'}`}>
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Esnaf Paneli — {DEMO_STORE.name}</h2>
          <div className="mx-auto max-w-md lg:max-w-none">
            <DemoMerchantPanel key={resetKey} state={state} dispatch={dispatch} />
          </div>
        </section>
      </main>

      <footer className="max-w-7xl mx-auto px-4 pb-8 text-center text-xs text-gray-400">
        Bu sayfa tanıtım amaçlıdır; hiçbir işlem gerçek hesaplara veya veritabanına yazılmaz.{' '}
        <Link to="/kayit" className="font-semibold text-primary-700 underline">
          Gerçek hesap oluştur
        </Link>
      </footer>
    </div>
  );
}
