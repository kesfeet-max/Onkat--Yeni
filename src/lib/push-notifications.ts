import { supabase } from './supabase';

// VAPID Public Key - Web Push sunucu push için gerekli
// Bu key ile tarayıcı PushManager.subscribe() yaparak endpoint oluşturur
// Sunucu tarafındaki Edge Function aynı key pair'in private kısmıyla imzalar
const VAPID_PUBLIC_KEY = 'BIxuUF2hX4othdNdGzQ1tq5UMUuaIDE7lIiLUtELBqkR0qVipkEPlL8YM442ilG-TsSgCwJeCTvvFoFUauMHApE';

/**
 * Tarayıcı bildirim desteğini kontrol et
 */
export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
}

/**
 * Mevcut bildirim izin durumunu döndür
 */
export function getNotificationPermission(): NotificationPermission {
  if (!('Notification' in window)) return 'denied';
  return Notification.permission;
}

/**
 * Bildirim izni iste
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!('Notification' in window)) return 'denied';
  
  const permission = await Notification.requestPermission();
  return permission;
}

/**
 * Service Worker'ı kaydet ve push subscription oluştur
 */
export async function subscribeToPush(): Promise<PushSubscription | null> {
  try {
    if (!isPushSupported()) return null;

    const permission = await requestNotificationPermission();
    if (permission !== 'granted') return null;

    const registration = await navigator.serviceWorker.ready;
    
    // Mevcut subscription varsa döndür
    let subscription = await registration.pushManager.getSubscription();
    
    if (!subscription && VAPID_PUBLIC_KEY) {
      // Yeni subscription oluştur (VAPID key varsa)
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }

    return subscription;
  } catch (error) {
    console.warn('Push subscription hatası:', error);
    return null;
  }
}

/** iPhone / iPad (iPadOS masaüstü modu dahil) mı? */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Uygulama ana ekrandan (PWA) mı açıldı? */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;
}

/**
 * Bildirim izni ister, VAPID ile push aboneliği oluşturur ve sunucuya kaydeder.
 * Kullanıcı dokunuşu içinde çağrılmalıdır (iOS zorunluluğu).
 */
export async function enablePush(): Promise<{ ok: boolean; error?: string }> {
  if (!isPushSupported()) {
    return {
      ok: false,
      error: isIos() && !isStandalone()
        ? "iPhone'da bildirim için önce Paylaş > Ana Ekrana Ekle yapın ve uygulamayı ana ekrandan açın."
        : 'Tarayıcınız bildirimleri desteklemiyor.',
    };
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { ok: false, error: 'Bildirim izni verilmedi. Tarayıcı / telefon ayarlarından izin verebilirsiniz.' };
    }
    if (!navigator.serviceWorker.controller) {
      await navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
    const saved = await saveSubscriptionToServer(subscription);
    if (!saved) return { ok: false, error: 'Bildirim aboneliği kaydedilemedi. Lütfen tekrar deneyin.' };
    return { ok: true };
  } catch (err) {
    console.warn('Push subscription hatası:', err);
    return { ok: false, error: 'Bildirim ayarlanırken hata oluştu.' };
  }
}

/**
 * Push subscription'ı Supabase'e kaydet
 */
export async function saveSubscriptionToServer(subscription: PushSubscription): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('push_abonelik_kaydet', {
      p_subscription: JSON.stringify(subscription.toJSON()),
      p_endpoint: subscription.endpoint,
    });
    
    return !error && (data as any)?.success;
  } catch {
    return false;
  }
}

// sendLocalNotification KALDIRILDI
// Client-side showNotification tarayıcıda "URL kopyalamak için dokunun" davranışını tetikler.
// Tüm push bildirimleri yalnızca sunucu tarafından (Edge Function push-send) gönderilmelidir.

/**
 * Tüm aktif müşterilere kampanya bildirimi gönder
 * (Esnaf panelinden kampanya oluşturulduğunda çağrılır)
 * Gerçek Web Push: Supabase Edge Function 'push-send' üzerinden VAPID imzalı HTTP push
 * 
 * Kullanım: supabase.functions.invoke ile resmi SDK çağrısı
 * Auth token otomatik eklenir, URL doğru oluşturulur
 */
export async function triggerCampaignNotification(campaignTitle: string, campaignId: string, storeName: string): Promise<{ sent: number; failed: number; total: number } | null> {
  try {
    // Sunucu tarafı gerçek Web Push gönderimi (Edge Function)
    // Local showNotification KULLANILMIYOR — tarayıcının "URL kopyala" davranışını tetikler
    // Gerçek push bildirimi yalnızca sunucudan VAPID imzalı WebPush ile gönderilmeli
    //
    // supabase.functions.invoke otomatik olarak:
    // - Authorization header ekler (mevcut session token)
    // - Doğru Edge Function URL'sini oluşturur
    // - CORS ve content-type ayarlarını yapar
    const { data, error } = await supabase.functions.invoke('push-send', {
      body: {
        campaign_id: campaignId,
        title: `🎉 ${storeName} - Yeni Kampanya!`,
        message: campaignTitle,
      },
    });

    if (error) {
      console.warn('[Push] Edge Function hatası:', error.message);
      // Edge Function deploy edilmemişse veya erişilemezse
      // Kullanıcıya sessizce devam et, konsola log yaz
      console.warn('[Push] Edge Function "push-send" erişilemedi. Deploy edilmiş olduğundan emin olun.');
      return null;
    }

    if (data) {
      console.log('[Push] Sunucu push sonucu:', data);
      return {
        sent: data.sent || 0,
        failed: data.failed || 0,
        total: data.total || 0,
      };
    }

    return null;
  } catch (error) {
    console.warn('[Push] Kampanya push tetikleme hatası:', error);
    return null;
  }
}

/**
 * Base64 URL string'i Uint8Array'e çevir (VAPID key için)
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}