import { useEffect, useState } from 'react';
import { Bell, BellRing, Loader2, Share, Volume2, VolumeX } from 'lucide-react';
import { disableSound, enableSound, useSoundEnabled } from '../lib/soundService';
import { enablePush, getNotificationPermission, isIos, isStandalone } from '../lib/push-notifications';
import { toast } from '../lib/toast';

/** "Bildirim Sesini Aç" + "Bildirimleri Aktifleştir" butonları ve iPhone ana ekran bilgilendirmesi. */
export function NotificationControls() {
  const soundOn = useSoundEnabled();
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [subscribing, setSubscribing] = useState(false);
  const showIosHint = isIos() && !isStandalone();

  useEffect(() => {
    setPermission(getNotificationPermission());
  }, []);

  const handleSound = async () => {
    if (soundOn) {
      disableSound();
      return;
    }
    const ok = await enableSound();
    if (!ok) toast.error('Ses açılamadı', 'Cihazınızın sessiz modunu kontrol edip tekrar dokunun.');
  };

  const handlePush = async () => {
    setSubscribing(true);
    const res = await enablePush();
    setSubscribing(false);
    setPermission(getNotificationPermission());
    if (res.ok) toast.success('Bildirimler aktif', 'Uygulama kapalıyken de bildirim alacaksınız.');
    else toast.error('Bildirimler açılamadı', res.error);
  };

  const pushActive = permission === 'granted';

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleSound}
          className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
            soundOn ? 'bg-primary-600 text-white hover:bg-primary-700' : 'bg-secondary-500 text-primary-900 hover:bg-secondary-600'
          }`}
        >
          {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          {soundOn ? 'Bildirim Sesi Açık' : 'Bildirim Sesini Aç'}
        </button>
        <button
          type="button"
          onClick={handlePush}
          disabled={subscribing}
          className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold transition disabled:opacity-60 ${
            pushActive
              ? 'bg-primary-50 text-primary-700 border border-primary-200 hover:bg-primary-100'
              : 'bg-primary-600 text-white hover:bg-primary-700'
          }`}
        >
          {subscribing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : pushActive ? (
            <BellRing className="w-4 h-4" />
          ) : (
            <Bell className="w-4 h-4" />
          )}
          {pushActive ? 'Bildirimler Aktif' : 'Bildirimleri Aktifleştir'}
        </button>
      </div>
      {showIosHint && (
        <p className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          <Share className="w-4 h-4 flex-shrink-0 mt-0.5" />
          iPhone'da kapalıyken sesli bildirim almak için Paylaş &gt; Ana Ekrana Ekle yapın.
        </p>
      )}
    </div>
  );
}
