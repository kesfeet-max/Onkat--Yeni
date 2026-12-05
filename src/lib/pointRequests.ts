import { supabase } from './supabase';

/** Kasa QR / NFC ile gelen bekleyen puan talebi. */
export interface PointRequest {
  id: string;
  customer_phone: string;
  created_at: string;
}

export interface PointRequestStatus {
  status: 'pending' | 'completed' | 'expired';
  store_name: string;
  purchase_amount: number | null;
  points_earned: number | null;
  balance: number;
}

type RpcResult<T> = { success: true; data: T } | { success: false; error: string };

/** Talep yenileme aralığı (ms) — işlem sayfası ile müşteri ekranı arasındaki canlı bağlantı. */
export const POINT_REQUEST_POLL_MS = 2000;

async function callRpc<T>(name: string, params: Record<string, unknown>, pick: (r: any) => T): Promise<RpcResult<T>> {
  try {
    const { data, error } = await supabase.rpc(name, params);
    if (error) return { success: false, error: error.message };
    const r = data as any;
    if (!r?.success) return { success: false, error: r?.error || 'İşlem başarısız' };
    return { success: true, data: pick(r) };
  } catch {
    return { success: false, error: 'Bağlantı hatası. Lütfen tekrar deneyin.' };
  }
}

export function createPointRequest(businessCode: string) {
  return callRpc('musteri_puan_talebi_olustur', { p_business_code: businessCode }, (r) => ({
    requestId: String(r.request_id),
    storeName: String(r.store_name || ''),
  }));
}

export function getPointRequestStatus(requestId: string) {
  return callRpc<PointRequestStatus>('musteri_puan_talebi_durumu', { p_request_id: requestId }, (r) => ({
    status: r.status,
    store_name: r.store_name || '',
    purchase_amount: r.purchase_amount == null ? null : Number(r.purchase_amount),
    points_earned: r.points_earned == null ? null : Number(r.points_earned),
    balance: Number(r.balance) || 0,
  }));
}

export function listPendingPointRequests() {
  return callRpc<PointRequest[]>('esnaf_bekleyen_puan_talepleri', {}, (r) => (r.requests || []) as PointRequest[]);
}

export function completePointRequest(requestId: string, purchaseAmount: number | null, points: number) {
  return callRpc('esnaf_puan_talebi_tamamla', {
    p_request_id: requestId,
    p_purchase_amount: purchaseAmount,
    p_points: points,
  }, () => true);
}

/** Arka plan push bildirimini tetikler (uygulama kapalıyken karşı tarafa bildirim düşer). */
export function notifyPointRequestPush(type: 'point_request' | 'point_request_completed', requestId: string) {
  void supabase.functions
    .invoke('push-send', { body: { type, request_id: requestId } })
    .catch(() => undefined);
}
