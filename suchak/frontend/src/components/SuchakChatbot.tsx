import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import {
  getSpeechRecognitionCtor,
  setVoiceLanguage,
  speakSuchakVoice,
  stopSuchakVoice,
  useVoiceState,
  type BrowserSpeechRecognition,
  type VoiceLang,
} from '../lib/voice.ts';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  time: string;
  isError?: boolean;
}

type LangCode = VoiceLang;

const SAMPLE_PROMPTS: Record<LangCode, Array<{ icon: string; label: string; query: string }>> = {
  en: [
    { icon: 'trending_up', label: 'Predict onion prices', query: 'Predict onion prices for next week' },
    { icon: 'eco', label: 'Tomato modal price', query: 'What is the current tomato modal price?' },
    { icon: 'calculate', label: 'Best mandi profit', query: 'Which market is better for selling onions?' },
    { icon: 'warning', label: 'Oversupply alerts', query: 'Which markets show potential oversupply?' },
    { icon: 'tune', label: '20% arrival shock', query: 'What if tomato arrivals increase by 20%?' },
  ],
  kn: [
    {
      icon: 'eco',
      label: 'ಟೊಮೆಟೊ ಬೆಲೆ',
      query: 'ಪ್ರಸ್ತುತ ಟೊಮೆಟೊ ಮಾರುಕಟ್ಟೆ ಬೆಲೆ ಎಷ್ಟು?',
    },
    {
      icon: 'trending_up',
      label: 'ಈರುಳ್ಳಿ ಮುನ್ಸೂಚನೆ',
      query: 'ಮುಂದಿನ ವಾರದ ಈರುಳ್ಳಿ ಬೆಲೆ ಮುನ್ಸೂಚನೆ ನೀಡಿ',
    },
    {
      icon: 'calculate',
      label: 'ಲಾಭದಾಯಕ ಎಪಿಎಂಸಿ',
      query: 'ಯಾವ ಎಪಿಎಂಸಿ ಮಾರುಕಟ್ಟೆ ಲಾಭದಾಯಕವಾಗಿದೆ?',
    },
  ],
  hi: [
    {
      icon: 'eco',
      label: 'टमाटर भाव',
      query: 'टमाटर का वर्तमान मॉडल भाव क्या है?',
    },
    {
      icon: 'calculate',
      label: 'बेहतर मंडी',
      query: 'प्याज बेचने के लिए कौन सा मंडी बेहतर है?',
    },
    {
      icon: 'warning',
      label: 'अधिक आवक अलर्ट',
      query: 'किन मंडियों में अधिक आवक का खतरा है?',
    },
  ],
};

const WELCOME_MESSAGE: Record<LangCode, string> = {
  en: 'Namaskara! I am SUCHAK AI. Ask me about Karnataka APMC crop prices, next-week forecasts, oversupply alerts, best net-return markets, or arrival shocks.',
  kn: 'ನಮಸ್ಕಾರ! ನಾನು ಸೂಚಕ್ ಎಐ. ಕರ್ನಾಟಕ ಎಪಿಎಂಸಿ ಬೆಳೆ ಬೆಲೆಗಳು, ಮುಂದಿನ ವಾರದ ಮುನ್ಸೂಚನೆ, ಅಥವಾ ಲಾಭದಾಯಕ ಮಾರುಕಟ್ಟೆ ಬಗ್ಗೆ ಕೇಳಿ.',
  hi: 'नमस्कार! मैं सूचक एआई हूँ। कर्नाटक एपीएमसी फसल भाव, अगले सप्ताह का पूर्वानुमान, या सबसे लाभदायक मंडी के बारे में पूछें।',
};

const VOICE_LABELS: Record<LangCode, { badge: string; bcp47: string; promptSample: string; idleHint: string }> = {
  en: {
    badge: 'VOICE · ENGLISH',
    bcp47: 'en-IN',
    promptSample: 'What is the current Byadgi Chilli price and 7-day forecast?',
    idleHint: 'Tap Speak to ask a Karnataka mandi question aloud.',
  },
  kn: {
    badge: 'VOICE · ಕನ್ನಡ',
    bcp47: 'kn-IN',
    promptSample: 'ಪ್ರಸ್ತುತ ಟೊಮೆಟೊ ಮಾರುಕಟ್ಟೆ ಬೆಲೆ ಮತ್ತು ಮುಂದಿನ ವಾರದ ಮುನ್ಸೂಚನೆ ಏನು?',
    idleHint: 'ಕನ್ನಡದಲ್ಲಿ ಮಾರುಕಟ್ಟೆ ಪ್ರಶ್ನೆ ಕೇಳಲು Speak ಒತ್ತಿರಿ.',
  },
  hi: {
    badge: 'VOICE · हिन्दी',
    bcp47: 'hi-IN',
    promptSample: 'प्याज बेचने के लिए कर्नाटक की कौन सी मंडी सबसे बेहतर है?',
    idleHint: 'हिंदी में मंडी प्रश्न पूछने के लिए Speak दबाएं।',
  },
};

function nowLabel() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function SuchakCuteMascot({ size = 40 }: { size?: number }) {
  const uid = useId().replace(/:/g, '');
  const shellId = `suchakBotShell-${uid}`;
  const accentId = `suchakBotAccent-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 56 56"
      fill="none"
      className="suchak-mascot-float shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={shellId} x1="12" y1="12" x2="44" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F2FAFF" />
          <stop offset="65%" stopColor="#D4ECFA" />
          <stop offset="100%" stopColor="#9BD3EC" />
        </linearGradient>
        <linearGradient id={accentId} x1="10" y1="10" x2="46" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#57F1DB" />
          <stop offset="100%" stopColor="#2DB7F2" />
        </linearGradient>
      </defs>
      {/* Sprout Antenna */}
      <path d="M28 13V7.5" stroke="#57F1DB" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M28 7.5C28 4.2 32 2.2 34.8 4C34.2 7.2 31.2 8.8 28 7.5Z" fill="#57F1DB" />
      <path d="M28 8.5C28 5.6 24 4 21.4 5.6C22 8.2 25 9.6 28 8.5Z" fill="#2DD4BF" />
      {/* Side Ear Pods */}
      <rect x="7.5" y="23" width="4.5" height="10" rx="2.25" fill={`url(#${accentId})`} />
      <rect x="44" y="23" width="4.5" height="10" rx="2.25" fill={`url(#${accentId})`} />
      {/* Waving Arm */}
      <g className="suchak-mascot-arm-wave">
        <path
          d="M10.5 34C6.5 30.5 5.8 25.5 8.2 23.6C10.2 22 12.2 24.8 12.6 28.5"
          stroke={`url(#${shellId})`}
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <circle cx="8.2" cy="23.8" r="2.1" fill="#57F1DB" />
      </g>
      <path
        d="M44.5 33.5C47.5 34.5 48.2 38 46.2 40"
        stroke={`url(#${shellId})`}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      {/* Head Shell & Visor */}
      <rect
        x="11"
        y="13"
        width="34"
        height="31"
        rx="15"
        fill={`url(#${shellId})`}
        stroke="#57F1DB"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      <rect x="15.5" y="19.5" width="25" height="15.5" rx="7.75" fill="#060F18" />
      {/* Blinking Glowing Eyes */}
      <ellipse cx="23" cy="26.2" rx="2.6" ry="3.2" fill="#57F1DB" className="suchak-mascot-eye" />
      <ellipse cx="33" cy="26.2" rx="2.6" ry="3.2" fill="#57F1DB" className="suchak-mascot-eye" />
      <circle cx="23.9" cy="24.9" r="1" fill="#FFFFFF" />
      <circle cx="33.9" cy="24.9" r="1" fill="#FFFFFF" />
      {/* Rosy Cheeks & Smile */}
      <ellipse cx="18.8" cy="29.8" rx="2" ry="1.3" fill="#FF8796" fillOpacity="0.82" />
      <ellipse cx="37.2" cy="29.8" rx="2" ry="1.3" fill="#FF8796" fillOpacity="0.82" />
      <path
        d="M25.2 30.2C26.8 31.8 29.2 31.8 30.8 30.2"
        stroke="#57F1DB"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <ellipse cx="28" cy="49" rx="9" ry="2.2" fill="#2DD4BF" fillOpacity="0.35" />
    </svg>
  );
}

export function SuchakChatbot({
  isOpen,
  activeSectionLabel = 'Overview Dashboard',
  onClose,
  onOpen,
}: {
  isOpen: boolean;
  activeSectionLabel?: string;
  onClose: () => void;
  onOpen: () => void;
}) {
  const voiceState = useVoiceState();
  const language = voiceState.language;
  const setLanguage = (nextLang: LangCode) => setVoiceLanguage(nextLang);

  const [mode, setMode] = useState<'chat' | 'voice'>('chat');
  const [minimized, setMinimized] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [autoVoiceOutput, setAutoVoiceOutput] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceReply, setVoiceReply] = useState('');
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const speaking = voiceState.status === 'speaking';
  const ttsLoadingId = voiceState.status === 'loading' ? voiceState.activeId : null;
  const speakingMsgId = voiceState.status === 'speaking' ? voiceState.activeId : null;

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: WELCOME_MESSAGE.en,
      time: nowLabel(),
    },
  ]);

  const endRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, mode]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const stopVoicePlayback = () => {
    stopSuchakVoice();
  };

  const speakText = async (text: string, lang: LangCode, msgId?: string) => {
    setVoiceNote(null);
    await speakSuchakVoice(text, lang, msgId ?? 'voice-reply');
  };

  const stopAudio = () => {
    recognitionRef.current?.stop();
    setListening(false);
    stopSuchakVoice();
  };

  const sendMessage = async (textOverride?: string, speakResult = false) => {
    const query = (textOverride ?? input).trim();
    if (!query || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: query,
      time: nowLabel(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) setInput('');
    setLoading(true);

    try {
      const res = await api.sendChatMessage({
        message: query,
        language,
        history: nextHistory
          .filter((m) => !m.isError)
          .slice(-6)
          .map((m) => ({ role: m.role, text: m.text })),
      });
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        time: nowLabel(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      if (speakResult || mode === 'voice' || autoVoiceOutput) {
        setVoiceReply(res.reply);
        void speakText(res.reply, language, assistantMsg.id);
      }
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Unable to reach SUCHAK AI service.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          isError: true,
          text: errText,
          time: nowLabel(),
        },
      ]);
      if (mode === 'voice') {
        setVoiceReply(errText);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerate = (assistantIdx: number) => {
    if (loading) return;
    const prevUser = [...messages]
      .slice(0, assistantIdx)
      .reverse()
      .find((m) => m.role === 'user');
    if (prevUser) {
      void sendMessage(prevUser.text);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      // Clipboard blocked in sandboxed iframe; ignore gracefully
    }
  };

  const handleClear = () => {
    stopAudio();
    setVoiceTranscript('');
    setVoiceReply('');
    setVoiceNote(null);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: WELCOME_MESSAGE[language],
        time: nowLabel(),
      },
    ]);
  };

  const startListening = () => {
    setVoiceNote(null);
    const SpeechRec = getSpeechRecognitionCtor();

    if (!SpeechRec) {
      setVoiceNote(
        'Browser SpeechRecognition is unavailable in this environment. Use Sample Voice Query below or switch to Chat.'
      );
      return;
    }

    try {
      stopAudio();
      const rec = new SpeechRec();
      rec.lang = VOICE_LABELS[language].bcp47;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      let finalTranscript = '';
      rec.onresult = (ev) => {
        const last = ev.results[ev.results.length - 1];
        const transcript = last?.[0]?.transcript?.trim() || '';
        if (transcript) {
          finalTranscript = transcript;
          setVoiceTranscript(transcript);
        }
      };

      rec.onerror = (ev) => {
        setListening(false);
        setVoiceNote(
          ev.error === 'not-allowed'
            ? 'Microphone permission was denied. Allow mic access or tap Sample Voice Query.'
            : `Voice recognition stopped (${ev.error || 'unavailable'}). Try Sample Voice Query or Chat.`
        );
      };

      rec.onend = () => {
        setListening(false);
        if (finalTranscript) {
          void sendMessage(finalTranscript, true);
        }
      };

      recognitionRef.current = rec;
      setListening(true);
      setVoiceTranscript('');
      rec.start();
    } catch {
      setListening(false);
      setVoiceNote('Unable to start microphone capture. Tap Sample Voice Query or switch to Chat.');
    }
  };

  if (!isOpen) {
    return (
      <div className="suchak-ai-launcher-wrap">
        <div className="suchak-ai-bubble">
          <span className="w-2 h-2 rounded-full bg-dark-primary animate-pulse" />
          <span>Ask me about Karnataka mandis!</span>
        </div>
        <button
          type="button"
          onClick={() => {
            setMinimized(false);
            onOpen();
          }}
          aria-label="Open SUCHAK AI Assistant"
          className="suchak-ai-launcher"
        >
          <SuchakCuteMascot size={48} />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="SUCHAK AI Assistant"
      className={`suchak-ai-panel ${minimized ? 'is-minimized' : ''}`}
    >
      {/* Gradient Aurora Header */}
      <header className="px-4 py-3 bg-gradient-to-r from-dark-surface-container-lowest via-dark-surface-container-low to-dark-surface-container border-b border-dark-outline-variant/60 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-dark-surface-container border border-dark-primary/35 flex items-center justify-center shrink-0">
            <SuchakCuteMascot size={34} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-headline font-semibold text-sm text-dark-on-surface">
                {mode === 'voice' ? 'SUCHAK Voice' : 'SUCHAK AI'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-dark-primary-container/20 text-dark-primary text-[10px] font-label truncate max-w-[140px]">
                {activeSectionLabel}
              </span>
            </div>
            <p className="text-[11px] text-dark-on-surface-variant truncate">
              {mode === 'voice'
                ? 'English · ಕನ್ನಡ · हिन्दी Voice Companion'
                : 'Your friendly Karnataka mandi companion'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 text-dark-on-surface-variant shrink-0">
          <button
            type="button"
            onClick={handleClear}
            title="Clear conversation"
            aria-label="Clear conversation"
            className="p-1.5 rounded-DEFAULT hover:bg-dark-surface-container-high hover:text-dark-on-surface transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">delete_sweep</span>
          </button>
          <button
            type="button"
            onClick={() => setMinimized((m) => !m)}
            title={minimized ? 'Expand assistant' : 'Minimize assistant'}
            aria-label={minimized ? 'Expand assistant' : 'Minimize assistant'}
            className="p-1.5 rounded-DEFAULT hover:bg-dark-surface-container-high hover:text-dark-on-surface transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">
              {minimized ? 'open_in_full' : 'remove'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopAudio();
              onClose();
            }}
            title="Close assistant"
            aria-label="Close assistant"
            className="p-1.5 rounded-DEFAULT hover:bg-dark-surface-container-high hover:text-dark-on-surface transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      </header>

      {!minimized && (
        <>
          {/* Mode & Language Controls */}
          <div className="px-4 py-2 bg-dark-surface-container-low border-b border-dark-outline-variant/40 flex items-center justify-between gap-2 shrink-0">
            <div className="inline-flex rounded-full bg-dark-surface-container p-0.5 border border-dark-outline-variant/50">
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  setMode('chat');
                }}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                  mode === 'chat'
                    ? 'bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={() => setMode('voice')}
                className={`px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-all ${
                  mode === 'voice'
                    ? 'bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">mic</span>
                Voice
              </button>
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Language and Voice Output Controls">
              <button
                type="button"
                onClick={() => {
                  if (autoVoiceOutput) {
                    stopVoicePlayback();
                    setAutoVoiceOutput(false);
                  } else {
                    setAutoVoiceOutput(true);
                  }
                }}
                title={autoVoiceOutput ? 'Auto Voice Output: On' : 'Auto Voice Output: Off'}
                aria-label="Toggle automatic voice output"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-DEFAULT text-[11px] font-semibold border transition-colors ${
                  autoVoiceOutput || speaking
                    ? 'border-dark-secondary/60 bg-dark-secondary-container/20 text-dark-secondary'
                    : 'border-dark-outline-variant/60 text-dark-on-surface-variant hover:bg-dark-surface-container'
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">
                  {autoVoiceOutput || speaking ? 'volume_up' : 'volume_off'}
                </span>
                <span>{autoVoiceOutput ? 'Voice On' : 'Voice'}</span>
              </button>
              {(
                [
                  { id: 'en', label: 'EN' },
                  { id: 'kn', label: 'ಕನ್ನಡ' },
                  { id: 'hi', label: 'हिन्दी' },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setLanguage(lang.id)}
                  className={`px-2 py-1 rounded-DEFAULT text-[11px] font-semibold border transition-colors ${
                    language === lang.id
                      ? 'border-dark-primary/60 bg-dark-primary-container/20 text-dark-primary'
                      : 'border-transparent text-dark-on-surface-variant hover:bg-dark-surface-container'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          {mode === 'chat' ? (
            <>
              {/* Suggestion Chips */}
              <div className="px-3 py-2 border-b border-dark-outline-variant/30 flex items-center gap-1.5 overflow-x-auto suchak-scroll shrink-0">
                {SAMPLE_PROMPTS[language].map((chip) => (
                  <button
                    key={chip.query}
                    type="button"
                    disabled={loading}
                    onClick={() => void sendMessage(chip.query)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-dark-surface-container border border-dark-outline-variant/60 text-[11px] text-dark-on-surface-variant hover:border-dark-primary/60 hover:text-dark-on-surface whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[13px] text-dark-primary">
                      {chip.icon}
                    </span>
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>

              {/* Chat Thread */}
              <div className="flex-1 overflow-y-auto suchak-scroll p-4 space-y-3">
                {messages.map((m, idx) => (
                  <div
                    key={m.id}
                    className={`suchak-msg-enter flex flex-col ${
                      m.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary font-medium'
                          : m.isError
                          ? 'bg-dark-error-container border border-dark-error/40 text-dark-on-error-container'
                          : 'bg-dark-surface-container-low border border-dark-outline-variant/60 text-dark-on-surface'
                      }`}
                    >
                      {m.text}
                    </div>
                    <div className="flex items-center gap-3 mt-1 px-1 text-[10px] text-dark-on-surface-variant">
                      <span>{m.time}</span>
                      {m.role === 'assistant' && !m.isError && (
                        <button
                          type="button"
                          onClick={() => {
                            if (speakingMsgId === m.id || ttsLoadingId === m.id) {
                              stopVoicePlayback();
                            } else {
                              void speakText(m.text, language, m.id);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-dark-secondary hover:underline"
                        >
                          <span className="material-symbols-outlined text-[13px]">
                            {ttsLoadingId === m.id
                              ? 'hourglass_top'
                              : speakingMsgId === m.id
                              ? 'stop_circle'
                              : 'volume_up'}
                          </span>
                          <span>
                            {ttsLoadingId === m.id
                              ? 'Preparing audio...'
                              : speakingMsgId === m.id
                              ? 'Stop'
                              : 'Speak'}
                          </span>
                        </button>
                      )}
                      {m.role === 'assistant' && !m.isError && idx > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleCopy(m.id, m.text)}
                            className="text-dark-primary hover:underline"
                          >
                            {copiedId === m.id ? 'Copied' : 'Copy'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRegenerate(idx)}
                            disabled={loading}
                            className="text-dark-primary hover:underline disabled:opacity-40"
                          >
                            Regenerate
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className="flex items-start">
                    <div className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl px-3.5 py-2.5 inline-flex items-center gap-2">
                      <span className="suchak-typing-dot" style={{ animationDelay: '0s' }} />
                      <span className="suchak-typing-dot" style={{ animationDelay: '0.18s' }} />
                      <span className="suchak-typing-dot" style={{ animationDelay: '0.36s' }} />
                      <span className="text-xs text-dark-on-surface-variant ml-1">
                        Querying Karnataka APMCs...
                      </span>
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Chat Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage();
                }}
                className="p-3 bg-dark-surface-container-low border-t border-dark-outline-variant/60 flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    language === 'kn'
                      ? 'ಬೆಳೆ ಬೆಲೆ ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಬಗ್ಗೆ ಕೇಳಿ...'
                      : language === 'hi'
                      ? 'फसल भाव या मंडी के बारे में पूछें...'
                      : 'Ask about Tomato, Byadgi Chilli, mandis...'
                  }
                  className="flex-1 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-xs text-dark-on-surface placeholder:text-dark-on-surface-variant focus:outline-none focus:border-dark-primary"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message"
                  className="w-9 h-9 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary flex items-center justify-center shrink-0 disabled:opacity-40 hover:opacity-95 transition-opacity"
                >
                  <span className="material-symbols-outlined text-[18px]">send</span>
                </button>
              </form>
            </>
          ) : (
            /* MULTILINGUAL VOICE COMPANION */
            <div className="p-5 flex-1 flex flex-col items-center justify-between text-center gap-4 overflow-y-auto suchak-scroll">
              <div className="flex flex-col items-center gap-1.5">
                <span className="px-2.5 py-1 rounded-full bg-dark-surface-container border border-dark-outline-variant/60 text-[11px] font-mono text-dark-primary uppercase">
                  {listening
                    ? `LISTENING · ${language.toUpperCase()}`
                    : ttsLoadingId
                    ? `SYNTHESIZING VOICE · ${language.toUpperCase()}`
                    : speaking
                    ? `SPEAKING · ${language.toUpperCase()}`
                    : VOICE_LABELS[language].badge}
                </span>
                <p className="text-sm font-medium text-dark-on-surface">
                  {listening
                    ? 'Listening... speak your market question.'
                    : loading
                    ? 'Analyzing Karnataka APMC markets...'
                    : ttsLoadingId
                    ? 'Generating natural voice output...'
                    : speaking
                    ? 'Speaking market answer...'
                    : VOICE_LABELS[language].idleHint}
                </p>
              </div>

              {/* Glowing Orb + Waveform */}
              <div className="flex flex-col items-center gap-3 py-1">
                <div className="relative flex items-center justify-center w-36 h-36">
                  <div className="crystalized-ball-fallback flex items-center justify-center">
                    <span className="material-symbols-outlined text-dark-primary text-[34px]">
                      {listening
                        ? 'mic'
                        : speaking || ttsLoadingId
                        ? 'graphic_eq'
                        : 'spatial_audio_off'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 h-8" aria-hidden="true">
                  {[0.1, 0.25, 0.05, 0.35, 0.15, 0.4, 0.2].map((delay, i) => (
                    <span
                      key={i}
                      className={`suchak-wave-bar h-7 ${
                        listening || speaking || loading || ttsLoadingId ? '' : 'is-paused'
                      }`}
                      style={{ animationDelay: `${delay}s` }}
                    />
                  ))}
                </div>
              </div>

              {/* Transcript & Reply Card */}
              <div className="w-full rounded-xl bg-dark-surface-container-low border border-dark-outline-variant/60 p-3.5 text-left text-xs space-y-2">
                <div>
                  <span className="text-[10px] font-mono text-dark-primary uppercase block mb-0.5">
                    Live Transcript
                  </span>
                  <p className="text-dark-on-surface">
                    {voiceTranscript || `"${VOICE_LABELS[language].promptSample}"`}
                  </p>
                </div>
                {voiceReply && (
                  <div className="pt-2 border-t border-dark-outline-variant/40">
                    <span className="text-[10px] font-mono text-dark-secondary uppercase block mb-0.5">
                      SUCHAK Response
                    </span>
                    <p className="text-dark-on-surface-variant leading-relaxed line-clamp-4">
                      {voiceReply}
                    </p>
                  </div>
                )}
                {voiceNote && (
                  <p className="text-[11px] text-on-warning-container bg-warning-container/40 rounded-md px-2.5 py-1.5">
                    {voiceNote}
                  </p>
                )}
              </div>

              {/* Voice Controls */}
              <div className="w-full flex flex-wrap items-center justify-center gap-2">
                {listening || speaking || ttsLoadingId ? (
                  <button
                    type="button"
                    onClick={stopAudio}
                    className="px-4 py-2 rounded-full bg-dark-error-container text-dark-on-error-container font-semibold text-xs inline-flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[18px]">stop_circle</span>
                    Stop Audio
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startListening}
                    disabled={loading}
                    className="suchak-btn-sheen px-4 py-2 rounded-full bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary font-semibold text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">mic</span>
                    Speak Now
                  </button>
                )}

                {voiceReply && !speaking && !ttsLoadingId && (
                  <button
                    type="button"
                    onClick={() => void speakText(voiceReply, language, 'voice-reply')}
                    className="px-3.5 py-2 rounded-full bg-dark-secondary-container/25 border border-dark-secondary/40 text-dark-secondary text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-dark-secondary-container/35"
                  >
                    <span className="material-symbols-outlined text-[16px]">volume_up</span>
                    Speak Reply
                  </button>
                )}

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    const sample = VOICE_LABELS[language].promptSample;
                    setVoiceTranscript(sample);
                    void sendMessage(sample, true);
                  }}
                  className="px-3.5 py-2 rounded-full bg-dark-surface-container border border-dark-outline-variant text-dark-primary text-xs font-semibold hover:bg-dark-surface-container-high disabled:opacity-50"
                >
                  Sample Voice Query
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopAudio();
                    setMode('chat');
                  }}
                  className="px-3.5 py-2 rounded-full bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface text-xs font-semibold hover:bg-dark-surface-container-high"
                >
                  Switch to Text
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
