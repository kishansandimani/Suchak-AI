import { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { TrustScoreProfile } from '../lib/api.ts';
import { trOrganization, trProfileName, useI18n } from '../lib/i18n.ts';

function useAnimatedNumber(target: number, durationMs = 900) {
  const [display, setDisplay] = useState(0);
  const prevRef = useRef(0);

  useEffect(() => {
    const startVal = prevRef.current;
    const diff = target - startVal;
    if (diff === 0) {
      setDisplay(target);
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      prevRef.current = target;
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = Math.round(startVal + diff * eased);
      setDisplay(current);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = target;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

function getTierLabel(tierKey: TrustScoreProfile['tierKey'], t: ReturnType<typeof useI18n>['t']) {
  if (tierKey === 'gold') return t.trust.tierGold;
  if (tierKey === 'trusted') return t.trust.tierTrusted;
  return t.trust.tierVerified;
}

function getPillarLabel(
  key: TrustScoreProfile['pillars'][number]['key'],
  t: ReturnType<typeof useI18n>['t']
) {
  switch (key) {
    case 'kyc':
      return t.trust.pillarKyc;
    case 'reporting':
      return t.trust.pillarReporting;
    case 'reliability':
      return t.trust.pillarReliability;
    case 'community':
      return t.trust.pillarCommunity;
  }
}

export function TrustRadialGauge({
  score,
  size = 148,
  pulseKey = 0,
  scoreOutOfLabel,
}: {
  score: number;
  size?: number;
  pulseKey?: number;
  scoreOutOfLabel: string;
}) {
  const uid = useId().replace(/:/g, '');
  const gradId = `trustGrad-${uid}`;
  const glowId = `trustGlow-${uid}`;
  const animatedScore = useAnimatedNumber(score, 950);

  const cx = 74;
  const cy = 74;
  const r = 54;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));
  const targetOffset = circumference * (1 - clamped / 100);

  return (
    <div
      className="relative flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 148 148" className="w-full h-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#57F1DB" />
            <stop offset="55%" stopColor="#2DD4BF" />
            <stop offset="100%" stopColor="#7BD0FF" />
          </linearGradient>
          <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Celebration ripple when endorsed */}
        {pulseKey > 0 && (
          <circle
            key={pulseKey}
            cx={cx}
            cy={cy}
            r={r + 4}
            fill="none"
            stroke="#57F1DB"
            strokeWidth="2.5"
            className="suchak-trust-ripple"
          />
        )}

        {/* Outer rotating orbital ring */}
        <g className="suchak-trust-orbit">
          <circle
            cx={cx}
            cy={cy}
            r={66}
            fill="none"
            stroke="#233242"
            strokeWidth="1"
            strokeDasharray="3 6"
          />
          <circle cx={cx} cy={8} r="2.6" fill="#57F1DB" opacity="0.85" />
          <circle cx={cx} cy={140} r="2" fill="#7BD0FF" opacity="0.7" />
        </g>

        {/* Counter-rotating inner precision ticks */}
        <g className="suchak-trust-orbit-reverse">
          <circle
            cx={cx}
            cy={cy}
            r={44}
            fill="none"
            stroke="#233242"
            strokeWidth="1"
            strokeDasharray="1.5 5.5"
            opacity="0.75"
          />
        </g>

        {/* Track */}
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#17202A" strokeWidth="9" />

        {/* Animated Trust Arc */}
        <motion.circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 1.05, ease: [0.16, 1, 0.3, 1] }}
          transform={`rotate(-90 ${cx} ${cy})`}
          filter={`url(#${glowId})`}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-3xl font-bold text-dark-on-surface tabular-nums leading-none">
          {animatedScore}
        </span>
        <span className="font-mono text-[11px] text-dark-primary mt-1 tabular-nums">
          {scoreOutOfLabel}
        </span>
      </div>
    </div>
  );
}

export function TrustScoreTopbarButton({
  profile,
  onClick,
}: {
  profile: TrustScoreProfile | null;
  onClick: () => void;
}) {
  const { t } = useI18n();
  const score = profile?.overallScore ?? 91;
  const animated = useAnimatedNumber(score, 750);
  const r = 13;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, score)) / 100);

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -1, scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      title={t.trust.badgeTitle}
      aria-label={`${t.trust.badgeTitle}: ${score}`}
      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-dark-surface-container border border-dark-primary/35 hover:border-dark-primary/70 transition-colors"
    >
      <span className="relative w-7 h-7 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 32 32" className="w-7 h-7 -rotate-90" aria-hidden="true">
          <circle cx="16" cy="16" r={r} fill="none" stroke="#1F2B38" strokeWidth="2.8" />
          <motion.circle
            cx="16"
            cy="16"
            r={r}
            fill="none"
            stroke="#57F1DB"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <span className="absolute font-mono text-[10px] font-bold text-dark-primary tabular-nums">
          {animated}
        </span>
      </span>
      <span className="hidden md:flex flex-col items-start leading-tight">
        <span className="font-label text-[10px] text-dark-on-surface-variant">
          {t.trust.badgeTitle}
        </span>
        <span className="font-label text-[11px] font-semibold text-dark-primary">
          {profile ? getTierLabel(profile.tierKey, t) : t.trust.tierGold}
        </span>
      </span>
    </motion.button>
  );
}

export function PublicTrustScoreCard({
  profile,
  loading,
  endorsing,
  pulseKey,
  lastDelta,
  onEndorse,
  onOpenModal,
}: {
  profile: TrustScoreProfile | null;
  loading: boolean;
  endorsing: boolean;
  pulseKey: number;
  lastDelta: number | null;
  onEndorse: () => void;
  onOpenModal: () => void;
}) {
  const { lang, t } = useI18n();

  if (loading) {
    return (
      <section className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 animate-pulse">
        <div className="h-36 flex items-center justify-center text-sm text-dark-on-surface-variant">
          {t.trust.loadingTrust}
        </div>
      </section>
    );
  }

  if (!profile) return null;

  const tierLabel = getTierLabel(profile.tierKey, t);
  const roleLabel = profile.role === 'analyst' ? t.trust.roleAnalyst : t.trust.roleFpo;

  return (
    <motion.section
      aria-label={t.trust.cardTitle}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
      className="suchak-card-enhanced rounded-xl bg-dark-surface-container-low border border-dark-outline-variant/60 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
    >
      {/* Left: Animated Gauge & Public Identity */}
      <div className="lg:col-span-5 flex flex-col sm:flex-row items-center gap-5">
        <div className="relative">
          <TrustRadialGauge
            score={profile.overallScore}
            size={148}
            pulseKey={pulseKey}
            scoreOutOfLabel={t.trust.scoreOutOf}
          />
          <AnimatePresence>
            {lastDelta !== null && pulseKey > 0 && (
              <motion.div
                key={`delta-${pulseKey}`}
                initial={{ opacity: 0, y: 8, scale: 0.8 }}
                animate={{ opacity: 1, y: -12, scale: 1 }}
                exit={{ opacity: 0, y: -24 }}
                transition={{ duration: 0.6 }}
                className="absolute -top-2 right-0 px-2 py-0.5 rounded-md bg-success-container text-on-success-container font-mono text-xs font-semibold shadow-md pointer-events-none"
              >
                {lastDelta > 0 ? `+${lastDelta}` : '+1 ✓'}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex flex-col gap-2 text-center sm:text-left min-w-0">
          <div className="flex items-center justify-center sm:justify-start gap-2">
            <span className="material-symbols-outlined text-dark-primary text-[20px]" aria-hidden="true">
              verified_user
            </span>
            <h2 className="font-headline text-headline-sm text-dark-on-surface">
              {t.trust.cardTitle}
            </h2>
          </div>

          <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">
            {t.trust.cardSub}
          </p>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1 text-xs text-dark-on-surface">
            <span className="font-semibold">{trProfileName(profile.displayName, lang)}</span>
            <span aria-hidden="true" className="text-dark-on-surface-variant">·</span>
            <span className="text-dark-on-surface-variant">{trOrganization(profile.organization, lang)}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1 text-xs text-dark-on-surface-variant">
            <span className="font-semibold text-dark-primary">{tierLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{t.trust.topPercentile(profile.percentile)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-dark-secondary">{profile.publicHandle}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1 text-xs font-mono text-dark-on-surface-variant tabular-nums">
            <span>{roleLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{t.trust.endorsements(profile.endorsementsCount)}</span>
            <span aria-hidden="true">·</span>
            <span>{t.trust.verifiedBatches(profile.verifiedBatches)}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
            <motion.button
              type="button"
              disabled={endorsing}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={onEndorse}
              className="suchak-btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary text-xs font-label font-semibold disabled:opacity-55"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                thumb_up
              </span>
              <span>{endorsing ? t.trust.endorsingBtn : t.trust.endorseBtn}</span>
            </motion.button>

            <button
              type="button"
              onClick={onOpenModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary/50 text-xs font-label font-medium transition-colors"
            >
              <span className="material-symbols-outlined text-[16px] text-dark-secondary" aria-hidden="true">
                badge
              </span>
              <span>{t.trust.publicProfileBtn}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right: Animated 4-Pillar Trust Breakdown */}
      <div className="lg:col-span-7 flex flex-col gap-3.5 lg:border-l lg:border-dark-outline-variant/50 lg:pl-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-label text-label-lg text-dark-on-surface">{t.trust.pillarsTitle}</h3>
          <span className="font-mono text-xs text-dark-on-surface-variant tabular-nums">
            {t.trust.onTimeRate(profile.onTimeRatePct)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {profile.pillars.map((pillar, idx) => {
            const barColors = [
              'from-dark-primary to-dark-primary-container',
              'from-dark-secondary to-secondary-70',
              'from-dark-primary-container to-dark-secondary',
              'from-emerald-400 to-dark-primary',
            ];
            return (
              <motion.div
                key={pillar.key}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.08 * idx, duration: 0.35 }}
                className="flex flex-col gap-1.5"
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-label text-dark-on-surface truncate">
                    {getPillarLabel(pillar.key, t)}
                  </span>
                  <span className="font-mono text-dark-primary font-semibold tabular-nums shrink-0">
                    {pillar.score}/100
                  </span>
                </div>

                <div className="w-full h-2.5 rounded-full bg-dark-surface-container overflow-hidden border border-dark-outline-variant/40">
                  <motion.div
                    className={`h-full rounded-full bg-gradient-to-r ${barColors[idx % barColors.length]} suchak-trust-bar-sheen`}
                    initial={{ width: '0%' }}
                    animate={{ width: `${Math.max(4, Math.min(100, pillar.score))}%` }}
                    transition={{
                      delay: 0.14 + 0.08 * idx,
                      duration: 0.85,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-dark-on-surface-variant font-mono tabular-nums">
                  <span>{t.trust.weightLabel(pillar.weightPct)}</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
}

export function TrustScoreModal({
  isOpen,
  profile,
  endorsing,
  pulseKey,
  toastMessage,
  onClose,
  onEndorse,
}: {
  isOpen: boolean;
  profile: TrustScoreProfile | null;
  endorsing: boolean;
  pulseKey: number;
  toastMessage: string | null;
  onClose: () => void;
  onEndorse: () => void;
}) {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);

  const handleCopyPublicLink = async () => {
    if (!profile) return;
    const shareUrl = `${window.location.origin}/?partner=${encodeURIComponent(profile.publicHandle)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && profile && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trust-modal-title"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-xl bg-dark-surface-container-low border border-dark-primary/35 shadow-2xl overflow-hidden"
          >
            <header className="px-6 py-4 border-b border-dark-outline-variant/60 flex items-start justify-between gap-4">
              <div>
                <h2 id="trust-modal-title" className="font-headline text-headline-sm text-dark-on-surface">
                  {t.trust.modalTitle}
                </h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">
                  {t.trust.modalSub}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t.trust.closeBtn}
                className="p-1.5 rounded-DEFAULT text-dark-on-surface-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </header>

            <div className="p-6 flex flex-col gap-6">
              <div className="flex flex-col sm:flex-row items-center gap-5">
                <TrustRadialGauge
                  score={profile.overallScore}
                  size={140}
                  pulseKey={pulseKey}
                  scoreOutOfLabel={t.trust.scoreOutOf}
                />
                <div className="flex flex-col gap-1.5 text-center sm:text-left min-w-0">
                  <div className="font-headline text-xl font-bold text-dark-on-surface">
                    {trProfileName(profile.displayName, lang)}
                  </div>
                  <div className="text-sm text-dark-on-surface-variant">{trOrganization(profile.organization, lang)}</div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-dark-primary font-medium mt-1">
                    <span>{getTierLabel(profile.tierKey, t)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-dark-secondary">{profile.publicHandle}</span>
                  </div>
                </div>
              </div>

              {/* Clean unboxed key public verification metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-dark-outline-variant/50">
                <div>
                  <div className="text-[11px] text-dark-on-surface-variant">{t.trust.metricBatches}</div>
                  <div className="font-mono text-lg font-semibold text-dark-on-surface tabular-nums mt-0.5">
                    {profile.verifiedBatches}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-dark-on-surface-variant">{t.trust.metricDispatch}</div>
                  <div className="font-mono text-lg font-semibold text-dark-primary tabular-nums mt-0.5">
                    {profile.onTimeRatePct}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-dark-on-surface-variant">{t.trust.metricEndorsements}</div>
                  <div className="font-mono text-lg font-semibold text-dark-secondary tabular-nums mt-0.5">
                    {profile.endorsementsCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-dark-on-surface-variant">{t.trust.metricRank}</div>
                  <div className="font-mono text-lg font-semibold text-dark-on-surface tabular-nums mt-0.5">
                    Top {profile.percentile}%
                  </div>
                </div>
              </div>

              {/* Breakdown bars */}
              <div className="space-y-3">
                {profile.pillars.map((pillar, idx) => (
                  <div key={pillar.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-dark-on-surface font-medium">
                        {getPillarLabel(pillar.key, t)}
                      </span>
                      <span className="font-mono text-dark-primary font-semibold tabular-nums">
                        {pillar.score}/100
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-dark-surface-container overflow-hidden">
                      <motion.div
                        className="h-full rounded-full bg-gradient-to-r from-dark-primary-container to-secondary-70 suchak-trust-bar-sheen"
                        initial={{ width: '0%' }}
                        animate={{ width: `${pillar.score}%` }}
                        transition={{ delay: 0.08 * idx, duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {toastMessage && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-xs text-dark-primary bg-success-container/60 border border-dark-primary/35 rounded-DEFAULT px-3 py-2 flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-[16px]">check_circle</span>
                  <span>{toastMessage}</span>
                </motion.div>
              )}
            </div>

            <footer className="px-6 py-4 bg-dark-surface-container-lowest/70 border-t border-dark-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => void handleCopyPublicLink()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary/50 text-xs font-label font-medium transition-colors"
              >
                <span className="material-symbols-outlined text-[16px] text-dark-secondary">
                  {copied ? 'check' : 'share'}
                </span>
                <span>{copied ? t.trust.copiedProfileBtn : t.trust.copyProfileBtn}</span>
              </button>

              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  disabled={endorsing}
                  whileTap={{ scale: 0.97 }}
                  onClick={onEndorse}
                  className="suchak-btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary text-xs font-label font-semibold disabled:opacity-55"
                >
                  <span className="material-symbols-outlined text-[16px]">verified</span>
                  <span>{endorsing ? t.trust.endorsingBtn : t.trust.endorseBtn}</span>
                </motion.button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-DEFAULT text-xs font-label text-dark-on-surface-variant hover:text-dark-on-surface"
                >
                  {t.trust.closeBtn}
                </button>
              </div>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
