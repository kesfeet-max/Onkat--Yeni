import { useEffect, useRef, useState, type Dispatch } from 'react';
import {
  Zap, Users, History, CreditCard, User, BellRing, Clock, ChevronRight, Phone,
  RotateCcw, Shuffle, Volume2, VolumeX, CheckCircle2, AlertCircle, Megaphone, Percent, X,
} from 'lucide-react';
import { disableSound, enableSound, playSound, useSoundEnabled } from '../lib/soundService';
import {
  CANCEL_WINDOW_MS, DEMO_STORE, demoId, formatPhone, formatPoints, formatTime, round2,
  type DemoAction, type DemoState, type PaymentType,
} from './demoState';

type MerchantTab = 'islem' | 'musteriler' | 'gecmis' | 'abonelik' | 'profilim';

const TABS: { id: MerchantTab; label: string; icon: typeof Zap }[] = [
  { id: 'islem', label: 'İşlem', icon: Zap },
  { id: 'musteriler', label: 'Müşteriler', icon: Users },
  { id: 'gecmis', label: 'Geçmiş', icon: History },
  { id: 'abonelik', label: 'Abonelik', icon: CreditCard },
  { id: 'profilim', label: 'Profilim', icon: User },
];

type Message = { type: 'success' | 'error'; text: string } | null;

interface Props {
  state: DemoState;
  dispatch: Dispatch<DemoAction>;
}

/** Demo esnaf paneli (Bi Kahve): puan talepleri, puan yükleme/harcama, 5 dk iptal ve diğer sekmeler. */
export function DemoMerchantPanel({ state, dispatch }: Props) {
  const soundOn = useSoundEnabled();
  const [tab, setTab] = useState<MerchantTab>('islem');
  const [selected, setSelected] = useState<{ requestId: string | null } | null>(null);
  const [mode, setMode] = useState<'idle' | 'earn' | 'spend'>('idle');
  const [amount, setAmount] = useState('');
  const [payment, setPayment] = useState<PaymentType>('cash');
  const [lookup, setLookup] = useState('');
  const [message, setMessage] = useState<Message>(null);
  const [now, setNow] = useState(Date.now());
  const [rateForm, setRateForm] = useState({ cash: String(state.rates.cash), card: String(state.rates.card) });
  const [campaign, setCampaign] = useState({ title: '', body: '' });
  const prevRequests = useRef(state.requests.length);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (state.requests.length > prevRequests.current) playSound('request');
    prevRequests.current = state.requests.length;
  }, [state.requests.length]);

  // Demo sıfırlandığında paneli de başlangıç haline getir
  useEffect(() => {
    if (state.transactions.length === 0 && state.requests.length === 0 && !state.loggedIn) {
      setSelected(null);
      setMode('idle');
      setAmount('');
      setMessage(null);
      setTab('islem');
      setRateForm({ cash: String(state.rates.cash), card: String(state.rates.card) });
    }
  }, [state.transactions.length, state.requests.length, state.loggedIn, state.rates.cash, state.rates.card]);

  const completed = state.transactions.filter((t) => t.status === 'completed');
  const earned = round2(completed.filter((t) => t.type === 'earn').reduce((s, t) => s + t.points, 0));
  const spent = round2(completed.filter((t) => t.type === 'spend').reduce((s, t) => s + t.points, 0));
  const recentEarns = state.transactions
    .filter((t) => t.type === 'earn' && t.createdAt + CANCEL_WINDOW_MS > now)
    .slice(0, 5);
  const numericAmount = parseFloat(amount.replace(',', '.'));
  const previewPoints = Number.isFinite(numericAmount) && numericAmount > 0 ? round2((numericAmount * state.rates[payment]) / 100) : 0;

  const selectCustomer = (requestId: string | null) => {
    setSelected({ requestId });
    setMode('idle');
    setAmount('');
    setMessage(null);
    setTab('islem');
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const phone = lookup.replace(/\D/g, '');
    if (phone !== state.customerPhone || !state.loggedIn) {
      setMessage({ type: 'error', text: 'Bu numarayla kayıtlı müşteri bulunamadı.' });
      return;
    }
    setLookup('');
    selectCustomer(state.requests[0]?.id ?? null);
  };

  const randomize = () => {
    if (mode === 'earn') setAmount(String(Math.floor(50 + Math.random() * 450)));
    else setAmount(String(Math.max(1, Math.floor(Math.random() * Math.max(1, state.balance)))));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setMessage({ type: 'error', text: mode === 'earn' ? 'Geçerli bir tutar girin' : 'Geçerli bir puan miktarı girin' });
      return;
    }
    if (mode === 'spend' && numericAmount > state.balance) {
      setMessage({ type: 'error', text: `Yetersiz bakiye. Müşterinin bu işletmedeki puanı: ${formatPoints(state.balance)}` });
      return;
    }
    const isEarn = mode === 'earn';
    const points = isEarn ? previewPoints : round2(numericAmount);
    dispatch({
      type: 'APPLY_TRANSACTION',
      requestId: selected?.requestId ?? null,
      tx: {
        id: demoId('tx'),
        type: isEarn ? 'earn' : 'spend',
        amount: isEarn ? round2(numericAmount) : 0,
        points,
        paymentType: isEarn ? payment : null,
        status: 'completed',
        createdAt: Date.now(),
      },
    });
    playSound('success');
    setMessage({
      type: 'success',
      text: isEarn
        ? `${formatPoints(numericAmount)} TL → ${formatPoints(points)} puan yüklendi! (%${state.rates[payment]} oran)`
        : `${formatPoints(points)} puan harcandı.`,
    });
    setSelected((prev) => (prev ? { requestId: null } : prev));
    setMode('idle');
    setAmount('');
  };

  const handleCancel = (id: string, points: number) => {
    if (!window.confirm(`${formatPoints(points)} puanlık yükleme iptal edilsin mi? Bu işlem geri alınamaz.`)) return;
    dispatch({ type: 'CANCEL_TRANSACTION', id });
    setMessage({ type: 'success', text: 'Puan yükleme işlemi iptal edildi ve bakiye güncellendi.' });
  };

  const saveRates = (e: React.FormEvent) => {
    e.preventDefault();
    const cash = Number(rateForm.cash);
    const card = Number(rateForm.card);
    if (![cash, card].every((r) => Number.isFinite(r) && r >= 1 && r <= 25)) {
      setMessage({ type: 'error', text: 'Puan oranları 1-25 arasında olmalıdır.' });
      return;
    }
    dispatch({ type: 'SET_RATES', rates: { cash, card } });
    setMessage({ type: 'success', text: 'Puan oranları kaydedildi.' });
  };

  const publishCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaign.title.trim() || !campaign.body.trim()) {
      setMessage({ type: 'error', text: 'Başlık ve açıklama girin.' });
      return;
    }
    dispatch({ type: 'ADD_ANNOUNCEMENT', title: `${DEMO_STORE.name}: ${campaign.title.trim()}`, body: campaign.body.trim() });
    setCampaign({ title: '', body: '' });
    setMessage({ type: 'success', text: 'Duyuru müşterilerinize gönderildi.' });
  };

  return (
    <div className="rounded-3xl overflow-hidden border border-gray-200 shadow-xl bg-gradient-to-b from-emerald-50 to-white flex flex-col h-[680px] lg:h-[760px]">
      <header className="bg-gradient-to-r from-primary-700 to-primary-600 px-4 pt-4 pb-10 text-white">
        <p className="text-[11px] uppercase tracking-wider text-primary-100/80 font-semibold">Esnaf Paneli</p>
        <p className="font-bold">
          {DEMO_STORE.name} <span className="font-mono text-xs text-secondary-300">{DEMO_STORE.code}</span>
        </p>
      </header>

      <div className="-mt-8 mx-4 grid grid-cols-3 gap-2 relative z-10">
        {[
          { label: 'Müşteri', value: state.loggedIn ? '1' : '0' },
          { label: 'Yüklenen', value: formatPoints(earned) },
          { label: 'Harcanan', value: formatPoints(spent) },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-2xl shadow-lg p-3 text-center">
            <p className="text-[11px] text-gray-500">{s.label}</p>
            <p className="font-extrabold text-primary-700 text-sm">{s.value}</p>
          </div>
        ))}
      </div>

      <main className="flex-1 overflow-y-auto p-4 space-y-3">
        {message && (
          <div className={`rounded-xl p-3 flex items-start gap-2 text-sm ${message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
            {message.type === 'success' ? <CheckCircle2 className="w-4 h-4 mt-0.5" /> : <AlertCircle className="w-4 h-4 mt-0.5" />}
            <span className="flex-1">{message.text}</span>
            <button type="button" onClick={() => setMessage(null)} aria-label="Kapat">
              <X className="w-4 h-4 opacity-60" />
            </button>
          </div>
        )}

        {tab === 'islem' && (
          <>
            <section className="bg-white rounded-2xl shadow-lg p-4 border-2 border-primary-100">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="font-bold text-gray-800 flex items-center gap-2">
                  <BellRing className="w-5 h-5 text-primary-700" />
                  Bekleyen Puan Talepleri
                  {state.requests.length > 0 && (
                    <span className="min-w-[20px] h-5 px-1 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
                      {state.requests.length}
                    </span>
                  )}
                </h2>
                <button
                  type="button"
                  onClick={() => (soundOn ? disableSound() : void enableSound())}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${soundOn ? 'bg-primary-600 text-white' : 'bg-secondary-500 text-primary-900'}`}
                >
                  {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  {soundOn ? 'Ses Açık' : 'Bildirim Sesini Aç'}
                </button>
              </div>
              {state.requests.length === 0 ? (
                <p className="text-sm text-gray-500">Şu anda bekleyen puan talebi yok.</p>
              ) : (
                <ul className="space-y-2">
                  {state.requests.map((req) => {
                    const active = selected?.requestId === req.id;
                    return (
                      <li key={req.id}>
                        <button
                          type="button"
                          onClick={() => selectCustomer(req.id)}
                          className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 text-left transition ${active ? 'border-primary-500 bg-primary-50' : 'border-amber-300 bg-amber-50 animate-pulse'}`}
                        >
                          <div className="flex-1">
                            <p className="font-bold text-gray-900">{formatPhone(req.phone)} puan bekliyor.</p>
                            <p className="text-xs text-gray-500 flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {Math.floor((now - req.createdAt) / 60000) || 'Az önce'}
                              {Math.floor((now - req.createdAt) / 60000) ? ' dk önce' : ''}
                              {active && <span className="ml-1 font-semibold text-primary-700">• İşlem formunda</span>}
                            </p>
                          </div>
                          <ChevronRight className="w-5 h-5 text-gray-400" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {!selected ? (
              <form onSubmit={handleLookup} className="bg-white rounded-2xl shadow-lg p-4 border-2 border-secondary-200">
                <p className="font-bold text-gray-800 mb-1 flex items-center gap-2">
                  <Phone className="w-4 h-4 text-secondary-700" />
                  Müşteri Numarası ile Puan Yükle / Harca
                </p>
                <p className="text-xs text-gray-500 mb-3">Demo müşterisi: {formatPhone(state.customerPhone)}</p>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    value={lookup}
                    onChange={(e) => setLookup(e.target.value.replace(/\D/g, ''))}
                    placeholder="05XX XXX XX XX"
                    aria-label="Müşteri telefon numarası"
                    className="flex-1 min-w-0 px-3 py-3 rounded-xl border-2 border-gray-200 focus:border-secondary-500 font-semibold tracking-wider"
                  />
                  <button type="submit" disabled={lookup.length < 11} className="px-5 rounded-xl bg-secondary-500 text-primary-900 font-bold disabled:opacity-50">
                    Bul
                  </button>
                </div>
              </form>
            ) : (
              <div className="bg-white rounded-2xl shadow-lg p-4 border border-gray-100 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-gray-900">{formatPhone(state.customerPhone)}</p>
                    <p className="text-xs text-gray-500">
                      {DEMO_STORE.name} bakiyesi: <strong className="text-primary-700">{formatPoints(state.balance)} puan</strong>
                    </p>
                  </div>
                  <button type="button" onClick={() => setSelected(null)} className="text-xs font-semibold text-gray-500 underline">
                    Yeni Müşteri
                  </button>
                </div>

                {mode === 'idle' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setMode('earn')} className="py-3.5 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700">
                      Puan Yükle
                    </button>
                    <button type="button" onClick={() => setMode('spend')} className="py-3.5 rounded-xl bg-orange-500 text-white font-bold hover:bg-orange-600">
                      Puan Harca
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-3">
                    {mode === 'earn' && (
                      <p className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        💡 Müşterinizin ödeme tipine göre puan verin, nakit akışını koruyun!
                      </p>
                    )}
                    {mode === 'earn' && (
                      <div className="grid grid-cols-2 gap-2">
                        {(['cash', 'card'] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setPayment(p)}
                            className={`py-2.5 rounded-xl border-2 text-sm font-bold ${payment === p ? 'border-primary-500 bg-primary-50 text-primary-800' : 'border-gray-200 text-gray-600'}`}
                          >
                            {p === 'cash' ? 'Nakit' : 'Kart'} (%{state.rates[p]})
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))}
                        placeholder={mode === 'earn' ? 'Alışveriş tutarı (TL)' : 'Harcanacak puan'}
                        aria-label={mode === 'earn' ? 'Alışveriş tutarı' : 'Harcanacak puan'}
                        className="flex-1 min-w-0 px-3 py-3 rounded-xl border-2 border-gray-200 focus:border-primary-500 text-lg font-semibold"
                      />
                      <button type="button" onClick={randomize} className="px-3 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold flex items-center gap-1 hover:bg-gray-200">
                        <Shuffle className="w-4 h-4" /> Rastgele
                      </button>
                    </div>
                    {mode === 'earn' && previewPoints > 0 && (
                      <p className="text-sm text-emerald-700 font-semibold">Yüklenecek puan: {formatPoints(previewPoints)}</p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => { setMode('idle'); setAmount(''); }} className="py-3 rounded-xl border-2 border-gray-200 font-bold text-gray-600">
                        Vazgeç
                      </button>
                      <button type="submit" className={`py-3 rounded-xl text-white font-bold ${mode === 'earn' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-orange-500 hover:bg-orange-600'}`}>
                        {mode === 'earn' ? 'Puan Yükle' : 'Puan Harca'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {recentEarns.length > 0 && (
              <section className="bg-white rounded-2xl shadow-lg p-4 border border-gray-100">
                <h2 className="font-bold text-gray-800 flex items-center gap-2 mb-3">
                  <History className="w-5 h-5 text-primary-700" />
                  Son Puan Yüklemeleri
                </h2>
                <ul className="space-y-2">
                  {recentEarns.map((tx) => {
                    const cancelled = tx.status === 'cancelled';
                    const secs = Math.max(0, Math.floor((tx.createdAt + CANCEL_WINDOW_MS - now) / 1000));
                    return (
                      <li key={tx.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-gray-50 border border-gray-100">
                        <div>
                          <p className={`font-bold text-sm ${cancelled ? 'line-through text-gray-400' : 'text-emerald-700'}`}>
                            +{formatPoints(tx.points)} puan <span className="font-normal text-gray-500">({formatPoints(tx.amount)} TL)</span>
                          </p>
                          <p className="text-xs text-gray-500">{formatTime(tx.createdAt)}</p>
                        </div>
                        {cancelled ? (
                          <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-700 text-xs font-bold">İptal Edildi</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCancel(tx.id, tx.points)}
                            className="flex items-center gap-1 px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700"
                          >
                            <RotateCcw className="w-4 h-4" />
                            İptal Et ({Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')})
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        )}

        {tab === 'musteriler' &&
          (state.loggedIn ? (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex items-center justify-between">
              <div>
                <p className="font-bold text-gray-900">{formatPhone(state.customerPhone)}</p>
                <p className="text-xs text-gray-500">Toplam kazanılan: {formatPoints(earned)} puan</p>
              </div>
              <div className="text-right">
                <p className="font-extrabold text-primary-700">{formatPoints(state.balance)}</p>
                <button type="button" onClick={() => selectCustomer(state.requests[0]?.id ?? null)} className="text-xs font-semibold text-primary-700 underline">
                  İşlem Yap
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-gray-500 bg-white rounded-2xl p-6 text-center border border-gray-100">Henüz müşteri yok.</p>
          ))}

        {tab === 'gecmis' &&
          (state.transactions.length === 0 ? (
            <p className="text-sm text-gray-500 bg-white rounded-2xl p-6 text-center border border-gray-100">Henüz işlem yok.</p>
          ) : (
            <ul className="space-y-2">
              {state.transactions.map((tx) => (
                <li key={tx.id} className="bg-white rounded-xl p-3 border border-gray-100 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-gray-900">{formatPhone(state.customerPhone)}</p>
                    <p className="text-xs text-gray-400">
                      {formatTime(tx.createdAt)}
                      {tx.paymentType && ` • ${tx.paymentType === 'cash' ? 'Nakit' : 'Kart'}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`font-bold ${tx.status === 'cancelled' ? 'line-through text-gray-400' : tx.type === 'earn' ? 'text-emerald-600' : 'text-orange-600'}`}>
                      {tx.type === 'earn' ? '+' : '-'}
                      {formatPoints(tx.points)}
                    </p>
                    {tx.status === 'cancelled' && <span className="text-[11px] font-bold text-red-600">İptal Edildi</span>}
                  </div>
                </li>
              ))}
            </ul>
          ))}

        {tab === 'abonelik' && (
          <div className="space-y-3">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
              <p className="text-xs text-gray-500">Durum</p>
              <p className="font-bold text-emerald-700">Başlangıç Paketi Aktif</p>
              <p className="text-sm text-gray-600 mt-1">750 TL QR &amp; NFC kasa afişi ile ilk 100 müşteriye kadar ücretsiz.</p>
            </div>
            <div className="bg-white rounded-2xl shadow-sm border border-amber-200 p-4">
              <p className="text-xs text-gray-500">Esnaf Yıllık Kurumsal Paket</p>
              <p className="text-2xl font-extrabold text-amber-600">5.900 TL + KDV</p>
              <p className="text-xs text-gray-500">Aylık yaklaşık 492 TL + KDV'ye denk gelir</p>
            </div>
          </div>
        )}

        {tab === 'profilim' && (
          <div className="space-y-3">
            <form onSubmit={saveRates} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 space-y-3">
              <p className="font-bold text-gray-800 flex items-center gap-2">
                <Percent className="w-4 h-4 text-primary-700" /> Puan Oranları
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['cash', 'card'] as const).map((p) => (
                  <label key={p} className="text-xs font-semibold text-gray-600">
                    {p === 'cash' ? 'Nakit (%)' : 'Kart (%)'}
                    <input
                      type="number"
                      min={1}
                      max={25}
                      value={rateForm[p]}
                      onChange={(e) => setRateForm((f) => ({ ...f, [p]: e.target.value }))}
                      className="mt-1 w-full px-3 py-2.5 rounded-lg border border-gray-200 text-base"
                    />
                  </label>
                ))}
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-primary-600 text-white font-bold hover:bg-primary-700">
                Oranları Kaydet
              </button>
            </form>

            <form onSubmit={publishCampaign} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 space-y-2">
              <p className="font-bold text-gray-800 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-primary-700" /> Kampanya / Duyuru Oluştur
              </p>
              <input
                value={campaign.title}
                onChange={(e) => setCampaign((c) => ({ ...c, title: e.target.value }))}
                placeholder="Başlık (örn. Bugün 2. kahve %50)"
                aria-label="Kampanya başlığı"
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm"
              />
              <textarea
                value={campaign.body}
                onChange={(e) => setCampaign((c) => ({ ...c, body: e.target.value }))}
                placeholder="Açıklama"
                aria-label="Kampanya açıklaması"
                rows={2}
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm"
              />
              <button type="submit" className="w-full py-2.5 rounded-xl bg-secondary-500 text-primary-900 font-bold hover:bg-secondary-600">
                Müşterilere Gönder
              </button>
            </form>
          </div>
        )}
      </main>

      <nav className="bg-primary-700 flex">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex-1 py-2.5 flex flex-col items-center gap-0.5 relative transition ${tab === id ? 'text-secondary-300' : 'text-primary-100/75 hover:text-white'}`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-medium">{label}</span>
            {id === 'islem' && state.requests.length > 0 && (
              <span className="absolute top-1 right-1/4 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                {state.requests.length}
              </span>
            )}
          </button>
        ))}
      </nav>
    </div>
  );
}

