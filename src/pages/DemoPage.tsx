import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Nfc, RotateCcw, Store, User, Wifi } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { POSTER_IMAGE_SRC, renderPosterWithQr } from '../components/StorePosterSection';
import { DemoCustomerPanel } from '../demo/DemoCustomerPanel';
import { DemoMerchantPanel } from '../demo/DemoMerchantPanel';
import { createInitialState, demoReducer, DEMO_STORE, type DemoStage } from '../demo/demoState';
import { playSound } from '../lib/soundService';

/** Animasyon adımlarının süreleri (ms). */
const STEP_MS = { scanning: 1300, connecting: 1200, sending: 1300 } as const;

const DEMO_STYLES = `
@keyframes demo-wave {
  0% { transform: translate(-50%, -50%) scale(0.4); opacity: 0.9; }
  100% { transform: translate(-50%, -50%) scale(2.6); opacity: 0; }
}
@keyframes demo-pop {
  0% { transform: translate(-50%, -50%) scale(0.3); opacity: 0; }
  50% { transform: translate(-50%, -50%) scale(1.25); opacity: 1; }
  100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}
@keyframes demo-drop {
  0% { transform: translateY(-140%); opacity: 0; }
  70% { transform: translateY(6%); opacity: 1; }
  100% { transform: translateY(0); opacity: 1; }
}
`;

/**
 * Kasa sahnesi 4:5 oranındadır; afiş, pleksi standın içinde sol üstte durur.
 * NFC_TARGET afişteki sağ "TELEFONU YAKLAŞTIR" alanının sahne içindeki merkezidir.
 */
const NFC_TARGET = { left: '47.5%', top: '31.5%' };

const PHONE_POSITION: Record<'rest' | 'reading' | 'notified', React.CSSProperties> = {
  rest: { left: '82%', top: '80%', transform: 'translate(-50%, -50%) rotate(10deg) scale(1)' },
  reading: { ...NFC_TARGET, transform: 'translate(-50%, -50%) rotate(-8deg) scale(1)' },
  notified: { left: '50%', top: '50%', transform: 'translate(-50%, -50%) rotate(0deg) scale(2)' },
};

function phonePose(stage: DemoStage): keyof typeof PHONE_POSITION {
  if (stage === 'scanning' || stage === 'connecting') return 'reading';
  if (stage === 'notified') return 'notified';
  return 'rest';
}

/** Yalnızca tarayıcı hafızasında çalışan, iki ekranlı etkileşimli Onkatı demosu. Sunucuya hiçbir veri yazmaz. */
export function DemoPage() {
  const [state, dispatch] = useReducer(demoReducer, undefined, createInitialState);
  const [view, setView] = useState<'kasa' | 'phone'>('kasa');
  const [mobileView, setMobileView] = useState<'customer' | 'merchant'>('customer');
  const [posterUrl, setPosterUrl] = useState<string>(POSTER_IMAGE_SRC);
  const [resetKey, setResetKey] = useState(0);
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const after = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  useEffect(() => {
    let cancelled = false;
    renderPosterWithQr(DEMO_STORE.link)
      .then((url) => !cancelled && setPosterUrl(url))
      .catch(() => undefined);
    return () => {
      cancelled = true;
      clearTimers();
    };
  }, []);

  const busy = ['scanning', 'connecting', 'notified', 'sending'].includes(state.stage);

  /** Telefonu afişin NFC alanına yaklaştırır, "DIT!" efektinden sonra bildirim balonunu düşürür. */
  const startScan = useCallback(() => {
    if (['scanning', 'connecting', 'sending'].includes(state.stage)) return;
    clearTimers();
    setView('kasa');
    setMobileView('customer');
    dispatch({ type: 'START_SCAN' });
    after(STEP_MS.scanning, () => dispatch({ type: 'SET_STAGE', stage: 'connecting' }));
    after(STEP_MS.scanning + STEP_MS.connecting, () => {
      dispatch({ type: 'SET_STAGE', stage: 'notified' });
      playSound('notification');
    });
  }, [state.stage]);

  /** Bildirim balonuna dokunulunca müşteri paneli telefon çerçevesinde açılır. */
  const openFromNotification = () => {
    if (state.stage !== 'notified') return;
    setView('phone');
    if (state.loggedIn) {
      dispatch({ type: 'SET_STAGE', stage: 'sending' });
      after(STEP_MS.sending, () => dispatch({ type: 'REQUEST_SENT' }));
    } else {
      dispatch({ type: 'SET_STAGE', stage: 'idle' });
    }
  };

  const submitRequest = (phone: string) => {
    dispatch({ type: 'SUBMIT_REQUEST', phone });
    after(STEP_MS.sending, () => dispatch({ type: 'REQUEST_SENT' }));
  };

  const handleReset = () => {
    clearTimers();
    dispatch({ type: 'RESET' });
    setView('kasa');
    setMobileView('customer');
    setResetKey((k) => k + 1);
  };

  const pose = phonePose(state.stage);
  const notified = state.stage === 'notified';

  return (
    <div className="min-h-screen bg-gray-50">
      <style>{DEMO_STYLES}</style>

      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo to="/" size="sm" />
            <div className="min-w-0">
              <p className="font-bold text-gray-900 leading-tight">Canlı Demo</p>
              <p className="text-xs text-gray-500 truncate">Veriler yalnızca bu tarayıcıda tutulur</p>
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

      <main className="max-w-7xl mx-auto px-4 py-6 grid lg:grid-cols-2 gap-6 items-start">
        {/* SOL: Müşteri tarafı */}
        <section className={`space-y-3 ${mobileView === 'customer' ? '' : 'hidden lg:block'}`}>
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Müşteri Tarafı</h2>

          {view === 'kasa' ? (
            <>
              <div className="relative w-full max-w-[560px] mx-auto aspect-[4/5] overflow-hidden rounded-3xl bg-gradient-to-b from-amber-50 via-orange-50 to-amber-100 shadow-xl select-none">
                {/* Tezgah */}
                <div className="absolute inset-x-0 bottom-0 h-[28%] bg-gradient-to-b from-amber-700 to-amber-900">
                  <div className="h-2 bg-amber-500/70" />
                </div>
                {/* Pleksi stand ayağı */}
                <div className="absolute left-[12%] top-[69%] w-[50%] h-[3.5%] rounded-b-md bg-white/60 border border-white/80 shadow" />

                {/* Pleksi stand içinde kasa afişi */}
                <div className="absolute left-[6%] top-[4%] w-[62%] p-[3%] rounded-lg bg-white/35 border border-white/80 shadow-2xl backdrop-blur-sm">
                  <button
                    type="button"
                    onClick={startScan}
                    disabled={busy}
                    aria-label="Afişteki NFC / QR alanını okut"
                    className="block w-full rounded-sm overflow-hidden focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-500"
                  >
                    <img src={posterUrl} alt={`${DEMO_STORE.name} kasa afişi — ${DEMO_STORE.code}`} className="w-full h-auto block" />
                  </button>
                </div>

                {/* Okuma dalgaları + DIT! */}
                {state.stage === 'connecting' && (
                  <div className="pointer-events-none absolute inset-0">
                    {[0, 0.35, 0.7].map((delay) => (
                      <span
                        key={delay}
                        className="absolute w-20 h-20 rounded-full border-4 border-secondary-400"
                        style={{ ...NFC_TARGET, animation: `demo-wave 1.1s ease-out ${delay}s infinite` }}
                      />
                    ))}
                    <span
                      className="absolute px-3 py-1.5 rounded-full bg-secondary-500 text-primary-900 font-extrabold text-lg shadow-lg"
                      style={{ left: NFC_TARGET.left, top: '15%', animation: 'demo-pop 0.5s ease-out forwards' }}
                    >
                      DIT!
                    </span>
                  </div>
                )}

                {notified && <div className="absolute inset-0 bg-black/40 transition-opacity" />}

                {/* Akıllı telefon */}
                <button
                  type="button"
                  onClick={openFromNotification}
                  disabled={!notified}
                  aria-label={notified ? 'Bildirime dokun ve müşteri panelini aç' : 'Müşterinin telefonu'}
                  className="absolute w-28 h-52 rounded-[1.6rem] bg-gray-900 p-1.5 shadow-2xl ring-1 ring-black/30 z-10 disabled:cursor-default"
                  style={{ ...PHONE_POSITION[pose], transition: 'left 1.1s cubic-bezier(.2,.8,.2,1), top 1.1s cubic-bezier(.2,.8,.2,1), transform 1.1s cubic-bezier(.2,.8,.2,1)' }}
                >
                  <span className="relative block w-full h-full rounded-[1.2rem] overflow-hidden bg-gradient-to-b from-primary-600 to-primary-800 text-left">
                    <span className="absolute top-1 left-1/2 -translate-x-1/2 w-10 h-2.5 rounded-full bg-gray-900" />
                    <span className="absolute top-1 left-2.5 text-[6px] font-bold text-white/90">09:41</span>
                    <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-white/90">
                      {state.stage === 'connecting' ? <Wifi className="w-6 h-6 text-secondary-300" /> : <Nfc className="w-6 h-6" />}
                      <span className="text-[7px] font-bold tracking-wide">{state.stage === 'connecting' ? 'Okunuyor...' : 'Onkatı'}</span>
                    </span>

                    {/* Üstten düşen NFC bildirim balonu */}
                    {notified && (
                      <span
                        className="absolute top-4 left-1 right-1 rounded-lg bg-white/95 p-1.5 shadow-lg ring-1 ring-black/5"
                        style={{ animation: 'demo-drop 0.6s cubic-bezier(.2,.8,.2,1) forwards' }}
                      >
                        <span className="flex items-center gap-1">
                          <span className="w-3 h-3 rounded bg-primary-600 flex items-center justify-center text-[5px] font-extrabold text-secondary-300">O</span>
                          <span className="text-[5.5px] font-bold text-gray-500 uppercase">Onkatı • şimdi</span>
                        </span>
                        <span className="block mt-0.5 text-[6.5px] font-extrabold text-gray-900 leading-tight">
                          Onkatı — {DEMO_STORE.name} ({DEMO_STORE.code})
                        </span>
                        <span className="block text-[6px] text-gray-700 leading-tight">Puan kazanmak için dokunun</span>
                        <span className="block text-[5px] text-primary-700 font-mono leading-tight">onkati.com/checkin/{DEMO_STORE.code}</span>
                      </span>
                    )}
                  </span>
                </button>
              </div>

              <div className="mx-auto max-w-[560px]">
                <button
                  type="button"
                  onClick={notified ? openFromNotification : startScan}
                  disabled={busy && !notified}
                  className="w-full py-3.5 rounded-xl bg-primary-600 text-white font-bold hover:bg-primary-700 disabled:opacity-70 flex items-center justify-center gap-2"
                >
                  <Nfc className="w-5 h-5" />
                  {notified ? 'Bildirime Dokun' : busy ? 'Okutuluyor...' : 'NFC Okut'}
                </button>
                {state.loggedIn && !notified && !busy && (
                  <button
                    type="button"
                    onClick={() => setView('phone')}
                    className="mt-2 w-full text-sm font-semibold text-primary-700 underline underline-offset-4"
                  >
                    Müşteri Paneline Git
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="mx-auto w-full max-w-[380px]">
              <button
                type="button"
                onClick={() => setView('kasa')}
                className="mb-2 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kasaya Dön
              </button>
              <div className="relative rounded-[2.6rem] bg-gray-900 p-2.5 shadow-2xl ring-1 ring-black/20">
                <span className="absolute top-3.5 left-1/2 -translate-x-1/2 w-20 h-4 rounded-full bg-gray-900 z-20" />
                <DemoCustomerPanel
                  framed
                  state={state}
                  dispatch={dispatch}
                  onScan={startScan}
                  onSubmitRequest={submitRequest}
                />
              </div>
            </div>
          )}
        </section>

        {/* SAĞ: Bi Kahve esnaf paneli */}
        <section className={`space-y-3 ${mobileView === 'merchant' ? '' : 'hidden lg:block'}`}>
          <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider">
            {DEMO_STORE.name} ({DEMO_STORE.code}) Esnaf Paneli
          </h2>
          <DemoMerchantPanel key={resetKey} state={state} dispatch={dispatch} />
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
