import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, type AuthSession } from './lib/api.ts';
import {
  getSpeechRecognitionCtor,
  getVoiceState,
  setVoiceLanguage,
  speakSuchakVoice,
  stopSuchakVoice,
  useVoiceState,
  VOICE_LOCALE_CONFIG,
  type BrowserSpeechRecognition,
} from './lib/voice.ts';
import { LoginView } from './components/LoginView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { CropSelectionView } from './components/CropSelectionView.tsx';
import { PriceForecastView } from './components/PriceForecastView.tsx';
import { SupplyDemandView } from './components/SupplyDemandView.tsx';
import { MarketAdvisorView } from './components/MarketAdvisorView.tsx';
import { WhatIfSimulatorView } from './components/WhatIfSimulatorView.tsx';
import { DataExplorerView } from './components/DataExplorerView.tsx';
import { ModelIntelligenceView } from './components/ModelIntelligenceView.tsx';
import { SuchakChatbot } from './components/SuchakChatbot.tsx';
import { CsvImportModal } from './components/CsvImportModal.tsx';

export type SectionId =
  | 'dashboard'
  | 'crops'
  | 'forecast'
  | 'supply'
  | 'recommend'
  | 'simulate'
  | 'data'
  | 'models';

const PRIMARY_NAV_ITEMS: Array<{ id: SectionId; label: string; icon: string }> = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'crops', label: 'Crop Selection', icon: 'eco' },
  { id: 'forecast', label: 'Price Forecast', icon: 'trending_up' },
  { id: 'supply', label: 'Supply-Demand Analysis', icon: 'balance' },
  { id: 'recommend', label: 'Market Recommendation', icon: 'route' },
  { id: 'simulate', label: 'What-If Simulation', icon: 'calculate' },
];

const UTILITY_NAV_ITEMS: Array<{ id: SectionId; label: string; icon: string }> = [
  { id: 'data', label: 'Data Explorer', icon: 'table_chart' },
  { id: 'models', label: 'Model Intelligence', icon: 'neurology' },
];

const CROP_SEARCH_MAP: Array<{ keys: string[]; slug: string }> = [
  { keys: ['tomato', 'ಟೊಮೆಟೊ', 'kolar'], slug: 'tomato' },
  { keys: ['onion', 'ಈರುಳ್ಳಿ', 'hubballi', 'gadag'], slug: 'onion' },
  { keys: ['potato', 'ಆಲೂಗಡ್ಡೆ', 'hassan'], slug: 'potato' },
  { keys: ['maize', 'ಮೆಕ್ಕೆಜೋಳ', 'davanagere'], slug: 'maize' },
  { keys: ['paddy', 'ಭತ್ತ', 'raichur', 'gangavathi'], slug: 'paddy' },
  { keys: ['chilli', 'byadgi', 'ಮೆಣಸಿನಕಾಯಿ', 'haveri'], slug: 'chilli' },
  { keys: ['ragi', 'ರಾಗಿ', 'tumakuru'], slug: 'ragi' },
  { keys: ['areca', 'ಅಡಿಕೆ', 'arecanut'], slug: 'arecanut' },
];

export default function App() {
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<SectionId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedCropSlug, setSelectedCropSlug] = useState<string>('tomato');
  const [forecastMarketId, setForecastMarketId] = useState<number | undefined>(undefined);
  const [globalSearch, setGlobalSearch] = useState('');
  const [alertCount, setAlertCount] = useState<number>(0);
  const [latestSyncDate, setLatestSyncDate] = useState<string>('Live SQLite');
  const [chatOpen, setChatOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [cmdListening, setCmdListening] = useState(false);
  const [cmdBusy, setCmdBusy] = useState(false);
  const [cmdBanner, setCmdBanner] = useState<{
    heard: string;
    reply: string;
    isError?: boolean;
  } | null>(null);

  const voice = useVoiceState();
  const cmdRecognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    const savedToken =
      localStorage.getItem('suchak_auth_token') || sessionStorage.getItem('suchak_auth_token');
    if (!savedToken) {
      setCheckingAuth(false);
      return;
    }
    api
      .getSession(savedToken)
      .then((res) => {
        setAuthSession({ token: savedToken, user: res.user });
        setVoiceLanguage(res.user.preferredLang);
      })
      .catch(() => {
        localStorage.removeItem('suchak_auth_token');
        sessionStorage.removeItem('suchak_auth_token');
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    return () => {
      cmdRecognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!authSession) return;
    api
      .fetchDashboard()
      .then((res) => {
        setAlertCount(res.alerts.length);
        if (res.kpis.latestDate) setLatestSyncDate(res.kpis.latestDate);
      })
      .catch(() => {});
  }, [authSession, refreshKey]);

  const handleSignOut = async () => {
    cmdRecognitionRef.current?.stop();
    stopSuchakVoice();
    if (authSession?.token) {
      await api.logout(authSession.token).catch(() => {});
    }
    localStorage.removeItem('suchak_auth_token');
    sessionStorage.removeItem('suchak_auth_token');
    setAuthSession(null);
    setChatOpen(false);
  };

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = globalSearch.trim().toLowerCase();
    if (!q) return;
    const match = CROP_SEARCH_MAP.find((item) => item.keys.some((k) => q.includes(k)));
    if (match) {
      setSelectedCropSlug(match.slug);
    }
    setActiveTab('crops');
  };

  const executeSpokenCommand = async (rawTranscript: string) => {
    const clean = rawTranscript.trim();
    if (!clean) return;
    const lower = clean.toLowerCase();

    if (lower.includes('stop') || lower.includes('quiet') || lower.includes('silence')) {
      stopSuchakVoice();
      setCmdBanner({ heard: clean, reply: 'Stopped SUCHAK voice output.' });
      return;
    }

    const cropMatch = CROP_SEARCH_MAP.find((item) => item.keys.some((k) => lower.includes(k)));
    if (cropMatch) {
      setSelectedCropSlug(cropMatch.slug);
    }

    const navRoutes: Array<{ tab: SectionId; keys: string[]; title: string }> = [
      { tab: 'forecast', keys: ['forecast', 'predict', 'prediction', 'outlook'], title: 'Price Forecast' },
      { tab: 'crops', keys: ['crop', 'selection', 'explore market', 'apmc'], title: 'Crop Selection' },
      { tab: 'supply', keys: ['supply', 'demand', 'alert', 'oversupply', 'shortage'], title: 'Supply-Demand Analysis' },
      { tab: 'recommend', keys: ['recommend', 'best market', 'best mandi', 'net return', 'profit'], title: 'Market Recommendation' },
      { tab: 'simulate', keys: ['simulate', 'simulation', 'what if', 'shock'], title: 'What-If Simulation' },
      { tab: 'data', keys: ['data explorer', 'records', 'csv', 'table'], title: 'Data Explorer' },
      { tab: 'models', keys: ['model', 'backtest', 'holdout', 'accuracy', 'mape'], title: 'Model Intelligence' },
      { tab: 'dashboard', keys: ['dashboard', 'overview', 'home'], title: 'Dashboard' },
    ];

    const matchedRoute = navRoutes.find((r) => r.keys.some((k) => lower.includes(k)));
    const asksSummary =
      lower.includes('read') ||
      lower.includes('speak') ||
      lower.includes('summarize') ||
      lower.includes('summary');

    if (lower.includes('assistant') || lower.includes('chatbot')) {
      setChatOpen(true);
      const reply = 'Opening SUCHAK AI Assistant.';
      setCmdBanner({ heard: clean, reply });
      void speakSuchakVoice(reply, voice.language, 'global-cmd-reply');
      return;
    }

    if (asksSummary && !matchedRoute && !cropMatch) {
      const summary = getVoiceState().activePageSummary;
      if (summary) {
        setCmdBanner({ heard: clean, reply: summary });
        void speakSuchakVoice(summary, voice.language, 'global-page-summary');
        return;
      }
    }

    if (matchedRoute && !lower.includes('what is') && !lower.includes('which')) {
      setActiveTab(matchedRoute.tab);
      if (matchedRoute.tab === 'forecast') {
        setForecastMarketId(undefined);
      }
      const note = cropMatch
        ? `Opening ${matchedRoute.title} for ${cropMatch.slug}.`
        : `Opening ${matchedRoute.title}.`;
      setCmdBanner({ heard: clean, reply: note });
      window.setTimeout(() => {
        const nextSummary = getVoiceState().activePageSummary;
        void speakSuchakVoice(nextSummary || note, voice.language, 'global-cmd-reply');
      }, 650);
      return;
    }

    setCmdBusy(true);
    try {
      const res = await api.sendChatMessage({
        message: clean,
        language: voice.language,
        history: [],
      });
      setCmdBanner({ heard: clean, reply: res.reply });
      void speakSuchakVoice(res.reply, voice.language, 'global-cmd-reply');
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to process voice command.';
      setCmdBanner({ heard: clean, reply: errMsg, isError: true });
    } finally {
      setCmdBusy(false);
    }
  };

  const handleGlobalVoiceCommandToggle = () => {
    if (cmdListening) {
      cmdRecognitionRef.current?.stop();
      setCmdListening(false);
      return;
    }

    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      const summary = getVoiceState().activePageSummary;
      if (summary) {
        setCmdBanner({
          heard: 'Microphone unavailable — reading active page summary',
          reply: summary,
        });
        void speakSuchakVoice(summary, voice.language, 'global-page-summary');
      } else {
        setCmdBanner({
          heard: 'Voice Command',
          reply: 'Browser SpeechRecognition is unavailable here. Use any Speak button or open SUCHAK AI.',
          isError: true,
        });
      }
      return;
    }

    try {
      stopSuchakVoice();
      const rec = new SpeechRec();
      rec.lang = VOICE_LOCALE_CONFIG[voice.language].bcp47;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      let finalTranscript = '';
      rec.onresult = (ev) => {
        const last = ev.results[ev.results.length - 1];
        const t = last?.[0]?.transcript?.trim() || '';
        if (t) {
          finalTranscript = t;
          setCmdBanner({ heard: t, reply: 'Listening...' });
        }
      };
      rec.onerror = (ev) => {
        setCmdListening(false);
        setCmdBanner({
          heard: 'Voice Command',
          reply:
            ev.error === 'not-allowed'
              ? 'Microphone access denied. You can still click Speak on any page.'
              : `Voice command stopped (${ev.error || 'unavailable'}).`,
          isError: true,
        });
      };
      rec.onend = () => {
        setCmdListening(false);
        if (finalTranscript) {
          void executeSpokenCommand(finalTranscript);
        }
      };

      cmdRecognitionRef.current = rec;
      setCmdListening(true);
      setCmdBanner({
        heard: 'Listening for command...',
        reply: `Try "${VOICE_LOCALE_CONFIG[voice.language].sampleCommand}" or ask any APMC question.`,
      });
      rec.start();
    } catch {
      setCmdListening(false);
    }
  };

  const handleSpeakActivePage = () => {
    if (voice.status !== 'idle' && voice.activeId === 'global-page-summary') {
      stopSuchakVoice();
      return;
    }
    const summary = getVoiceState().activePageSummary;
    if (!summary) return;
    setCmdBanner({
      heard: 'Speak Active View',
      reply: summary,
    });
    void speakSuchakVoice(summary, voice.language, 'global-page-summary');
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-dark-surface flex items-center justify-center text-dark-on-surface text-sm">
        Restoring SUCHAK session...
      </div>
    );
  }

  if (!authSession) {
    return (
      <LoginView
        onAuthenticated={(session) => {
          setAuthSession(session);
          setVoiceLanguage(session.user.preferredLang);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  const initials = authSession.user.displayName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-dark-surface text-dark-on-surface font-body antialiased flex flex-col lg:flex-row relative">
      {/* Ambient Aurora Backdrop */}
      <div className="suchak-aurora-bg" aria-hidden="true">
        <div className="suchak-aurora-orb-1" />
        <div className="suchak-aurora-orb-2" />
        <span className="suchak-particle w-2 h-2" style={{ top: '18%', left: '28%', animationDelay: '0s' }} />
        <span className="suchak-particle w-1.5 h-1.5" style={{ top: '62%', right: '22%', animationDelay: '2.1s' }} />
        <span className="suchak-particle w-2 h-2" style={{ bottom: '20%', left: '54%', animationDelay: '4.2s' }} />
      </div>

      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/65 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Persistent Left Sidebar (Aurora Obsidian Stitch Shell) */}
      <aside
        id="sidebar"
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-gradient-to-b from-dark-surface-container-lowest to-dark-surface-container-low text-dark-on-surface flex flex-col justify-between shrink-0 border-r border-dark-outline-variant/60 transition-all duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="p-4 flex flex-col gap-5 overflow-y-auto suchak-scroll">
          {/* Brand Identity */}
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary rounded-DEFAULT"
            >
              <div className="w-10 h-10 rounded-md bg-gradient-to-br from-primary-70 via-dark-primary-container to-secondary-70 flex items-center justify-center shadow-sm shrink-0">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M4 18V13M9 18V9M14 18V11M19 18V6" stroke="#060F18" strokeWidth="2.2" strokeLinecap="round" />
                  <path
                    d="M4 11C7 6 13 4 20 5C18 10 13 13 7 12"
                    fill="#060F18"
                    fillOpacity="0.22"
                    stroke="#060F18"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              {!sidebarCollapsed && (
                <div className="flex flex-col">
                  <span className="font-headline text-headline-sm tracking-tight text-dark-on-surface leading-none">
                    SUCHAK
                  </span>
                  <span className="font-label text-label-sm text-dark-primary uppercase tracking-wider mt-1">
                    Agri Intelligence
                  </span>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label="Toggle sidebar"
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-DEFAULT text-dark-on-surface-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">dock_to_right</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close sidebar"
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-DEFAULT text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {/* 6 Core Modules */}
          <nav aria-label="Primary" className="flex flex-col gap-1">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  title={item.label}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-DEFAULT transition-all text-left ${
                    isActive
                      ? 'bg-gradient-to-r from-dark-primary-container/25 to-dark-secondary-container/20 text-dark-primary border border-dark-primary/30 shadow-sm'
                      : 'text-dark-on-surface-variant border border-transparent hover:bg-dark-surface-container-high hover:text-dark-on-surface hover:translate-x-0.5'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span
                      className="material-symbols-outlined text-[20px] shrink-0"
                      style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                    >
                      {item.icon}
                    </span>
                    {!sidebarCollapsed && (
                      <span className="font-label text-label-lg whitespace-nowrap truncate">{item.label}</span>
                    )}
                  </span>
                  {item.id === 'supply' && alertCount > 0 && !sidebarCollapsed && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-dark-primary-container text-dark-on-primary font-label text-label-sm tabular-nums">
                      {alertCount}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="my-2 border-t border-dark-outline-variant/50" />

            {UTILITY_NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  title={item.label}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-DEFAULT transition-all text-left ${
                    isActive
                      ? 'bg-gradient-to-r from-dark-primary-container/25 to-dark-secondary-container/20 text-dark-primary border border-dark-primary/30 shadow-sm'
                      : 'text-dark-on-surface-variant border border-transparent hover:bg-dark-surface-container-high hover:text-dark-on-surface hover:translate-x-0.5'
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-[20px] shrink-0"
                    style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                  >
                    {item.icon}
                  </span>
                  {!sidebarCollapsed && (
                    <span className="font-label text-label-lg whitespace-nowrap truncate">{item.label}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-dark-outline-variant/60 flex flex-col gap-2.5">
          {!sidebarCollapsed && (
            <div className="rounded-md bg-dark-surface-container p-3 border border-dark-outline-variant/60">
              <p className="font-label text-label-sm text-dark-on-surface">Karnataka APMC Feed</p>
              <p className="font-body text-body-sm text-dark-primary mt-0.5">
                SQLite + Ridge/Holt ML
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCsvOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container text-dark-primary hover:bg-dark-surface-container-high text-xs font-medium"
          >
            <span className="material-symbols-outlined text-[17px]">upload_file</span>
            {!sidebarCollapsed && <span>Import APMC CSV</span>}
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-DEFAULT text-dark-on-surface-variant hover:text-dark-error hover:bg-dark-error-container/40 text-xs font-medium transition-colors"
          >
            <span className="material-symbols-outlined text-[17px]">logout</span>
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-20 bg-dark-surface-container-low/95 backdrop-blur-sm border-b border-dark-outline-variant/60 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-[200px] max-w-md">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-1 rounded-DEFAULT text-dark-on-surface-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface"
            >
              <span className="material-symbols-outlined text-[22px]">menu</span>
            </button>
            <form onSubmit={handleGlobalSearchSubmit} className="relative w-full flex items-center">
              <span
                className="material-symbols-outlined text-dark-on-surface-variant text-[18px] absolute left-3 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search crop, district, or APMC (Enter)..."
                aria-label="Global search"
                className="w-full rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container pl-10 pr-3.5 py-2 text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:outline-none focus:border-dark-primary focus:ring-2 focus:ring-dark-primary/25"
              />
            </form>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Global Voice Command + Page Voice Output + Language */}
            <div className="inline-flex items-center gap-1 rounded-full bg-dark-surface-container border border-dark-outline-variant/70 p-1">
              <button
                type="button"
                onClick={handleGlobalVoiceCommandToggle}
                disabled={cmdBusy}
                aria-label={cmdListening ? 'Stop voice command' : 'Start voice command'}
                title="Speak a navigation command or market question"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-label font-semibold transition-all ${
                  cmdListening
                    ? 'bg-dark-error-container text-dark-on-error-container animate-pulse'
                    : 'bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {cmdListening ? 'stop_circle' : 'mic'}
                </span>
                <span className="hidden sm:inline">
                  {cmdListening ? 'Listening' : cmdBusy ? 'Thinking' : 'Voice Cmd'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleSpeakActivePage}
                disabled={!voice.activePageSummary}
                aria-label="Speak active page summary"
                title="Read active view summary aloud"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-label font-medium transition-colors disabled:opacity-40 ${
                  voice.status !== 'idle' && voice.activeId === 'global-page-summary'
                    ? 'bg-dark-error-container text-dark-on-error-container'
                    : 'text-dark-secondary hover:bg-dark-surface-container-high'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {voice.status === 'loading' && voice.activeId === 'global-page-summary'
                    ? 'hourglass_top'
                    : voice.status === 'speaking' && voice.activeId === 'global-page-summary'
                    ? 'stop_circle'
                    : 'volume_up'}
                </span>
                <span className="hidden md:inline">
                  {voice.status !== 'idle' && voice.activeId === 'global-page-summary'
                    ? 'Stop'
                    : 'Speak Page'}
                </span>
              </button>

              <div className="hidden xl:flex items-center gap-0.5 pl-1 border-l border-dark-outline-variant/60">
                {(['en', 'kn', 'hi'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setVoiceLanguage(code)}
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${
                      voice.language === code
                        ? 'bg-dark-primary-container/25 text-dark-primary'
                        : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {VOICE_LOCALE_CONFIG[code].label}
                  </button>
                ))}
              </div>
            </div>

            <span className="hidden 2xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface-container border border-dark-outline-variant/60 text-dark-on-surface">
              <span className="material-symbols-outlined text-dark-primary text-[16px]">location_on</span>
              <span className="font-label text-label-md">Karnataka · 15 Districts</span>
            </span>

            <span className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-success-container text-on-success-container">
              <span className="material-symbols-outlined text-[16px]">sync</span>
              <span className="font-label text-label-sm">{latestSyncDate}</span>
            </span>

            <button
              type="button"
              onClick={() => setActiveTab('supply')}
              aria-label="Open market alerts"
              className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface hover:bg-dark-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">notifications</span>
              {alertCount > 0 && (
                <span className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-dark-primary-container text-dark-on-primary font-label text-label-sm tabular-nums">
                  {alertCount}
                </span>
              )}
            </button>

            <div className="flex items-center gap-2.5 pl-2 border-l border-dark-outline-variant/60">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-dark-primary-container to-secondary-70 text-dark-on-primary font-headline font-bold text-xs flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="hidden sm:flex flex-col">
                <span className="font-label text-label-md text-dark-on-surface leading-tight">
                  {authSession.user.displayName}
                </span>
                <span className="font-body text-body-sm text-dark-on-surface-variant leading-tight">
                  {authSession.user.organization}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Global Voice Command & Output Feedback Strip */}
        {cmdBanner && (
          <div
            className={`mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
              cmdBanner.isError
                ? 'bg-dark-error-container/70 border-dark-error/40 text-dark-on-error-container'
                : 'bg-dark-surface-container-low border-dark-primary/35 text-dark-on-surface'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span className="material-symbols-outlined text-dark-primary text-[18px] shrink-0">
                {voice.status !== 'idle' ? 'graphic_eq' : 'record_voice_over'}
              </span>
              <div className="min-w-0">
                <span className="font-mono text-[10px] uppercase text-dark-primary mr-2">
                  {cmdBanner.heard}
                </span>
                <span className="text-dark-on-surface-variant break-words">{cmdBanner.reply}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {voice.status !== 'idle' && (
                <button
                  type="button"
                  onClick={stopSuchakVoice}
                  className="px-2.5 py-1 rounded-DEFAULT bg-dark-error-container text-dark-on-error-container font-semibold"
                >
                  Stop Audio
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopSuchakVoice();
                  setCmdBanner(null);
                }}
                aria-label="Dismiss voice banner"
                className="p-1 text-dark-on-surface-variant hover:text-dark-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Section Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeTab}-${refreshKey}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
            >
              {activeTab === 'dashboard' && (
                <DashboardView
                  userName={authSession.user.displayName}
                  onSelectCrop={(slug) => setSelectedCropSlug(slug)}
                  onNavigate={(tab) => setActiveTab(tab)}
                />
              )}
              {activeTab === 'crops' && (
                <CropSelectionView
                  selectedCropSlug={selectedCropSlug}
                  externalSearch={globalSearch}
                  onSelectCrop={(slug) => setSelectedCropSlug(slug)}
                  onOpenCsvModal={() => setCsvOpen(true)}
                  onJumpToForecast={(slug, mId) => {
                    setSelectedCropSlug(slug);
                    setForecastMarketId(mId);
                    setActiveTab('forecast');
                  }}
                  onJumpToRecommend={(slug) => {
                    setSelectedCropSlug(slug);
                    setActiveTab('recommend');
                  }}
                />
              )}
              {activeTab === 'forecast' && (
                <PriceForecastView
                  selectedCropSlug={selectedCropSlug}
                  onSelectCrop={(slug) => {
                    setSelectedCropSlug(slug);
                    setForecastMarketId(undefined);
                  }}
                  initialMarketId={forecastMarketId}
                />
              )}
              {activeTab === 'supply' && (
                <SupplyDemandView
                  onOpenRecommend={(slug) => {
                    setSelectedCropSlug(slug);
                    setActiveTab('recommend');
                  }}
                  onOpenDataExplorer={() => setActiveTab('data')}
                />
              )}
              {activeTab === 'recommend' && (
                <MarketAdvisorView
                  selectedCropSlug={selectedCropSlug}
                  onSelectCrop={(slug) => setSelectedCropSlug(slug)}
                />
              )}
              {activeTab === 'simulate' && (
                <WhatIfSimulatorView
                  selectedCropSlug={selectedCropSlug === 'arecanut' ? 'tomato' : selectedCropSlug}
                  onSelectCrop={(slug) => setSelectedCropSlug(slug)}
                />
              )}
              {activeTab === 'data' && (
                <DataExplorerView onImported={() => setRefreshKey((k) => k + 1)} />
              )}
              {activeTab === 'models' && (
                <ModelIntelligenceView
                  onOpenForecast={(slug, marketId) => {
                    setSelectedCropSlug(slug);
                    setForecastMarketId(marketId);
                    setActiveTab('forecast');
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Cute SUCHAK AI Chatbot & Voice Drawer */}
      <SuchakChatbot
        isOpen={chatOpen}
        activeSectionLabel={
          [...PRIMARY_NAV_ITEMS, ...UTILITY_NAV_ITEMS].find((i) => i.id === activeTab)?.label || 'Overview'
        }
        onClose={() => setChatOpen(false)}
        onOpen={() => setChatOpen(true)}
      />

      {/* Agmarknet CSV Import Modal */}
      <CsvImportModal
        isOpen={csvOpen}
        onClose={() => setCsvOpen(false)}
        onImported={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
