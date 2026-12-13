/**
 * /demo sayfasının tamamen tarayıcı hafızasında tutulan durumu.
 * Hiçbir veri sunucuya / veritabanına yazılmaz; sayfa yenilenince sıfırlanır.
 */
export const DEMO_STORE = {
  name: 'Bi Kahve',
  code: 'ONK-961816',
  link: 'https://onkati.com/checkin/ONK-961816',
} as const;

export const DEMO_PHONE = '05111111111';
export const CANCEL_WINDOW_MS = 5 * 60 * 1000;

export type DemoStage = 'idle' | 'scanning' | 'connecting' | 'notified' | 'sending' | 'waiting' | 'done';
export type PaymentType = 'cash' | 'card';

export interface DemoTransaction {
  id: string;
  type: 'earn' | 'spend';
  amount: number;
  points: number;
  paymentType: PaymentType | null;
  status: 'completed' | 'cancelled';
  createdAt: number;
  cancelledAt?: number;
}

export interface DemoRequest {
  id: string;
  phone: string;
  createdAt: number;
}

export interface DemoAnnouncement {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
}

export interface DemoState {
  stage: DemoStage;
  loggedIn: boolean;
  customerPhone: string;
  consentAt: number | null;
  balance: number;
  transactions: DemoTransaction[];
  requests: DemoRequest[];
  rates: Record<PaymentType, number>;
  lastResult: DemoTransaction | null;
  announcements: DemoAnnouncement[];
}

export type DemoAction =
  | { type: 'START_SCAN' }
  | { type: 'SET_STAGE'; stage: DemoStage }
  | { type: 'SUBMIT_REQUEST'; phone: string }
  | { type: 'REQUEST_SENT' }
  | { type: 'SKIP_INTRO' }
  | { type: 'APPLY_TRANSACTION'; tx: DemoTransaction; requestId: string | null }
  | { type: 'CANCEL_TRANSACTION'; id: string }
  | { type: 'SET_RATES'; rates: Record<PaymentType, number> }
  | { type: 'ADD_ANNOUNCEMENT'; title: string; body: string }
  | { type: 'READ_ANNOUNCEMENTS' }
  | { type: 'RESET' };

let sequence = 0;
export const demoId = (prefix: string) => `${prefix}-${Date.now()}-${++sequence}`;

export const round2 = (value: number) => Math.round(value * 100) / 100;

export function createInitialState(): DemoState {
  return {
    stage: 'idle',
    loggedIn: false,
    customerPhone: DEMO_PHONE,
    consentAt: null,
    balance: 0,
    transactions: [],
    requests: [],
    rates: { cash: 7, card: 5 },
    lastResult: null,
    announcements: [
      {
        id: 'ann-welcome',
        title: 'Bi Kahve: Hoş geldin!',
        body: 'Alışverişlerinden kazandığın puanlar anında hesabına yüklenir. Her 10. kahve bizden!',
        createdAt: Date.now() - 60 * 60 * 1000,
        read: false,
      },
    ],
  };
}

export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case 'START_SCAN':
      if (['scanning', 'connecting', 'sending'].includes(state.stage)) return state;
      return { ...state, stage: 'scanning' };

    case 'SET_STAGE':
      return { ...state, stage: action.stage };

    case 'SUBMIT_REQUEST':
      return { ...state, stage: 'sending', customerPhone: action.phone, consentAt: state.consentAt ?? Date.now() };

    case 'REQUEST_SENT':
      return {
        ...state,
        stage: 'waiting',
        loggedIn: true,
        consentAt: state.consentAt ?? Date.now(),
        lastResult: null,
        requests:
          state.requests.length > 0
            ? state.requests
            : [{ id: demoId('req'), phone: state.customerPhone, createdAt: Date.now() }],
      };

    case 'SKIP_INTRO':
      return { ...state, stage: 'idle', loggedIn: true, consentAt: state.consentAt ?? Date.now() };

    case 'APPLY_TRANSACTION': {
      const delta = action.tx.type === 'earn' ? action.tx.points : -action.tx.points;
      return {
        ...state,
        balance: round2(Math.max(0, state.balance + delta)),
        transactions: [action.tx, ...state.transactions],
        requests: action.requestId ? state.requests.filter((r) => r.id !== action.requestId) : state.requests,
        stage: action.requestId ? 'done' : state.stage,
        lastResult: action.tx,
      };
    }

    case 'CANCEL_TRANSACTION': {
      const tx = state.transactions.find((t) => t.id === action.id);
      if (!tx || tx.type !== 'earn' || tx.status !== 'completed') return state;
      if (Date.now() - tx.createdAt > CANCEL_WINDOW_MS) return state;
      const cancelled: DemoTransaction = { ...tx, status: 'cancelled', cancelledAt: Date.now() };
      return {
        ...state,
        balance: round2(Math.max(0, state.balance - tx.points)),
        transactions: state.transactions.map((t) => (t.id === tx.id ? cancelled : t)),
        lastResult: cancelled,
      };
    }

    case 'SET_RATES':
      return { ...state, rates: action.rates };

    case 'ADD_ANNOUNCEMENT':
      return {
        ...state,
        announcements: [
          { id: demoId('ann'), title: action.title, body: action.body, createdAt: Date.now(), read: false },
          ...state.announcements,
        ],
      };

    case 'READ_ANNOUNCEMENTS':
      return { ...state, announcements: state.announcements.map((a) => ({ ...a, read: true })) };

    case 'RESET':
      return createInitialState();

    default:
      return state;
  }
}

export function formatPhone(phone: string): string {
  return phone.length === 11 ? `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7, 9)} ${phone.slice(9)}` : phone;
}

export function formatPoints(value: number): string {
  return value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
