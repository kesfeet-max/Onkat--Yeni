import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loader2, CheckCircle2, AlertCircle, Clock, Store } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { BrandLogo } from '../components/BrandLogo';
import { playSound } from '../lib/soundService';
import { clearPostLoginRedirect, savePostLoginRedirect } from '../lib/authRedirect';
import {
  createPointRequest,
  getPointRequestStatus,
  notifyPointRequestPush,
  POINT_REQUEST_POLL_MS,
  type PointRequestStatus,
} from '../lib/pointRequests';

type ViewState =
  | { kind: 'sending' }
  | { kind: 'waiting'; storeName: string; requestId: string }
  | { kind: 'done'; result: PointRequestStatus }
  | { kind: 'expired'; storeName: string }
  | { kind: 'error'; message: string };

/** Kasa QR / NFC ile açılan sayfa: müşteri adına işletmeye puan talebi gönderir ve sonucu canlı izler. */
export function CheckinPage() {
  const { code = '' } = useParams();
  const { user, userRole, loading } = useAuth();
  const navigate = useNavigate();
  const [view, setView] = useState<ViewState>({ kind: 'sending' });
  const sentRef = useRef(false);
  const checkinPath = `/checkin/${code}`;

  useEffect(() => {
    if (loading) return;
    if (!user) {
      savePostLoginRedirect(checkinPath);
      navigate(`/giris?role=customer&redirect=${encodeURIComponent(checkinPath)}`, { replace: true });
      return;
    }
    if (sentRef.current) return;
    sentRef.current = true;
    clearPostLoginRedirect();

    if (userRole && userRole !== 'customer') {
      setView({ kind: 'error', message: 'Puan talebi yalnızca müşteri hesabıyla gönderilebilir.' });
      return;
    }

    void createPointRequest(code).then((res) => {
      if (res.success) {
        notifyPointRequestPush('point_request', res.data.requestId);
        setView({ kind: 'waiting', storeName: res.data.storeName, requestId: res.data.requestId });
      }
      else setView({ kind: 'error', message: res.error });
    });
  }, [loading, user, userRole, code, checkinPath, navigate]);

  const requestId = view.kind === 'waiting' ? view.requestId : null;
  const storeName = view.kind === 'waiting' ? view.storeName : '';

  useEffect(() => {
    if (!requestId) return;
    const timer = window.setInterval(async () => {
      const res = await getPointRequestStatus(requestId);
      if (!res.success) return;
      if (res.data.status === 'completed') {
        playSound('success');
        setView({ kind: 'done', result: res.data });
      }
      else if (res.data.status === 'expired') setView({ kind: 'expired', storeName });
    }, POINT_REQUEST_POLL_MS);
    return () => window.clearInterval(timer);
  }, [requestId, storeName]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-600 via-primary-700 to-primary-800 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 sm:p-8 text-center">
        <div className="flex justify-center mb-6">
          <BrandLogo to="/" size="md" />
        </div>

        {view.kind === 'sending' && (
          <div className="py-6">
            <Loader2 className="w-10 h-10 animate-spin text-primary-600 mx-auto" />
            <p className="mt-4 text-gray-600 font-medium">Puan talebiniz gönderiliyor...</p>
          </div>
        )}

        {view.kind === 'waiting' && (
          <div className="py-2">
            <div className="relative w-24 h-24 mx-auto mb-5">
              <span className="absolute inset-0 rounded-full bg-secondary-400/30 animate-ping" />
              <div className="relative w-24 h-24 rounded-full bg-primary-50 border-4 border-secondary-400 flex items-center justify-center">
                <Store className="w-10 h-10 text-primary-700" />
              </div>
            </div>
            <p className="text-lg font-bold text-gray-900 leading-snug">
              Talebiniz {view.storeName} kasasına iletildi.
            </p>
            <p className="mt-2 text-sm text-gray-600">Kasiyer işlemi tamamladığında ekranınız güncellenecektir.</p>
            <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-50 text-amber-800 text-sm font-semibold">
              <Loader2 className="w-4 h-4 animate-spin" />
              Kasiyer onayı bekleniyor
            </div>
          </div>
        )}

        {view.kind === 'done' && (
          <div className="py-2">
            <CheckCircle2 className="w-16 h-16 text-primary-600 mx-auto mb-4" />
            <p className="text-xl font-bold text-gray-900">İşlem Tamamlandı!</p>
            <p className="mt-1 text-sm text-gray-500">{view.result.store_name}</p>
            {view.result.points_earned != null && view.result.points_earned >= 0 ? (
              <p className="mt-4 text-3xl font-extrabold text-secondary-600">+{view.result.points_earned} puan</p>
            ) : (
              <p className="mt-4 text-2xl font-extrabold text-primary-700">
                {Math.abs(view.result.points_earned ?? 0)} puan harcandı
              </p>
            )}
            {view.result.purchase_amount != null && (
              <p className="mt-1 text-sm text-gray-600">Alışveriş tutarı: {view.result.purchase_amount} TL</p>
            )}
            <p className="mt-4 text-sm font-semibold text-gray-800">Bu işletmedeki bakiyeniz: {view.result.balance} puan</p>
          </div>
        )}

        {view.kind === 'expired' && (
          <div className="py-2">
            <Clock className="w-14 h-14 text-amber-500 mx-auto mb-4" />
            <p className="text-lg font-bold text-gray-900">Talebin süresi doldu</p>
            <p className="mt-2 text-sm text-gray-600">
              {view.storeName} kasası 15 dakika içinde işlem yapmadı. Kasadaki kodu yeniden okutabilirsiniz.
            </p>
          </div>
        )}

        {view.kind === 'error' && (
          <div className="py-2">
            <AlertCircle className="w-14 h-14 text-red-500 mx-auto mb-4" />
            <p className="text-base font-semibold text-gray-900">{view.message}</p>
          </div>
        )}

        {view.kind !== 'sending' && view.kind !== 'waiting' && (
          <Link
            to="/panel"
            className="mt-6 block w-full bg-primary-600 text-white py-3.5 rounded-xl font-bold hover:bg-primary-700 transition-colors"
          >
            Panelime Git
          </Link>
        )}
      </div>
    </div>
  );
}
