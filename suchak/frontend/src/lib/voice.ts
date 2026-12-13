import { useEffect, useState } from 'react';
import { api } from './api.ts';

export type VoiceLang = 'en' | 'kn' | 'hi';

export interface VoiceState {
  status: 'idle' | 'loading' | 'speaking';
  activeId: string | null;
  language: VoiceLang;
  activePageSummary: string;
}

export const VOICE_LOCALE_CONFIG: Record<
  VoiceLang,
  { label: string; bcp47: string; sampleCommand: string }
> = {
  en: {
    label: 'EN',
    bcp47: 'en-IN',
    sampleCommand: 'Show price forecast for onion',
  },
  kn: {
    label: 'ಕನ್ನಡ',
    bcp47: 'kn-IN',
    sampleCommand: 'ಈರುಳ್ಳಿ ಬೆಲೆ ಮುನ್ಸೂಚನೆ ತೋರಿಸಿ',
  },
  hi: {
    label: 'हिन्दी',
    bcp47: 'hi-IN',
    sampleCommand: 'प्याज का मूल्य पूर्वानुमान दिखाएं',
  },
};

export interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const LANG_STORAGE_KEY = 'suchak_lang';

function readInitialLanguage(): VoiceLang {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'kn' || saved === 'hi') return saved;
  } catch {
    // Ignore storage restrictions
  }
  return 'en';
}

let state: VoiceState = {
  status: 'idle',
  activeId: null,
  language: readInitialLanguage(),
  activePageSummary: '',
};

const listeners = new Set<(next: VoiceState) => void>();
let currentAudio: HTMLAudioElement | null = null;
let playbackToken = 0;

function emit() {
  const snapshot = { ...state };
  listeners.forEach((cb) => cb(snapshot));
}

export function getVoiceState(): VoiceState {
  return { ...state };
}

export function setVoiceLanguage(language: VoiceLang) {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANG_STORAGE_KEY, language);
    }
  } catch {
    // Ignore storage restrictions
  }
  if (state.language === language) return;
  state = { ...state, language };
  emit();
}

export function setActivePageVoiceSummary(summary: string) {
  if (state.activePageSummary === summary) return;
  state = { ...state, activePageSummary: summary };
  emit();
}

export function stopSuchakVoice() {
  playbackToken += 1;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  state = { ...state, status: 'idle', activeId: null };
  emit();
}

function speakWithBrowserFallback(text: string, lang: VoiceLang, activeId: string, token: number) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (playbackToken === token) {
      state = { ...state, status: 'idle', activeId: null };
      emit();
    }
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = VOICE_LOCALE_CONFIG[lang].bcp47;
    utterance.rate = 1;
    utterance.onstart = () => {
      if (playbackToken !== token) return;
      state = { ...state, status: 'speaking', activeId };
      emit();
    };
    utterance.onend = () => {
      if (playbackToken !== token) return;
      state = { ...state, status: 'idle', activeId: null };
      emit();
    };
    utterance.onerror = () => {
      if (playbackToken !== token) return;
      state = { ...state, status: 'idle', activeId: null };
      emit();
    };
    window.speechSynthesis.speak(utterance);
  } catch {
    if (playbackToken === token) {
      state = { ...state, status: 'idle', activeId: null };
      emit();
    }
  }
}

export async function speakSuchakVoice(
  text: string,
  lang: VoiceLang = state.language,
  activeId = 'global-voice'
) {
  const clean = text.trim();
  if (!clean) return;

  stopSuchakVoice();
  const token = playbackToken;
  state = { ...state, status: 'loading', activeId };
  emit();

  try {
    const tts = await api.synthesizeSpeech({ text: clean, language: lang });
    if (playbackToken !== token) return;

    if (!tts.audioBase64) {
      speakWithBrowserFallback(clean, lang, activeId, token);
      return;
    }

    const audio = new Audio(`data:${tts.mimeType};base64,${tts.audioBase64}`);
    currentAudio = audio;
    audio.onplay = () => {
      if (playbackToken !== token) return;
      state = { ...state, status: 'speaking', activeId };
      emit();
    };
    audio.onended = () => {
      currentAudio = null;
      if (playbackToken !== token) return;
      state = { ...state, status: 'idle', activeId: null };
      emit();
    };
    audio.onerror = () => {
      currentAudio = null;
      if (playbackToken !== token) return;
      speakWithBrowserFallback(clean, lang, activeId, token);
    };
    await audio.play();
  } catch {
    if (playbackToken !== token) return;
    speakWithBrowserFallback(clean, lang, activeId, token);
  }
}

export function useVoiceState(): VoiceState {
  const [snap, setSnap] = useState<VoiceState>(() => getVoiceState());
  useEffect(() => {
    const listener = (next: VoiceState) => setSnap(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return snap;
}

export function useRegisterPageVoiceSummary(summary: string) {
  useEffect(() => {
    if (summary) {
      setActivePageVoiceSummary(summary);
    }
  }, [summary]);
}

export function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}
