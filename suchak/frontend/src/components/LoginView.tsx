import { FormEvent, useRef, useState } from 'react';
import { api, type AuthSession } from '../lib/api.ts';
import { setVoiceLanguage } from '../lib/voice.ts';
import { GalaxyCanvas } from './GalaxyCanvas.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

type LangCode = 'en' | 'kn' | 'hi';
type RoleType = 'fpo' | 'analyst';
type AuthMethod = 'password' | 'otp';

const COPY_BY_LANG: Record<
  LangCode,
  {
    subtitle: string;
    cta: string;
    otpCta: string;
    emailLabel: string;
    pwLabel: string;
    otpLabel: string;
  }
> = {
  en: {
    subtitle: 'Choose your role and sign in to open your Karnataka market workspace.',
    cta: 'Sign In to Workspace',
    otpCta: 'Verify OTP & Sign In',
    emailLabel: 'Email or Mobile Number',
    pwLabel: 'Password',
    otpLabel: '6-Digit Verification Code',
  },
  kn: {
    subtitle: 'ನಿಮ್ಮ ಪಾತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ ಮತ್ತು ಕರ್ನಾಟಕ ಮಾರುಕಟ್ಟೆ ಕಾರ್ಯಕ್ಷೇತ್ರವನ್ನು ತೆರೆಯಿರಿ.',
    cta: 'ಕಾರ್ಯಕ್ಷೇತ್ರಕ್ಕೆ ಪ್ರವೇಶಿಸಿ',
    otpCta: 'OTP ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಪ್ರವೇಶಿಸಿ',
    emailLabel: 'ಇಮೇಲ್ ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    pwLabel: 'ಪಾಸ್‌ವರ್ಡ್',
    otpLabel: '6-ಅಂಕಿಯ ಪರಿಶೀಲನಾ ಕೋಡ್',
  },
  hi: {
    subtitle: 'अपनी भूमिका चुनें और कर्नाटक मार्केट इंटेलिजेंस कार्यक्षेत्र खोलें।',
    cta: 'कार्यक्षेत्र में साइन इन करें',
    otpCta: 'OTP सत्यापित करें और साइन इन करें',
    emailLabel: 'ईमेल या मोबाइल नंबर',
    pwLabel: 'पासवर्ड',
    otpLabel: '6-अंकीय सत्यापन कोड',
  },
};

export function LoginView({ onAuthenticated }: { onAuthenticated: (session: AuthSession) => void }) {
  const [lang, setLang] = useState<LangCode>('en');
  const [role, setRole] = useState<RoleType>('fpo');
  const [authMethod, setAuthMethod] = useState<AuthMethod>('password');
  const [identifier, setIdentifier] = useState('raghavendra.k@kalaburagi-fpo.in');
  const [password, setPassword] = useState('Suchak@2026');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [otpDigits, setOtpDigits] = useState(['4', '8', '2', '9', '1', '0']);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const dict = COPY_BY_LANG[lang];

  const handleRoleSwitch = (nextRole: RoleType) => {
    setRole(nextRole);
    setIdentifier(
      nextRole === 'analyst' ? 'ananya.rao@suchak-analytics.in' : 'raghavendra.k@kalaburagi-fpo.in'
    );
  };

  const handleMethodSwitch = (method: AuthMethod) => {
    setAuthMethod(method);
    if (method === 'otp') {
      setStatus({ type: 'ok', text: 'Demo 6-digit OTP sent to +91 98450 •••••.' });
    } else {
      setStatus(null);
    }
  };

  const handleOtpChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 1);
    const next = [...otpDigits];
    next[index] = clean;
    setOtpDigits(next);
    if (clean && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const performLogin = async (overrideRole?: RoleType, overrideIdentifier?: string) => {
    setSubmitting(true);
    setStatus(null);
    const activeRole = overrideRole ?? role;
    const activeId = overrideIdentifier ?? identifier;

    try {
      const session = await api.login({
        identifier: activeId,
        role: activeRole,
        authMethod,
        password,
        otp: otpDigits.join(''),
        language: lang,
      });

      setStatus({
        type: 'ok',
        text:
          authMethod === 'otp'
            ? 'OTP verified. Opening SUCHAK Overview Dashboard...'
            : 'Authenticated. Opening SUCHAK Overview Dashboard...',
      });

      if (keepSignedIn) {
        localStorage.setItem('suchak_auth_token', session.token);
      } else {
        sessionStorage.setItem('suchak_auth_token', session.token);
      }

      setTimeout(() => {
        onAuthenticated(session);
      }, 450);
    } catch (err) {
      setStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Sign-in failed. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void performLogin();
  };

  return (
    <div className="bg-dark-surface text-dark-on-surface font-body antialiased min-h-screen relative overflow-hidden">
      <GalaxyCanvas />

      <div className="relative z-10 min-h-screen flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8 pointer-events-none">
        <main className="w-full max-w-md pointer-events-auto">
          <div className="suchak-card-enhanced rounded-xl bg-dark-surface-container-low/92 backdrop-blur-md border border-dark-outline-variant/60 shadow-lg overflow-hidden">
            <section className="p-7 sm:p-8 flex flex-col justify-between gap-6 bg-gradient-to-b from-dark-surface-container-low/95 to-dark-surface-container-lowest/95 relative">
              <div className="flex flex-col gap-5">
                {/* Compact Brand & Language Row */}
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-dark-outline-variant/40">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-md bg-gradient-to-br from-primary-70 via-dark-primary-container to-secondary-70 flex items-center justify-center shadow-sm shrink-0">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path
                          d="M4 18V13M9 18V9M14 18V11M19 18V6"
                          stroke="#060F18"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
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
                    <div className="flex flex-col">
                      <span className="font-headline text-lg font-bold tracking-tight text-dark-on-surface leading-none">
                        SUCHAK
                      </span>
                      <span className="text-[10px] font-semibold text-dark-primary uppercase tracking-wider mt-0.5">
                        Agri Intelligence
                      </span>
                    </div>
                  </div>

                  <div
                    className="inline-flex items-center p-0.5 rounded-full bg-dark-surface-container-lowest/90 border border-dark-outline-variant/60"
                    role="group"
                    aria-label="Interface language"
                  >
                    {(
                      [
                        { code: 'en', label: 'EN' },
                        { code: 'kn', label: 'ಕನ್ನಡ' },
                        { code: 'hi', label: 'हिन्दी' },
                      ] as const
                    ).map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        aria-pressed={lang === l.code}
                        onClick={() => {
                          setLang(l.code);
                          setVoiceLanguage(l.code);
                        }}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-colors ${
                          lang === l.code
                            ? 'bg-dark-primary-container/25 text-dark-primary'
                            : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Heading */}
                <header className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 self-start px-2.5 py-1 rounded-full bg-dark-primary-container/10 border border-dark-primary/25">
                      <span className="w-1.5 h-1.5 rounded-full bg-dark-primary animate-pulse" aria-hidden="true" />
                      <span className="text-[11px] font-medium text-dark-primary uppercase tracking-wider">
                        Secure APMC Access
                      </span>
                    </div>
                    <VoiceSummaryButton
                      voiceId="login-welcome-voice"
                      compact
                      label="Voice Guide"
                      summaryText={`Namaskara! Welcome to SUCHAK Agricultural Market Intelligence. ${dict.subtitle}`}
                    />
                  </div>
                  <h1 className="font-headline text-2xl font-bold text-dark-on-surface mt-1">
                    {lang === 'kn' ? (
                      <>
                        <span className="bg-gradient-to-r from-dark-primary to-dark-secondary bg-clip-text text-transparent">
                          ಸೂಚಕ್‌ಗೆ
                        </span>{' '}
                        ಸೈನ್ ಇನ್ ಮಾಡಿ
                      </>
                    ) : lang === 'hi' ? (
                      <>
                        <span className="bg-gradient-to-r from-dark-primary to-dark-secondary bg-clip-text text-transparent">
                          SUCHAK
                        </span>{' '}
                        में साइन इन करें
                      </>
                    ) : (
                      <>
                        Sign in to{' '}
                        <span className="bg-gradient-to-r from-dark-primary to-dark-secondary bg-clip-text text-transparent">
                          SUCHAK
                        </span>
                      </>
                    )}
                  </h1>
                  <p className="font-body text-sm text-dark-on-surface-variant">{dict.subtitle}</p>
                </header>

                {/* Role Cards */}
                <div className="grid grid-cols-2 gap-3" role="tablist" aria-label="Account role">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={role === 'fpo'}
                    onClick={() => handleRoleSwitch('fpo')}
                    className={`group text-left p-3 rounded-lg border transition-all ${
                      role === 'fpo'
                        ? 'bg-gradient-to-br from-dark-primary-container/20 to-dark-secondary-container/10 border-dark-primary/50 shadow-sm'
                        : 'bg-dark-surface-container-lowest/60 border-dark-outline-variant/60 hover:border-dark-outline-variant hover:bg-dark-surface-container/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span
                        className={`w-7 h-7 rounded-md flex items-center justify-center ${
                          role === 'fpo'
                            ? 'bg-dark-primary-container/20 text-dark-primary'
                            : 'bg-dark-surface-container text-dark-on-surface-variant'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          agriculture
                        </span>
                      </span>
                      <span
                        className={`material-symbols-outlined text-[16px] text-dark-primary transition-opacity ${
                          role === 'fpo' ? 'opacity-100' : 'opacity-0'
                        }`}
                        aria-hidden="true"
                      >
                        check_circle
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-dark-on-surface">Farmer / FPO</div>
                    <div className="text-[11px] text-dark-on-surface-variant">Mandi routing &amp; alerts</div>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={role === 'analyst'}
                    onClick={() => handleRoleSwitch('analyst')}
                    className={`group text-left p-3 rounded-lg border transition-all ${
                      role === 'analyst'
                        ? 'bg-gradient-to-br from-dark-primary-container/20 to-dark-secondary-container/10 border-dark-primary/50 shadow-sm'
                        : 'bg-dark-surface-container-lowest/60 border-dark-outline-variant/60 hover:border-dark-outline-variant hover:bg-dark-surface-container/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span
                        className={`w-7 h-7 rounded-md flex items-center justify-center ${
                          role === 'analyst'
                            ? 'bg-dark-primary-container/20 text-dark-primary'
                            : 'bg-dark-surface-container text-dark-on-surface-variant'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          analytics
                        </span>
                      </span>
                      <span
                        className={`material-symbols-outlined text-[16px] text-dark-primary transition-opacity ${
                          role === 'analyst' ? 'opacity-100' : 'opacity-0'
                        }`}
                        aria-hidden="true"
                      >
                        check_circle
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-dark-on-surface">Trader / Analyst</div>
                    <div className="text-[11px] text-dark-on-surface-variant">Forecasts &amp; spreads</div>
                  </button>
                </div>

                {/* Auth Method Switcher */}
                <div
                  className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-dark-surface-container-lowest/90 border border-dark-outline-variant/60"
                  role="tablist"
                  aria-label="Sign-in method"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMethod === 'password'}
                    onClick={() => handleMethodSwitch('password')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md text-xs font-medium transition-all ${
                      authMethod === 'password'
                        ? 'bg-dark-surface-container text-dark-primary border border-dark-outline-variant/60'
                        : 'border border-transparent text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      lock
                    </span>
                    <span>Password</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMethod === 'otp'}
                    onClick={() => handleMethodSwitch('otp')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md text-xs font-medium transition-all ${
                      authMethod === 'otp'
                        ? 'bg-dark-surface-container text-dark-primary border border-dark-outline-variant/60'
                        : 'border border-transparent text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      sms
                    </span>
                    <span>Mobile OTP</span>
                  </button>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-dark-on-surface">{dict.emailLabel}</span>
                    <div className="relative flex items-center">
                      <span
                        className="material-symbols-outlined text-dark-primary/80 text-[18px] absolute left-3.5 pointer-events-none"
                        aria-hidden="true"
                      >
                        mail
                      </span>
                      <input
                        type="text"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="name@fpo-karnataka.in or +91 98450 12345"
                        required
                        className="w-full rounded-lg border border-dark-outline-variant/80 bg-dark-surface-container-lowest/85 pl-10 pr-3.5 py-2.5 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none focus:ring-2 focus:ring-dark-primary/20 transition-colors"
                      />
                    </div>
                  </label>

                  {authMethod === 'password' ? (
                    <div className="flex flex-col gap-3.5">
                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-dark-on-surface">{dict.pwLabel}</span>
                        <div className="relative flex items-center">
                          <span
                            className="material-symbols-outlined text-dark-primary/80 text-[18px] absolute left-3.5 pointer-events-none"
                            aria-hidden="true"
                          >
                            lock
                          </span>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            required
                            className="w-full rounded-lg border border-dark-outline-variant/80 bg-dark-surface-container-lowest/85 pl-10 pr-11 py-2.5 text-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none focus:ring-2 focus:ring-dark-primary/20 transition-colors"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((s) => !s)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 w-8 h-8 rounded-md text-dark-on-surface-variant hover:text-dark-on-surface flex items-center justify-center transition-colors"
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              {showPassword ? 'visibility_off' : 'visibility'}
                            </span>
                          </button>
                        </div>
                      </label>

                      <div className="flex items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={keepSignedIn}
                            onChange={(e) => setKeepSignedIn(e.target.checked)}
                            className="rounded border-dark-outline-variant bg-dark-surface-container-lowest text-dark-primary-container focus:ring-dark-primary"
                          />
                          <span className="text-xs text-dark-on-surface-variant">Keep me signed in</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setStatus({
                              type: 'ok',
                              text: 'Password reset link dispatched to your registered email.',
                            })
                          }
                          className="text-xs font-medium text-dark-primary hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-dark-on-surface">{dict.otpLabel}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setStatus({
                              type: 'ok',
                              text: 'Fresh demo OTP dispatched to +91 98450 •••••.',
                            })
                          }
                          className="text-dark-primary text-xs font-medium hover:underline"
                        >
                          Resend OTP
                        </button>
                      </div>
                      <div className="grid grid-cols-6 gap-2" role="group" aria-label="6-digit OTP">
                        {otpDigits.map((digit, idx) => (
                          <input
                            key={idx}
                            ref={(el) => {
                              otpRefs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            maxLength={1}
                            value={digit}
                            onChange={(e) => handleOtpChange(idx, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Backspace' && !digit && idx > 0) {
                                otpRefs.current[idx - 1]?.focus();
                              }
                            }}
                            aria-label={`OTP digit ${idx + 1}`}
                            className="w-full text-center rounded-lg border border-dark-outline-variant/80 bg-dark-surface-container-lowest/85 py-2.5 font-mono text-base text-dark-on-surface focus:border-dark-primary focus:outline-none focus:ring-2 focus:ring-dark-primary/20"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {status && (
                    <div
                      className={`rounded-lg px-3.5 py-2.5 border flex items-center gap-2 text-xs ${
                        status.type === 'err'
                          ? 'bg-red-950/50 border-red-500/40 text-red-200'
                          : 'bg-dark-primary-container/15 border-dark-primary/35 text-dark-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {status.type === 'err' ? 'error' : 'check_circle'}
                      </span>
                      <span>{status.text}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="suchak-btn-sheen w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary text-sm font-semibold shadow-md hover:opacity-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                  >
                    <span>{submitting ? 'Signing in...' : authMethod === 'otp' ? dict.otpCta : dict.cta}</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>

                  {/* Instant Demo Shortcut */}
                  <div className="rounded-lg bg-dark-surface-container-lowest/75 border border-dark-outline-variant/50 p-2.5 flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-dark-on-surface-variant text-xs">
                      <span className="material-symbols-outlined text-[15px] text-dark-secondary" aria-hidden="true">
                        bolt
                      </span>
                      <span>Instant Demo:</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          handleRoleSwitch('fpo');
                          void performLogin('fpo', 'raghavendra.k@kalaburagi-fpo.in');
                        }}
                        className="px-2.5 py-1 rounded-full bg-dark-primary-container/15 border border-dark-primary/30 text-dark-primary hover:bg-dark-primary-container/25 text-[11px] font-medium transition-colors"
                      >
                        Kalaburagi FPO
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          handleRoleSwitch('analyst');
                          void performLogin('analyst', 'ananya.rao@suchak-analytics.in');
                        }}
                        className="px-2.5 py-1 rounded-full bg-dark-secondary-container/15 border border-dark-secondary/30 text-dark-secondary hover:bg-dark-secondary-container/25 text-[11px] font-medium transition-colors"
                      >
                        Market Analyst
                      </button>
                    </div>
                  </div>
                </form>
              </div>

              <footer className="pt-3 flex flex-wrap items-center justify-between gap-2 border-t border-dark-outline-variant/40">
                <span className="text-xs text-dark-on-surface-variant">
                  New FPO or APMC partner?{' '}
                  <button
                    type="button"
                    onClick={() =>
                      setStatus({
                        type: 'ok',
                        text: 'FPO onboarding request logged. Karnataka team responds within 24h.',
                      })
                    }
                    className="text-dark-primary font-semibold hover:underline"
                  >
                    Request access
                  </button>
                </span>
                <span className="font-mono text-xs text-dark-on-surface-variant tabular-nums">
                  Karnataka APMC
                </span>
              </footer>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
