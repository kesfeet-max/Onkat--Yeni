import { useSyncExternalStore } from 'react';

/**
 * Esnaf ve müşteri ekranlarında ortak kullanılan bildirim sesi servisi.
 * - Tercih localStorage'da saklanır; sayfa/sekme değişiminde kapanmaz.
 * - iOS Safari autoplay engeli için ses motoru kullanıcı dokunuşuyla
 *   (sessiz tampon çalınarak) uyandırılır ve her dokunuşta gerekirse yeniden açılır.
 */
const STORAGE_KEY = 'onkati_sound_enabled';

export type SoundKind = 'request' | 'success' | 'notification';

const TONES: Record<SoundKind, number[]> = {
  request: [880, 1320, 880, 1320],
  success: [660, 990, 1320],
  notification: [988, 1319],
};

let ctx: AudioContext | null = null;
let enabled = readPreference();
const listeners = new Set<() => void>();

function readPreference(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function setEnabled(value: boolean) {
  enabled = value;
  try {
    localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    /* depolama kapalıysa yalnızca bu oturumda geçerli */
  }
  listeners.forEach((fn) => fn());
}

function getContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

/** Ses motorunu açar ve iOS için kısa sessiz bir tampon çalar. */
async function unlock(): Promise<boolean> {
  const c = getContext();
  if (!c) return false;
  try {
    if (c.state !== 'running') await c.resume();
    const buffer = c.createBuffer(1, 1, 22050);
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.connect(c.destination);
    source.start(0);
  } catch {
    return false;
  }
  return c.state === 'running';
}

export async function enableSound(): Promise<boolean> {
  const ok = await unlock();
  setEnabled(true);
  playSound('success');
  return ok;
}

export function disableSound() {
  setEnabled(false);
}

export function isSoundEnabled() {
  return enabled;
}

export function playSound(kind: SoundKind) {
  if (!enabled) return;
  const c = getContext();
  if (!c) return;
  const start = () => {
    const now = c.currentTime;
    TONES[kind].forEach((freq, i) => {
      const offset = i * 0.2;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.45, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
      osc.connect(gain).connect(c.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
    });
  };
  if (c.state === 'running') start();
  else void c.resume().then(start).catch(() => undefined);
}

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => enabled,
    () => false
  );
}

// Ses açıksa: iOS'un askıya aldığı ses motorunu her kullanıcı dokunuşunda ve sayfa geri geldiğinde yeniden aç.
if (typeof window !== 'undefined') {
  const revive = () => {
    if (enabled && (!ctx || ctx.state !== 'running')) void unlock();
  };
  ['pointerdown', 'touchend', 'keydown'].forEach((evt) =>
    window.addEventListener(evt, revive, { passive: true, capture: true })
  );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') revive();
  });
}
