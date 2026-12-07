import type { RecallGrade } from '../../shared/contracts.js';

export type SwissTheme = 'swiss-paper' | 'swiss-ink';
export type PopTheme = SwissTheme;

export interface VerificationRecord {
  id: string;
  topicId: string;
  questionTitle: string;
  betLabel: string;
  confidence: 'high' | 'guess';
  measuredText: string;
  deltaText: string;
  falsifiedAt: string;
  recallText?: string;
  recallGrade?: RecallGrade;
  recallSummary?: string;
}

export interface ShareHashPayload {
  t: string; // topicId
  b?: number; // bet numeric value
  c?: 'high' | 'guess';
  s?: 'duration' | 'primary';
  th?: string;
  q?: string;
}

const STORAGE_KEY = 'zhilab.records.v1';
const THEME_KEY = 'zhios.theme';
const LEGACY_THEME_KEY = 'zhilab.theme';

export function normalizeSwissTheme(raw: unknown): SwissTheme | null {
  if (raw === 'swiss-paper' || raw === 'paper' || raw === 'light' || raw === 'colorblock-pop') {
    return 'swiss-paper';
  }
  if (raw === 'swiss-ink' || raw === 'ink' || raw === 'dark' || raw === 'dark-arcade') {
    return 'swiss-ink';
  }
  return null;
}

export function resolveInitialTheme(): SwissTheme {
  try {
    const qTheme = normalizeSwissTheme(new URLSearchParams(window.location.search).get('theme'));
    if (qTheme) {
      return qTheme;
    }
    const saved =
      normalizeSwissTheme(localStorage.getItem(THEME_KEY)) ??
      normalizeSwissTheme(localStorage.getItem(LEGACY_THEME_KEY));
    if (saved) {
      return saved;
    }
  } catch {
    // Ignore storage or URL parsing errors
  }
  return 'swiss-paper';
}

export function persistTheme(theme: SwissTheme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
    localStorage.setItem(LEGACY_THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function loadVerificationRecords(): VerificationRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveVerificationRecord(rec: VerificationRecord): VerificationRecord[] {
  const all = loadVerificationRecords();
  const prev = all.find((r) => r.topicId === rec.topicId);
  const merged: VerificationRecord = prev
    ? {
        ...prev,
        ...rec,
        recallText: rec.recallText ?? prev.recallText,
        recallGrade: rec.recallGrade ?? prev.recallGrade,
        recallSummary: rec.recallSummary ?? prev.recallSummary
      }
    : rec;
  const rest = all.filter((r) => r.topicId !== rec.topicId);
  const updated = [merged, ...rest].slice(0, 24);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function saveRecallToVerificationRecord(params: {
  topicId: string;
  questionTitle: string;
  betLabel: string;
  confidence: 'high' | 'guess';
  measuredText: string;
  deltaText: string;
  recallText: string;
  recallGrade: RecallGrade;
  recallSummary: string;
}): VerificationRecord[] {
  const all = loadVerificationRecords();
  const prev = all.find((r) => r.topicId === params.topicId);
  const updatedRec: VerificationRecord = prev
    ? {
        ...prev,
        questionTitle: params.questionTitle || prev.questionTitle,
        recallText: params.recallText,
        recallGrade: params.recallGrade,
        recallSummary: params.recallSummary,
        falsifiedAt: new Date().toISOString()
      }
    : {
        id: `${params.topicId}-${Date.now()}`,
        topicId: params.topicId,
        questionTitle: params.questionTitle,
        betLabel: params.betLabel,
        confidence: params.confidence,
        measuredText: params.measuredText,
        deltaText: params.deltaText,
        falsifiedAt: new Date().toISOString(),
        recallText: params.recallText,
        recallGrade: params.recallGrade,
        recallSummary: params.recallSummary
      };
  const rest = all.filter((r) => r.topicId !== params.topicId);
  const next = [updatedRec, ...rest].slice(0, 24);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearVerificationRecords(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function encodeShareHash(payload: ShareHashPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `#s=${b64}`;
}

export function decodeShareHash(hash: string): ShareHashPayload | null {
  const clean = hash.replace(/^#/, '');
  if (!clean.startsWith('s=')) return null;
  try {
    const b64 = clean.slice(2).replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '==='.slice((b64.length + 3) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json) as ShareHashPayload;
  } catch {
    return null;
  }
}
