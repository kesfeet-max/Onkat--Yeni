import { useEffect, useState, type Dispatch } from 'react';
import QRCode from 'qrcode';
import {
  QrCode, Store, History, Bell, User, Loader2, CheckCircle2, X, Phone, Nfc,
  TrendingUp, Wallet, ShieldCheck, Clock,
} from 'lucide-react';
import {
  DEMO_PHONE, DEMO_STORE, formatPhone, formatPoints, formatTime,
  type DemoAction, type DemoState,
} from './demoState';

type CustomerTab = 'qr' | 'esnaflar' | 'gecmis' | 'duyurular' | 'profilim';

const TABS: { id: CustomerTab; label: string; icon: typeof QrCode }[] = [
  { id: 'qr', label: 'Puanlarım', icon: QrCode },
  { id: 'esnaflar', label: 'Esnaflar', icon: Store },
  { id: 'gecmis', label: 'Geçmiş', icon: History },
  { id: 'duyurular', label: 'Duyurular', icon: Bell },
  { id: 'profilim', label: 'Profilim', icon: User },
];

interface Props {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
  onScan: () => void;
  onSubmitRequest: (phone: string) => void;
  /** Telefon çerçevesi içinde gösterilirken dış kenarlık/gölge kaldırılır. */
  framed?: boolean;
}

/** Demo müşteri paneli: check-in girişi, puan talebi durumu ve serbest gezinilebilen sekmeler. */
export function DemoCustomerPanel({ state, dispatch, onScan, onSubmitRequest, framed = false }: Props) {
  const [tab, setTab] = useState<CustomerTab>('qr');
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const unread = state.announcements.filter((a) => !a.read).length;
  const busy = state.stage === 'scanning' || state.stage === 'connecting' || state.stage === 'notified';

  useEffect(() => {
    QRCode.toDataURL(JSON.stringify({ type: 'customer_qr', phone: state.customerPhone, demo: true }), {
      width: 220,
      margin: 1,
      color: { dark: '#1a5f4a', light: '#ffffff' },
    })
      .then(setQrUrl)
      .catch(() => setQrUrl(null));
  }, [state.customerPhone]);

  useEffect(() => {
    if (tab === 'duyurular' && unread > 0) dispatch({ type: 'READ_ANNOUNCEMENTS' });
  }, [tab, unread, dispatch]);

  const result = state.lastResult && state.lastResult.id !== dismissedId ? state.lastResult : null;

  return (
    <div className={`${framed ? 'rounded-[2rem]' : 'rounded-3xl border border-gray-200 shadow-xl'} overflow-hidden bg-gradient-to-b from-emerald-50 via-white to-gray-50 flex flex-col h-[640px]`}>
      <header className="bg-gradient-to-r from-primary-700 to-primary-600 px-4 pt-4 pb-10 text-white">
        <p className="text-[11px] uppercase tracking-wider text-primary-100/80 font-semibold">Müşteri Paneli</p>
        <p className="font-bold">{state.loggedIn ? formatPhone(state.customerPhone) : `${DEMO_STORE.name} — Check-in`}</p>
      </header>

      {state.loggedIn && (
        <div className="-mt-8 mx-4 bg-white rounded-2xl shadow-lg p-4 flex items-center justify-between relative z-10">
          <div>
            <p className="text-xs text-gray-500">{DEMO_STORE.name} Puanım</p>
            <p className="text-2xl font-extrabold text-primary-700">{formatPoints(state.balance)}</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-secondary-100 flex items-center justify-center">
            <Wallet className="w-5 h-5 text-secondary-700" />
          </div>
        </div>
      )}

      <main className={`flex-1 overflow-y-auto px-4 pb-4 space-y-3 ${state.loggedIn ? 'pt-3' : '-mt-6 relative z-10'}`}>
        {!state.loggedIn ? (
          <DemoCheckinForm
            sending={state.stage === 'sending'}
            onSubmit={onSubmitRequest}
            onSkip={() => dispatch({ type: 'SKIP_INTRO' })}
          />
        ) : (
          <>
            {state.stage === 'sending' && (
              <div className="rounded-2xl p-4 bg-blue-50 border border-blue-200 flex items-center gap-3">
                <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                <p className="text-sm font-semibold text-blue-900">Puan Talebi Gönderiliyor...</p>
              </div>
            )}
            {state.stage === 'waiting' && (
              <div className="rounded-2xl p-4 bg-amber-50 border border-amber-300 flex items-start gap-3">
                <span className="relative flex w-3 h-3 mt-1.5">
                  <span className="absolute inline-flex w-full h-full rounded-full bg-amber-400 opacity-75 animate-ping" />
                  <span className="relative inline-flex w-3 h-3 rounded-full bg-amber-500" />
                </span>
                <p className="text-sm font-semibold text-amber-900">
                  Puan talebiniz {DEMO_STORE.name} işletmesine iletildi, onay bekleniyor...
                </p>
              </div>
            )}
            {result && (
              <div
                className={`rounded-2xl p-4 border flex items-start gap-3 ${
                  result.status === 'cancelled'
                    ? 'bg-red-50 border-red-200'
                    : result.type === 'earn'
                      ? 'bg-emerald-50 border-emerald-300'
                      : 'bg-orange-50 border-orange-300'
                }`}
              >
                <CheckCircle2
                  className={`w-6 h-6 flex-shrink-0 ${
                    result.status === 'cancelled' ? 'text-red-500' : result.type === 'earn' ? 'text-emerald-600' : 'text-orange-600'
                  }`}
                />
                <div className="flex-1">
                  <p className="font-bold text-gray-900">
                    {result.status === 'cancelled'
                      ? `${formatPoints(result.points)} puanlık yükleme iptal edildi`
                      : result.type === 'earn'
                        ? `+${formatPoints(result.points)} Puan Kazandınız! 🎉`
                        : `${formatPoints(result.points)} Puan Harcandı`}
                  </p>
                  <p className="text-xs text-gray-600 mt-0.5">
                    {DEMO_STORE.name} • Bakiye: {formatPoints(state.balance)}
                  </p>
                </div>
                <button type="button" onClick={() => setDismissedId(result.id)} aria-label="Kapat" className="p-1">
                  <X className="w-4 h-4 text-gray-400" />
                </button>
              </div>
            )}

            {tab === 'qr' && (
              <>
                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 text-center">
                  <p className="text-sm font-semibold text-gray-800 mb-3">Kasada Okutulacak QR Kodum</p>
                  {qrUrl && <img src={qrUrl} alt="Müşteri QR kodu" className="w-40 h-40 mx-auto" />}
                  <p className="text-xs text-gray-400 mt-2">Demo kodu — gerçek işlemde kullanılamaz</p>
                </div>
                <button
                  type="button"
                  onClick={onScan}
                  disabled={busy || state.stage === 'sending'}
                  className="w-full py-3 rounded-xl border-2 border-primary-200 bg-primary-50 text-primary-700 font-bold hover:bg-primary-100 disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  <Nfc className="w-5 h-5" />
                  Kasadaki Afişi Tekrar Okut
                </button>
              </>
            )}

            {tab === 'esnaflar' && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-primary-50 flex items-center justify-center">
                    <Store className="w-5 h-5 text-primary-700" />
                  </div>
                  <div className="flex-1">
                    <p className="font-bold text-gray-900">{DEMO_STORE.name}</p>
                    <p className="text-xs font-mono text-primary-600">{DEMO_STORE.code}</p>
                  </div>
                  <p className="font-extrabold text-primary-700">{formatPoints(state.balance)}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3 text-center text-xs">
                  <div className="rounded-lg bg-emerald-50 py-2 font-semibold text-emerald-800">Nakit %{state.rates.cash}</div>
                  <div className="rounded-lg bg-blue-50 py-2 font-semibold text-blue-800">Kart %{state.rates.card}</div>
                </div>
                <p className="text-xs text-gray-500 mt-3">Puanlar yalnızca kazanıldığı işletmede geçerlidir.</p>
              </div>
            )}

            {tab === 'gecmis' &&
              (state.transactions.length === 0 ? (
                <EmptyState icon={History} text="Henüz işlem geçmişiniz yok" />
              ) : (
                <ul className="space-y-2">
                  {state.transactions.map((tx) => {
                    const cancelled = tx.status === 'cancelled';
                    return (
                      <li
                        key={tx.id}
                        className={`rounded-xl p-3.5 border flex items-center justify-between ${
                          cancelled ? 'bg-red-50/60 border-red-200' : 'bg-white border-gray-100'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tx.type === 'earn' ? 'bg-emerald-100' : 'bg-orange-100'}`}>
                            {tx.type === 'earn' ? (
                              <TrendingUp className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Wallet className="w-4 h-4 text-orange-600" />
                            )}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-gray-900">{DEMO_STORE.name}</p>
                            <p className="text-xs text-gray-400">{formatTime(tx.createdAt)}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className={`font-bold text-sm ${cancelled ? 'line-through text-gray-400' : tx.type === 'earn' ? 'text-emerald-600' : 'text-orange-600'}`}>
                            {tx.type === 'earn' ? '+' : '-'}
                            {formatPoints(tx.points)} Puan
                          </p>
                          {cancelled ? (
                            <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[11px] font-bold">İptal Edildi</span>
                          ) : (
                            <p className="text-[11px] text-gray-500">{tx.type === 'earn' ? `${formatPoints(tx.amount)} TL alışveriş` : 'Harcandı'}</p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ))}

            {tab === 'duyurular' && (
              <ul className="space-y-2">
                {state.announcements.map((a) => (
                  <li key={a.id} className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
                    <p className="font-bold text-gray-900 text-sm">{a.title}</p>
                    <p className="text-sm text-gray-600 mt-1">{a.body}</p>
                    <p className="text-[11px] text-gray-400 mt-2 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatTime(a.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {tab === 'profilim' && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 space-y-3 text-sm">
                <Row label="Telefon" value={formatPhone(state.customerPhone)} />
                <Row label="Hesap türü" value="Müşteri (demo)" />
                <Row label="KVKK / Koşullar onayı" value={state.consentAt ? formatTime(state.consentAt) : '-'} />
                <p className="flex items-start gap-2 text-xs text-gray-500">
                  <ShieldCheck className="w-4 h-4 text-primary-600 flex-shrink-0" />
                  Bu demo hesabı yalnızca bu tarayıcıda tutulur.
                </p>
              </div>
            )}
          </>
        )}
      </main>

      <nav className="bg-primary-700 flex">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            disabled={!state.loggedIn}
            className={`flex-1 py-2.5 flex flex-col items-center gap-0.5 relative transition disabled:opacity-50 ${
              tab === id && state.loggedIn ? 'text-secondary-300' : 'text-primary-100/75 hover:text-white'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-medium">{label}</span>
            {id === 'duyurular' && unread > 0 && state.loggedIn && (
              <span className="absolute top-1 right-1/4 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                {unread}
              </span>
            )}
          </button>
        ))}
      </nav>
    </div>
  );
}

interface CheckinFormProps {
  sending: boolean;
  onSubmit: (phone: string) => void;
  onSkip: () => void;
}

/** NFC bildirimiyle açılan check-in formu: telefon numarası + zorunlu KVKK onayı. */
function DemoCheckinForm({ sending, onSubmit, onSkip }: CheckinFormProps) {
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^05\d{9}$/.test(phone)) {
      setError('Telefon numarası başında 0 olacak şekilde 11 haneli olmalıdır. Örn: 05111111111');
      return;
    }
    if (!consent) {
      setError('Devam etmek için sözleşme ve KVKK onay kutucuğunu işaretlemelisiniz.');
      return;
    }
    setError(null);
    onSubmit(phone);
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl shadow-lg p-5 space-y-4" noValidate>
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-primary-50 flex items-center justify-center">
          <Nfc className="w-5 h-5 text-primary-700" />
        </div>
        <div>
          <p className="font-bold text-gray-900">{DEMO_STORE.name} kasasına bağlandınız</p>
          <p className="text-xs text-gray-500 font-mono">{DEMO_STORE.code}</p>
        </div>
      </div>
      {error && <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-lg p-2.5">{error}</p>}
      <div>
        <label htmlFor="demo-phone" className="block text-sm font-semibold text-gray-800 mb-2">Telefon Numarası</label>
        <div className="relative">
          <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            id="demo-phone"
            type="tel"
            inputMode="numeric"
            maxLength={11}
            value={phone}
            disabled={sending}
            onChange={(e) => {
              setPhone(e.target.value.replace(/\D/g, ''));
              setError(null);
            }}
            placeholder={DEMO_PHONE}
            className="w-full pl-12 pr-4 py-3.5 rounded-xl border-2 border-gray-200 focus:border-primary-500 bg-white text-gray-900 tracking-wide"
          />
        </div>
        <button type="button" onClick={() => setPhone(DEMO_PHONE)} className="mt-1.5 text-xs font-semibold text-primary-700 underline underline-offset-2">
          Demo numarasını kullan ({DEMO_PHONE})
        </button>
      </div>
      <label className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer bg-gray-50 ${consent ? 'border-primary-500' : 'border-gray-200'}`}>
        <input
          type="checkbox"
          checked={consent}
          disabled={sending}
          onChange={(e) => {
            setConsent(e.target.checked);
            setError(null);
          }}
          className="mt-0.5 w-6 h-6 flex-shrink-0 accent-primary-600"
        />
        <span className="text-sm text-gray-700 leading-relaxed">
          Kayıt olarak <u className="font-semibold text-primary-700">Kullanım Koşulları</u>'nı ve{' '}
          <u className="font-semibold text-primary-700">KVKK Aydınlatma Metni</u>'ni okudum ve onaylıyorum.
        </span>
      </label>
      <button
        type="submit"
        disabled={sending}
        className="w-full bg-primary-600 text-white py-4 rounded-xl font-bold hover:bg-primary-700 disabled:opacity-80 flex items-center justify-center gap-2"
      >
        {sending && <Loader2 className="w-5 h-5 animate-spin" />}
        {sending ? 'Puan Talebi Gönderiliyor...' : 'Puan Talebi Gönder'}
      </button>
      <button type="button" onClick={onSkip} disabled={sending} className="w-full text-xs font-semibold text-gray-500 underline underline-offset-4">
        Akışı atla, panelleri serbestçe gez
      </button>
    </form>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-gray-500">{label}</span>
      <span className="font-semibold text-gray-900 text-right">{value}</span>
    </div>
  );
}

function EmptyState({ icon: Icon, text }: { icon: typeof History; text: string }) {
  return (
    <div className="bg-white rounded-2xl p-8 text-center border border-gray-100">
      <Icon className="w-8 h-8 text-gray-300 mx-auto mb-2" />
      <p className="text-sm text-gray-500">{text}</p>
    </div>
  );
}
