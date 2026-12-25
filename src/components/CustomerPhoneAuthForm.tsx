import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getPostLoginRedirect } from '../lib/authRedirect';
import { Phone, AlertCircle, Loader2, ShieldCheck, FileText, Shield } from 'lucide-react';
import { LegalModal } from './LegalModal';
import { KVKKContent, MusteriKosullariContent } from './LegalTexts';
import { useAuth } from '../auth/AuthContext';
import { toast } from '../lib/toast';
import {
  PHONE_LENGTH,
  normalizePhoneInput,
  validatePhone,
} from '../lib/validation';

const CONSENT_REQUIRED_MESSAGE = 'Devam etmek için sözleşme ve KVKK onay kutucuğunu işaretlemelisiniz.';

type LegalDoc = 'terms' | 'kvkk' | 'consent';

const LEGAL_DOCS: Record<LegalDoc, { title: string; icon: React.ReactNode; content: React.ReactNode }> = {
  terms: {
    title: 'Müşteri Üyelik ve Hizmet Koşulları',
    icon: <FileText className="w-4 h-4 text-primary-700" />,
    content: <MusteriKosullariContent />,
  },
  consent: { title: 'Açık Rıza', icon: <ShieldCheck />, content: <p>Telefon numaramın, işletme bazlı ziyaret ve ödül kayıtlarımın ve cihazıma atanan rastgele kimliğin ziyaret haklarımı hesaplamak, tekrar kayıtları sınırlamak ve ödüllerimi kullandırmak amacıyla işlenmesine açık rıza veriyorum. Konum bilgim alınmaz. Rızamı geri çekmek için aydınlatma metnindeki iletişim kanallarını kullanabilirim.</p> },
  kvkk: {
    title: 'KVKK Aydınlatma Metni',
    icon: <Shield className="w-4 h-4 text-primary-700" />,
    content: <KVKKContent />,
  },
};

/** Yasal metni aynı sayfadaki modalda açan, mobilde rahat dokunulabilen bağlantı. */
function LegalLink({ onOpen, children }: { onOpen: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen();
      }}
      className="inline py-1 -my-1 font-semibold text-primary-700 [.dark_&]:text-secondary-400 underline decoration-2 decoration-primary-300 [.dark_&]:decoration-secondary-500/60 underline-offset-4 rounded-sm hover:text-primary-800 [.dark_&]:hover:text-secondary-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
    >
      {children}
    </button>
  );
}

/**
 * Müşteri için tek ekranlık giriş / kayıt formu.
 *
 * Yalnızca "Telefon Numarası" istenir. Şifre, SMS kodu veya
 * e-posta hiçbir aşamada sorulmaz: numara kayıtlıysa müşteri tanınır,
 * değilse saniyesinde yeni hesap açılır.
 */
export function CustomerPhoneAuthForm({onScanLogin}:{onScanLogin?:()=>void} = {}) {
  const { signInCustomerWithPhone } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<LegalDoc | null>(null);
  const closeDoc = useCallback(() => setOpenDoc(null), []);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /** true: kayıtlı üye (onay yok), false: yeni numara (onay zorunlu), null: bilinmiyor */
  const [registered, setRegistered] = useState<boolean | null>(null);
  const needsConsent = Boolean(onScanLogin) || registered !== true;

  const checkRegistered = useCallback(async (value: string): Promise<boolean | null> => {
    try {
      const { data, error } = await supabase.rpc('musteri_telefon_kayitli_mi', { p_phone: value });
      return error || typeof data !== 'boolean' ? null : data;
    } catch {
      return null;
    }
  }, []);

  // Numara tamamlandığında kayıt durumunu kontrol et
  useEffect(() => {
    setRegistered(null);
    if (!validatePhone(phone).valid) return;
    let cancelled = false;
    void checkRegistered(normalizePhoneInput(phone)).then((value) => {
      if (!cancelled) setRegistered(value);
    });
    return () => {
      cancelled = true;
    };
  }, [phone, checkRegistered]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const phoneResult = validatePhone(phone);
    setPhoneError(phoneResult.valid ? null : phoneResult.message ?? null);
    if (!phoneResult.valid) return;

    setLoading(true);
    let isRegistered = registered;
    if (isRegistered === null) {
      isRegistered = await checkRegistered(normalizePhoneInput(phone));
      setRegistered(isRegistered);
    }

    if ((onScanLogin || isRegistered !== true) && !consent) {
      setLoading(false);
      setConsentError(CONSENT_REQUIRED_MESSAGE);
      toast.error(CONSENT_REQUIRED_MESSAGE);
      return;
    }
    setConsentError(null);

    const result = await signInCustomerWithPhone(normalizePhoneInput(phone), consent);
    setLoading(false);

    if (result.consentRequired) {
      setRegistered(false);
      setConsentError(CONSENT_REQUIRED_MESSAGE);
      toast.error(CONSENT_REQUIRED_MESSAGE);
      return;
    }
    if (result.error) {
      setError(result.error);
      return;
    }

    toast.success(
      result.isNew ? 'Hoş geldiniz!' : 'Tekrar hoş geldiniz!',
      result.isNew ? 'Hesabınız oluşturuldu' : result.fullName || undefined
    );
    if (onScanLogin) return onScanLogin();
    navigate(getPostLoginRedirect(searchParams.get('redirect')), { replace: true });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-red-700">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <span className="text-sm">{error}</span>
        </div>
      )}

      <div>
        <label htmlFor="customer-phone" className="block text-sm font-semibold text-gray-800 mb-2">
          Telefon Numarası
        </label>
        <div className="relative">
          <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            id="customer-phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            maxLength={PHONE_LENGTH}
            value={phone}
            onChange={(e) => {
              setPhone(normalizePhoneInput(e.target.value));
              setPhoneError(null);
            }}
            className={`w-full pl-12 pr-4 py-3.5 rounded-xl border-2 bg-white text-gray-900 text-base tracking-wide transition-all focus:ring-2 ${
              phoneError ? 'border-red-400 focus:ring-red-300' : 'border-gray-200 focus:border-primary-500 focus:ring-primary-200'
            }`}
            placeholder="05XX XXX XX XX"
          />
        </div>
        {phoneError && <p className="text-xs text-red-600 mt-1.5 font-semibold">{phoneError}</p>}
      </div>

      {needsConsent && (
      <div>
        <label
          htmlFor="customer-legal-consent"
          className={`flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors bg-gray-50 [.dark_&]:bg-slate-800/70 ${
            consentError
              ? 'border-red-400 [.dark_&]:border-red-500/70'
              : consent
                ? 'border-primary-500 [.dark_&]:border-emerald-500/60'
                : 'border-gray-200 [.dark_&]:border-slate-700'
          }`}
        >
          <input
            id="customer-legal-consent"
            type="checkbox"
            required
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              if (e.target.checked) setConsentError(null);
            }}
            aria-invalid={Boolean(consentError)}
            aria-describedby={consentError ? 'customer-legal-consent-error' : undefined}
            className="mt-0.5 w-6 h-6 flex-shrink-0 rounded-md border-gray-300 accent-primary-600 cursor-pointer"
          />
          <span className="text-sm text-gray-700 [.dark_&]:text-slate-300 leading-relaxed">
            {onScanLogin && <> <LegalLink onOpen={() => setOpenDoc('consent')}>Açık Rıza</LegalLink> metnini kabul ediyorum.</>}
            Kayıt olarak{' '}
            <LegalLink onOpen={() => setOpenDoc('terms')}>Kullanım Koşulları</LegalLink>'nı ve{' '}
            <LegalLink onOpen={() => setOpenDoc('kvkk')}>KVKK Aydınlatma Metni</LegalLink>'ni okudum ve onaylıyorum.
          </span>
        </label>
        {consentError && (
          <p
            id="customer-legal-consent-error"
            role="alert"
            className="text-xs text-red-600 [.dark_&]:text-red-400 mt-1.5 font-semibold"
          >
            {consentError}
          </p>
        )}
      </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-primary-600 text-white py-4 rounded-xl font-bold text-base hover:bg-primary-700 transition-colors shadow-lg disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {loading ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin" />
            Giriş yapılıyor...
          </>
        ) : (
          'Kayıt Ol / Giriş Yap'
        )}
      </button>

      <p className="flex items-start gap-2 text-xs text-gray-500 leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-primary-600 flex-shrink-0 mt-0.5" />
        Şifre veya SMS kodu gerekmez. Numaranız kayıtlıysa hesabınız açılır, değilse saniyeler içinde
        yeni hesabınız oluşturulur.
      </p>

      <LegalModal
        open={openDoc !== null}
        title={openDoc ? LEGAL_DOCS[openDoc].title : ''}
        icon={openDoc ? LEGAL_DOCS[openDoc].icon : null}
        onClose={closeDoc}
      >
        {openDoc && LEGAL_DOCS[openDoc].content}
      </LegalModal>
    </form>
  );
}
