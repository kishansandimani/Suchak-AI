import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, type AuthSession, type TrustScoreProfile } from './lib/api.ts';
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
import { TrustScoreModal, TrustScoreTopbarButton } from './components/PublicTrustScore.tsx';
import { WeatherForecastView } from './components/WeatherForecastView.tsx';
import { getProfileInitials, trOrganization, trProfileName, useI18n } from './lib/i18n.ts';

export type SectionId =
  | 'dashboard'
  | 'crops'
  | 'forecast'
  | 'supply'
  | 'recommend'
  | 'simulate'
  | 'weather'
  | 'data'
  | 'models';

const PRIMARY_NAV_IDS: Array<{ id: SectionId; icon: string }> = [
  { id: 'dashboard', icon: 'dashboard' },
  { id: 'crops', icon: 'eco' },
  { id: 'forecast', icon: 'trending_up' },
  { id: 'supply', icon: 'balance' },
  { id: 'recommend', icon: 'route' },
  { id: 'simulate', icon: 'calculate' },
  { id: 'weather', icon: 'partly_cloudy_day' },
];

const UTILITY_NAV_IDS: Array<{ id: SectionId; icon: string }> = [
  { id: 'data', icon: 'table_chart' },
  { id: 'models', icon: 'neurology' },
];

const CROP_SEARCH_MAP: Array<{ keys: string[]; slug: string }> = [
  { keys: ['tomato', 'ಟೊಮೆಟೊ', 'टमाटर', 'kolar'], slug: 'tomato' },
  { keys: ['onion', 'ಈರುಳ್ಳಿ', 'प्याज', 'hubballi', 'gadag'], slug: 'onion' },
  { keys: ['potato', 'ಆಲೂಗಡ್ಡೆ', 'आलू', 'hassan'], slug: 'potato' },
  { keys: ['maize', 'ಮೆಕ್ಕೆಜೋಳ', 'मक्का', 'davanagere'], slug: 'maize' },
  { keys: ['paddy', 'ಭತ್ತ', 'धान', 'raichur', 'gangavathi'], slug: 'paddy' },
  { keys: ['chilli', 'byadgi', 'ಮೆಣಸಿನಕಾಯಿ', 'मिर्च', 'haveri'], slug: 'chilli' },
  { keys: ['ragi', 'ರಾಗಿ', 'रागी', 'tumakuru'], slug: 'ragi' },
  { keys: ['areca', 'ಅಡಿಕೆ', 'सुपारी', 'arecanut'], slug: 'arecanut' },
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
  const [trustProfile, setTrustProfile] = useState<TrustScoreProfile | null>(null);
  const [trustLoading, setTrustLoading] = useState(false);
  const [trustEndorsing, setTrustEndorsing] = useState(false);
  const [trustPulseKey, setTrustPulseKey] = useState(0);
  const [trustLastDelta, setTrustLastDelta] = useState<number | null>(null);
  const [trustModalOpen, setTrustModalOpen] = useState(false);
  const [trustToast, setTrustToast] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const voice = useVoiceState();
  const { t } = useI18n();
  const cmdRecognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
    };
  }, []);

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
        if (!localStorage.getItem('suchak_lang')) {
          setVoiceLanguage(res.user.preferredLang);
        }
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

    setTrustLoading(true);
    api
      .fetchTrustScore(authSession.token)
      .then((profile) => setTrustProfile(profile))
      .catch(() => {})
      .finally(() => setTrustLoading(false));
  }, [authSession, refreshKey]);

  const handleEndorseTrust = async () => {
    if (!authSession || trustEndorsing) return;
    setTrustEndorsing(true);
    try {
      const updated = await api.endorseTrustScore(authSession.token);
      setTrustProfile(updated);
      setTrustLastDelta(updated.delta);
      setTrustPulseKey((k) => k + 1);
      setTrustToast(t.trust.endorseSuccess(updated.delta));
      window.setTimeout(() => setTrustToast(null), 2600);
    } catch {
      // ignore gracefully
    } finally {
      setTrustEndorsing(false);
    }
  };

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
      setCmdBanner({ heard: clean, reply: t.topbar.stoppedVoice });
      return;
    }

    const cropMatch = CROP_SEARCH_MAP.find((item) => item.keys.some((k) => lower.includes(k)));
    if (cropMatch) {
      setSelectedCropSlug(cropMatch.slug);
    }

    const navRoutes: Array<{ tab: SectionId; keys: string[]; title: string }> = [
      { tab: 'weather', keys: ['weather', 'rain', 'climate', 'temperature', 'ಹವಾಮಾನ', 'ಮಳೆ', 'मौसम', 'बारिश'], title: t.nav.weather },
      { tab: 'forecast', keys: ['forecast', 'predict', 'prediction', 'outlook'], title: t.nav.forecast },
      { tab: 'crops', keys: ['crop', 'selection', 'explore market', 'apmc'], title: t.nav.crops },
      { tab: 'supply', keys: ['supply', 'demand', 'alert', 'oversupply', 'shortage'], title: t.nav.supply },
      { tab: 'recommend', keys: ['recommend', 'best market', 'best mandi', 'net return', 'profit'], title: t.nav.recommend },
      { tab: 'simulate', keys: ['simulate', 'simulation', 'what if', 'shock'], title: t.nav.simulate },
      { tab: 'data', keys: ['data explorer', 'records', 'csv', 'table'], title: t.nav.data },
      { tab: 'models', keys: ['model', 'backtest', 'holdout', 'accuracy', 'mape'], title: t.nav.models },
      { tab: 'dashboard', keys: ['dashboard', 'overview', 'home'], title: t.nav.dashboard },
    ];

    const matchedRoute = navRoutes.find((r) => r.keys.some((k) => lower.includes(k)));
    const asksSummary =
      lower.includes('read') ||
      lower.includes('speak') ||
      lower.includes('summarize') ||
      lower.includes('summary');

    if (lower.includes('assistant') || lower.includes('chatbot')) {
      setChatOpen(true);
      const reply = t.topbar.openingAssistant;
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
        ? `${matchedRoute.title} (${cropMatch.slug})`
        : matchedRoute.title;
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
          heard: t.topbar.micFallbackHeard,
          reply: summary,
        });
        void speakSuchakVoice(summary, voice.language, 'global-page-summary');
      } else {
        setCmdBanner({
          heard: t.topbar.voiceCmdLabel,
          reply: t.topbar.voiceUnavailable,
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
        const transcript = last?.[0]?.transcript?.trim() || '';
        if (transcript) {
          finalTranscript = transcript;
          setCmdBanner({ heard: transcript, reply: `${t.topbar.listening}: ${transcript}` });
        }
      };
      rec.onerror = (ev) => {
        setCmdListening(false);
        setCmdBanner({
          heard: t.topbar.voiceCmdLabel,
          reply: ev.error === 'not-allowed' ? t.topbar.micDenied : `${ev.error || 'unavailable'}`,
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
        heard: t.topbar.listeningCmd,
        reply: `${t.topbar.trySaying} "${VOICE_LOCALE_CONFIG[voice.language].sampleCommand}"`,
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
      heard: t.topbar.speakActiveView,
      reply: summary,
    });
    void speakSuchakVoice(summary, voice.language, 'global-page-summary');
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-dark-surface flex items-center justify-center text-dark-on-surface text-sm">
        {t.restoringSession}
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

  const localizedDisplayName = trProfileName(authSession.user.displayName, voice.language);
  const localizedOrganization = trOrganization(authSession.user.organization, voice.language);
  const initials = getProfileInitials(authSession.user.displayName, voice.language);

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
                    {t.brandSub}
                  </span>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={t.sidebar.toggleSidebar}
              className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-DEFAULT text-dark-on-surface-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">dock_to_right</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label={t.sidebar.closeSidebar}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-DEFAULT text-dark-on-surface-variant hover:text-dark-on-surface"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {/* 6 Core Modules */}
          <nav aria-label="Primary" className="flex flex-col gap-1">
            {PRIMARY_NAV_IDS.map((item) => {
              const isActive = activeTab === item.id;
              const label = t.nav[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  title={label}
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
                      <span className="font-label text-label-lg whitespace-nowrap truncate">{label}</span>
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

            {UTILITY_NAV_IDS.map((item) => {
              const isActive = activeTab === item.id;
              const label = t.nav[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  title={label}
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
                    <span className="font-label text-label-lg whitespace-nowrap truncate">{label}</span>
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
              <p className="font-label text-label-sm text-dark-on-surface">{t.sidebar.feedTitle}</p>
              <p className="font-body text-body-sm text-dark-primary mt-0.5">
                {t.sidebar.feedSub}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCsvOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container text-dark-primary hover:bg-dark-surface-container-high text-xs font-medium"
          >
            <span className="material-symbols-outlined text-[17px]">upload_file</span>
            {!sidebarCollapsed && <span>{t.sidebar.importCsv}</span>}
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-DEFAULT text-dark-on-surface-variant hover:text-dark-error hover:bg-dark-error-container/40 text-xs font-medium transition-colors"
          >
            <span className="material-symbols-outlined text-[17px]">logout</span>
            {!sidebarCollapsed && <span>{t.sidebar.signOut}</span>}
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Utility Header */}
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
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
                placeholder={t.topbar.searchPlaceholder}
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
                title={t.topbar.voiceCmd}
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
                  {cmdListening ? t.topbar.listening : cmdBusy ? t.topbar.thinking : t.topbar.voiceCmd}
                </span>
              </button>

              <button
                type="button"
                onClick={handleSpeakActivePage}
                disabled={!voice.activePageSummary}
                aria-label={t.topbar.speakPage}
                title={t.topbar.speakPage}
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
                    ? t.topbar.stop
                    : t.topbar.speakPage}
                </span>
              </button>

              <div className="flex items-center gap-0.5 pl-1 border-l border-dark-outline-variant/60" role="group" aria-label="Interface language">
                {(['en', 'kn', 'hi'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={voice.language === code}
                    onClick={() => setVoiceLanguage(code)}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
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
              <span className="font-label text-label-md">{t.topbar.karnatakaDistricts}</span>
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

            <TrustScoreTopbarButton
              profile={trustProfile}
              onClick={() => setTrustModalOpen(true)}
            />

            <div className="flex items-center gap-2.5 pl-2 border-l border-dark-outline-variant/60">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-dark-primary-container to-secondary-70 text-dark-on-primary font-headline font-bold text-xs flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="hidden sm:flex flex-col">
                <span className="font-label text-label-md text-dark-on-surface leading-tight">
                  {localizedDisplayName}
                </span>
                <span className="font-body text-body-sm text-dark-on-surface-variant leading-tight">
                  {localizedOrganization}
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
                  {t.topbar.stopAudio}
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
                  trustProfile={trustProfile}
                  trustLoading={trustLoading}
                  trustEndorsing={trustEndorsing}
                  trustPulseKey={trustPulseKey}
                  trustLastDelta={trustLastDelta}
                  onEndorseTrust={() => void handleEndorseTrust()}
                  onOpenTrustModal={() => setTrustModalOpen(true)}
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
              {activeTab === 'weather' && (
                <WeatherForecastView initialMarketId={forecastMarketId} />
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
        activeSectionLabel={t.nav[activeTab]}
        onClose={() => setChatOpen(false)}
        onOpen={() => setChatOpen(true)}
      />

      {/* Agmarknet CSV Import Modal */}
      <CsvImportModal
        isOpen={csvOpen}
        onClose={() => setCsvOpen(false)}
        onImported={() => setRefreshKey((k) => k + 1)}
      />

      {/* Public Trust Score Credential Modal */}
      <TrustScoreModal
        isOpen={trustModalOpen}
        profile={trustProfile}
        endorsing={trustEndorsing}
        pulseKey={trustPulseKey}
        toastMessage={trustToast}
        onClose={() => setTrustModalOpen(false)}
        onEndorse={() => void handleEndorseTrust()}
      />
    </div>
  );
}
