import { getLanguageMeta } from '../data/i18n';
import type { LanguageCode } from '../types/app';

export function speakReminder(text: string, language: LanguageCode, rate = 1.0): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = getLanguageMeta(language).speechLang;
    utterance.rate = Math.max(0.6, Math.min(1.8, rate));
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function formatMB(mb: number): string {
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return iso;
  }
}
