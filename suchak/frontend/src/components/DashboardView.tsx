import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { api, type DashboardResponse, type ForecastResponse, type TrustScoreProfile, type WeatherForecastResponse } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import {
  trAlertExplanation,
  trCategory,
  trCrop,
  trDistrict,
  trImbalance,
  trMarket,
  trModel,
  trProfileFirstName,
  trRegion,
  trRisk,
  trWeatherCondition,
  trWindCardinal,
  useI18n,
} from '../lib/i18n.ts';
import { ForecastChart, MultiLineTrendChart } from './Charts.tsx';
import { CropVisual } from './CropVisual.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';
import { PublicTrustScoreCard } from './PublicTrustScore.tsx';
import type { SectionId } from '../App.tsx';

export function DashboardView({
  userName,
  onSelectCrop,
  onNavigate,
  trustProfile = null,
  trustLoading = false,
  trustEndorsing = false,
  trustPulseKey = 0,
  trustLastDelta = null,
  onEndorseTrust,
  onOpenTrustModal,
}: {
  userName: string;
  onSelectCrop: (slug: string) => void;
  onNavigate: (tab: SectionId) => void;
  trustProfile?: TrustScoreProfile | null;
  trustLoading?: boolean;
  trustEndorsing?: boolean;
  trustPulseKey?: number;
  trustLastDelta?: number | null;
  onEndorseTrust?: () => void;
  onOpenTrustModal?: () => void;
}) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chartCrop, setChartCrop] = useState<string>('chilli');
  const [cropForecast, setCropForecast] = useState<ForecastResponse | null>(null);
  const [weather, setWeather] = useState<WeatherForecastResponse | null>(null);
  const [moverFilter, setMoverFilter] = useState<'all' | 'up' | 'down'>('all');
  const [tableViewMode, setTableViewMode] = useState<'matrix' | 'flat'>('matrix');
  const [tableCropFilter, setTableCropFilter] = useState<string>('all');
  const [tableSearch, setTableSearch] = useState<string>('');
  const [flatSortKey, setFlatSortKey] = useState<'modalPrice' | 'deltaFromAvgPct' | 'change7dPct' | 'arrivalsQtl'>('modalPrice');
  const [flatSortDir, setFlatSortDir] = useState<'desc' | 'asc'>('desc');
  const { lang, t } = useI18n();
  const qtlUnit = lang === 'kn' ? 'ಕ್ವಿಂ' : lang === 'hi' ? 'क्विं' : 'qt';

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.fetchDashboard();
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load market overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    let active = true;
    api
      .fetchWeather(undefined, lang)
      .then((res) => {
        if (active) setWeather(res);
      })
      .catch(() => {
        if (active) setWeather(null);
      });
    return () => {
      active = false;
    };
  }, [lang]);

  useEffect(() => {
    if (chartCrop === 'all_staples') {
      setCropForecast(null);
      return;
    }
    api
      .fetchForecast(chartCrop, undefined, 'daily', 14)
      .then((res) => setCropForecast(res))
      .catch(() => setCropForecast(null));
  }, [chartCrop]);

  const filteredMovements = useMemo(() => {
    if (!data) return [];
    if (moverFilter === 'up') return data.movements.filter((m) => m.changePct >= 0);
    if (moverFilter === 'down') return data.movements.filter((m) => m.changePct < 0);
    return data.movements;
  }, [data, moverFilter]);

  const marketTrend7d = useMemo(() => {
    if (!data || data.movements.length === 0) return { avgPct: 0, up: 0, down: 0 };
    const up = data.movements.filter((m) => m.changePct >= 0).length;
    const down = data.movements.length - up;
    const avgPct =
      Math.round((data.movements.reduce((s, m) => s + m.changePct, 0) / data.movements.length) * 10) / 10;
    return { avgPct, up, down };
  }, [data]);

  const filteredDistrictComparison = useMemo(() => {
    const groups = data?.districtComparison ?? [];
    const q = tableSearch.trim().toLowerCase();
    return groups
      .filter((g) => tableCropFilter === 'all' || g.cropSlug === tableCropFilter)
      .map((g) => {
        if (!q) return g;
        const cropMatches =
          g.cropName.toLowerCase().includes(q) ||
          g.category.toLowerCase().includes(q) ||
          trCrop(g.cropSlug, lang).toLowerCase().includes(q) ||
          trCategory(g.category, lang).toLowerCase().includes(q);
        if (cropMatches) return g;
        const matchedDistricts = g.districts.filter(
          (d) =>
            d.districtName.toLowerCase().includes(q) ||
            d.marketName.toLowerCase().includes(q) ||
            d.region.toLowerCase().includes(q) ||
            trDistrict(d.districtName, lang).toLowerCase().includes(q) ||
            trMarket(d.marketName, lang).toLowerCase().includes(q) ||
            trRegion(d.region, lang).toLowerCase().includes(q)
        );
        return { ...g, districts: matchedDistricts };
      })
      .filter((g) => g.districts.length > 0);
  }, [data, tableCropFilter, tableSearch, lang]);

  const maxMatrixDistrictCols = useMemo(() => {
    const maxLen = filteredDistrictComparison.reduce((m, g) => Math.max(m, g.districts.length), 0);
    return Math.max(3, Math.min(5, maxLen));
  }, [filteredDistrictComparison]);

  const flatDistrictRows = useMemo(() => {
    const rows = filteredDistrictComparison.flatMap((g) =>
      g.districts.map((d) => ({
        ...d,
        cropSlug: g.cropSlug,
        cropName: g.cropName,
        category: g.category,
        stateAvgModal: g.stateAvgModal,
      }))
    );
    const dir = flatSortDir === 'desc' ? -1 : 1;
    return rows.sort((a, b) => (a[flatSortKey] - b[flatSortKey]) * dir);
  }, [filteredDistrictComparison, flatSortKey, flatSortDir]);

  const toggleFlatSort = (key: 'modalPrice' | 'deltaFromAvgPct' | 'change7dPct' | 'arrivalsQtl') => {
    if (flatSortKey === key) {
      setFlatSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setFlatSortKey(key);
      setFlatSortDir('desc');
    }
  };

  const voiceSummary = useMemo(() => {
    if (!data) return '';
    const { kpis, movements, alerts, districtComparison } = data;
    const top = movements[0];
    const highRisk = alerts.filter((a) => a.riskLevel === 'High').length;
    const widestSpread = [...(districtComparison ?? [])].sort((a, b) => b.spreadPct - a.spreadPct)[0];

    if (lang === 'kn') {
      const parts = [
        `${kpis.latestDate} ರ SUCHAK ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಸಾರಾಂಶ.`,
        `${kpis.marketsMonitored} ಕರ್ನಾಟಕ ಎಪಿಎಂಸಿ ಮಾರುಕಟ್ಟೆಗಳಲ್ಲಿ ${kpis.cropsMonitored} ಬೆಳೆಗಳನ್ನು ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡಲಾಗುತ್ತಿದೆ. ಸರಾಸರಿ ಮಾದರಿ ಬೆಲೆ ಪ್ರತಿ ಕ್ವಿಂಟಲ್‌ಗೆ ₹${kpis.avgModalPrice.toLocaleString('en-IN')}.`,
      ];
      if (kpis.highestCrop) {
        parts.push(
          `ಗರಿಷ್ಠ ಬೆಲೆ ${trMarket(kpis.highestCrop.marketName, 'kn')} ನಲ್ಲಿ ${trCrop(kpis.highestCrop.cropName, 'kn')} ₹${kpis.highestCrop.modalPrice.toLocaleString('en-IN')}.`
        );
      }
      if (top) {
        parts.push(`7 ದಿನಗಳ ಪ್ರಮುಖ ಬದಲಾವಣೆ ${trCrop(top.slug, 'kn')} (${top.changePct >= 0 ? '+' : ''}${top.changePct}%).`);
      }
      parts.push(`ಒಟ್ಟು ${alerts.length} ಪೂರೈಕೆ-ಬೇಡಿಕೆ ಎಚ್ಚರಿಕೆಗಳು ಸಕ್ರಿಯವಾಗಿವೆ (${highRisk} ಹೆಚ್ಚು ಅಪಾಯ).`);
      return parts.join(' ');
    }

    if (lang === 'hi') {
      const parts = [
        `${kpis.latestDate} का SUCHAK डैशबोर्ड सारांश।`,
        `${kpis.marketsMonitored} कर्नाटक एपीएमसी मंडियों में ${kpis.cropsMonitored} फसलों की निगरानी हो रही है, औसत मॉडल भाव ₹${kpis.avgModalPrice.toLocaleString('en-IN')} प्रति क्विंटल है।`,
      ];
      if (kpis.highestCrop) {
        parts.push(
          `सबसे ऊंचा भाव ${trMarket(kpis.highestCrop.marketName, 'hi')} में ${trCrop(kpis.highestCrop.cropName, 'hi')} ₹${kpis.highestCrop.modalPrice.toLocaleString('en-IN')} प्रति क्विंटल है।`
        );
      }
      if (top) {
        parts.push(`7-दिन का शीर्ष बदलाव ${trCrop(top.slug, 'hi')} (${top.changePct >= 0 ? '+' : ''}${top.changePct}%) है।`);
      }
      parts.push(`${alerts.length} आपूर्ति-मांग अलर्ट सक्रिय हैं, जिनमें ${highRisk} उच्च जोखिम संकेत हैं।`);
      return parts.join(' ');
    }

    const parts = [
      `SUCHAK Dashboard overview for ${kpis.latestDate}.`,
      `${kpis.cropsMonitored} crops monitored across ${kpis.marketsMonitored} Karnataka APMC markets, with an average modal price of Rupees ${kpis.avgModalPrice.toLocaleString('en-IN')} per quintal.`,
    ];
    if (kpis.highestCrop) {
      parts.push(
        `Highest price is ${kpis.highestCrop.cropName} at ${kpis.highestCrop.marketName} for Rupees ${kpis.highestCrop.modalPrice.toLocaleString('en-IN')} per quintal.`
      );
    }
    if (widestSpread && widestSpread.districts.length >= 2) {
      const hi = widestSpread.districts[0];
      const lo = widestSpread.districts[widestSpread.districts.length - 1];
      parts.push(
        `Widest cross-district modal variation is ${widestSpread.cropName} at ${widestSpread.spreadPct} percent, ranging from Rupees ${lo.modalPrice.toLocaleString('en-IN')} in ${lo.districtName} to Rupees ${hi.modalPrice.toLocaleString('en-IN')} in ${hi.districtName}.`
      );
    }
    if (top) {
      parts.push(
        `Top 7-day movement is ${top.name} at ${top.changePct >= 0 ? 'plus ' : ''}${top.changePct} percent.`
      );
    }
    parts.push(`${alerts.length} supply-demand alerts are active, including ${highRisk} high-risk signals.`);
    return parts.join(' ');
  }, [data, lang]);

  useRegisterPageVoiceSummary(voiceSummary);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-44 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-28 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl" />
          ))}
        </div>
        <div className="h-80 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-dark-surface-container-low border border-dark-error/40 rounded-xl p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-base font-semibold text-dark-on-surface">
            {t.dash.loadingErrorTitle}
          </h2>
          <p className="text-sm text-dark-error mt-1">{error || 'No response from market intelligence API'}</p>
        </div>
        <button
          onClick={load}
          className="px-4 py-2 text-sm font-semibold bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary rounded-DEFAULT"
        >
          {t.dash.retry}
        </button>
      </div>
    );
  }

  const { kpis, movements, trendSeries, alerts, recentActivity, districtComparison = [], dataDisclaimer } = data;
  const firstName = trProfileFirstName(userName, lang);
  const topMover = movements[0];
  const highRiskCount = alerts.filter((a) => a.riskLevel === 'High').length;

  return (
    <div className="flex flex-col gap-6">
      {/* Hero Welcome Banner */}
      <section className="suchak-card-enhanced relative overflow-hidden rounded-xl bg-dark-surface-container-low border border-dark-outline-variant/60 shadow-sm grid grid-cols-1 lg:grid-cols-12 items-center">
        <div className="lg:col-span-8 p-6 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="suchak-shimmer-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary">
              <span className="material-symbols-outlined text-[15px]">auto_awesome</span>
              <span className="font-label text-label-sm">{t.dash.marketBrief}</span>
            </span>
            <span className="font-body text-body-sm text-dark-on-surface-variant">
              {t.dash.latestRecord} {kpis.latestDate} · {kpis.totalRecords.toLocaleString('en-IN')} {t.dash.observations}
            </span>
          </div>

          <h1 className="font-headline text-headline-lg text-dark-on-surface text-balance">
            {t.dash.welcomePrefix} {firstName} — {kpis.marketsMonitored} {t.dash.activeAcross} {kpis.cropsMonitored} {t.dash.cropsWord}
          </h1>

          <p className="font-body text-body-md text-dark-on-surface-variant max-w-prose text-pretty">
            {topMover
              ? t.dash.topMoverSentence(
                  trCrop(topMover.slug, lang),
                  `${topMover.changePct >= 0 ? '+' : ''}${topMover.changePct}%`,
                  topMover.currentModalAvg.toLocaleString('en-IN'),
                  alerts.length
                )
              : t.dash.fallbackBrief}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('forecast')}
              className="suchak-btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">trending_up</span>
              <span className="font-label text-label-lg">{t.dash.openForecast}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('recommend')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-dark-surface-container text-dark-primary border border-dark-outline-variant hover:bg-dark-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">route</span>
              <span className="font-label text-label-lg">{t.dash.findBestMandi}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('crops')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-dark-surface-container text-dark-on-surface border border-dark-outline-variant hover:bg-dark-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">eco</span>
              <span className="font-label text-label-lg">{t.dash.selectCropMarket}</span>
            </button>
            <VoiceSummaryButton
              voiceId="dashboard-voice-summary"
              label={t.dash.speakBrief}
              summaryText={voiceSummary}
            />
          </div>
        </div>

        {/* Local Visual Banner (Generated Crop Assets + Market Signal Arcs) */}
        <div className="lg:col-span-4 h-48 lg:h-full min-h-[210px] relative bg-dark-surface-container-lowest overflow-hidden">
          <img
            src="/src/assets/images/crop_chilli_1797097891184.jpg"
            alt="Karnataka Byadgi Chilli agricultural produce"
            className="w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-dark-surface-container-low via-dark-surface-container-low/45 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-dark-surface-container-lowest/90 via-transparent to-transparent" />
          <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-dark-surface-container/90 border border-dark-primary/35 text-dark-primary font-mono">
              {t.dash.apmcNetwork}
            </span>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-dark-surface-container/90 border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary/60"
            >
              <span className="material-symbols-outlined text-[14px]">refresh</span>
              <span>{t.dash.refresh}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 6 KPI Cards */}
      <section aria-label="Key market indicators" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 items-stretch">
        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">{t.dash.cropsMonitored}</span>
            <span className="material-symbols-outlined text-dark-primary text-[20px]">eco</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">{kpis.cropsMonitored}</span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
              {kpis.marketsMonitored} {t.dash.apmcsBadge}
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            {t.dash.ofCatalogued(kpis.totalCatalogCrops)}
          </p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">{t.dash.avgMarketPrice}</span>
            <span className="material-symbols-outlined text-dark-primary text-[20px]">currency_rupee</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
              ₹{kpis.avgModalPrice.toLocaleString('en-IN')}
            </span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-dark-surface-container text-dark-secondary">
              /{qtlUnit}
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">{t.dash.crossMarketLatest}</p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">{t.dash.highestCropPrice}</span>
            <span className="material-symbols-outlined text-success text-[20px]">arrow_upward</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-primary tabular-nums">
              {kpis.highestCrop ? `₹${kpis.highestCrop.modalPrice.toLocaleString('en-IN')}` : '—'}
            </span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
              {t.dash.peak}
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant truncate">
            {kpis.highestCrop
              ? `${trCrop(kpis.highestCrop.cropName, lang)} · ${trMarket(kpis.highestCrop.marketName, lang, true)}`
              : '—'}
          </p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">{t.dash.lowestCropPrice}</span>
            <span className="material-symbols-outlined text-dark-secondary text-[20px]">arrow_downward</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
              {kpis.lowestCrop ? `₹${kpis.lowestCrop.modalPrice.toLocaleString('en-IN')}` : '—'}
            </span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-dark-surface-container text-dark-on-surface-variant">
              {t.dash.floor}
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant truncate">
            {kpis.lowestCrop
              ? `${trCrop(kpis.lowestCrop.cropName, lang)} · ${trMarket(kpis.lowestCrop.marketName, lang, true)}`
              : '—'}
          </p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">{t.dash.marketTrend7d}</span>
            <span className="material-symbols-outlined text-dark-secondary text-[20px]">trending_up</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
              {marketTrend7d.avgPct >= 0 ? '+' : ''}
              {marketTrend7d.avgPct}%
            </span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-dark-secondary-container/25 text-dark-secondary">
              {marketTrend7d.avgPct >= 0 ? t.dash.firming : t.dash.easing}
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            {t.dash.upDown(marketTrend7d.up, marketTrend7d.down)}
          </p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">{t.dash.marketAlerts}</span>
            <span className="material-symbols-outlined text-dark-error text-[20px]">warning</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">{alerts.length}</span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-dark-error-container text-dark-on-error-container">
              {highRiskCount} {t.dash.highSuffix}
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">{t.dash.shortageSpikeSignals}</p>
        </article>
      </section>

      {/* Public Trust Score Card */}
      <PublicTrustScoreCard
        profile={trustProfile}
        loading={trustLoading}
        endorsing={trustEndorsing}
        pulseKey={trustPulseKey}
        lastDelta={trustLastDelta}
        onEndorse={() => onEndorseTrust?.()}
        onOpenModal={() => onOpenTrustModal?.()}
      />

      {/* Live APMC Weather Forecast Strip */}
      {weather && (
        <section
          aria-label={t.weather.dashCardTitle}
          className="suchak-card-enhanced rounded-xl bg-dark-surface-container-low border border-dark-outline-variant/60 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-dark-surface-container border border-dark-primary/30 flex items-center justify-center shrink-0">
              {weather.current.iconBaseUri ? (
                <img
                  src={`${weather.current.iconBaseUri}.svg`}
                  alt={weather.current.conditionType}
                  className="w-9 h-9 object-contain"
                />
              ) : (
                <span className="material-symbols-outlined text-dark-primary text-[28px]">
                  partly_cloudy_day
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-dark-on-surface tabular-nums">
                  {weather.current.temperatureC !== null ? `${weather.current.temperatureC}°C` : '—'}
                </span>
                <span className="font-headline text-sm font-semibold text-dark-primary">
                  {trWeatherCondition(
                    weather.current.conditionType,
                    weather.current.description,
                    lang
                  )}
                </span>
                <span className="text-xs text-dark-on-surface-variant truncate">
                  · {trMarket(weather.market.name, lang)} ({trDistrict(weather.market.districtName, lang)})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-dark-on-surface-variant tabular-nums mt-1">
                <span>
                  {t.weather.rainChance}: {weather.current.rainProbabilityPct ?? 0}%
                </span>
                <span>
                  {t.weather.humidity}: {weather.current.humidityPct ?? '—'}%
                </span>
                <span>
                  {t.weather.wind}: {weather.current.windSpeedKmh ?? '—'} km/h{' '}
                  {trWindCardinal(weather.current.windDirectionCardinal, lang)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 justify-between lg:justify-end">
            <div className="flex items-center gap-2 overflow-x-auto">
              {weather.daily.slice(0, 5).map((d) => {
                const locale = lang === 'kn' ? 'kn-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
                const dt = new Date(`${d.date}T00:00:00Z`);
                const wd = Number.isNaN(dt.getTime())
                  ? d.date
                  : dt.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' });
                return (
                  <div
                    key={d.date}
                    className="px-2.5 py-1.5 rounded-lg bg-dark-surface-container border border-dark-outline-variant/50 text-center min-w-[62px]"
                  >
                    <div className="text-[10px] font-label text-dark-on-surface-variant">{wd}</div>
                    <div className="font-mono text-xs text-dark-on-surface tabular-nums mt-0.5">
                      <span className="text-dark-primary font-semibold">{d.maxTempC ?? '—'}°</span>
                      <span className="text-dark-on-surface-variant">/{d.minTempC ?? '—'}°</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('weather')}
              className="suchak-btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-dark-surface-container border border-dark-primary/40 text-dark-primary hover:bg-dark-surface-container-high font-label text-label-md shrink-0"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                partly_cloudy_day
              </span>
              <span>{t.weather.openWeatherBtn}</span>
            </button>
          </div>
        </section>
      )}

      {/* Primary Charts Row */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <article className="xl:col-span-8 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">
                {t.dash.chartTitle}
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {chartCrop === 'all_staples'
                  ? t.dash.chartAllStaplesSub
                  : cropForecast
                  ? `${trCrop(cropForecast.cropSlug || cropForecast.cropName, lang)} · ${trMarket(cropForecast.marketName, lang)} (${trDistrict(cropForecast.districtName, lang)}) · ${trModel(cropForecast.selectedModel, lang)}`
                  : t.dash.chartLoadingSub}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={chartCrop}
                onChange={(e) => setChartCrop(e.target.value)}
                aria-label="Select chart crop"
                className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-1.5 text-body-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
              >
                <option value="chilli">{trCrop('chilli', lang)} ({t.dash.observed14d})</option>
                <option value="tomato">{trCrop('tomato', lang)} ({t.dash.observed14d})</option>
                <option value="onion">{trCrop('onion', lang)} ({t.dash.observed14d})</option>
                <option value="potato">{trCrop('potato', lang)} ({t.dash.observed14d})</option>
                <option value="maize">{trCrop('maize', lang)} ({t.dash.observed14d})</option>
                <option value="paddy">{trCrop('paddy', lang)} ({t.dash.observed14d})</option>
                <option value="all_staples">{t.dash.all5StaplesOption}</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (chartCrop !== 'all_staples') onSelectCrop(chartCrop);
                  onNavigate('forecast');
                }}
                className="px-3 py-1.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm hover:opacity-90"
              >
                {t.dash.fullForecastBtn}
              </button>
            </div>
          </div>

          {chartCrop !== 'all_staples' && cropForecast && cropForecast.totalObservations > 0 && (
            <div className="rounded-lg bg-dark-surface-container border border-dark-outline-variant/60 px-4 py-2.5 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-dark-primary font-semibold tabular-nums flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    verified
                  </span>
                  <span>
                    {t.modelsView.modelAccuracyReadout(
                      cropForecast.modelAccuracyPct,
                      cropForecast.directionalAccuracyPct,
                      cropForecast.modelR2
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('models')}
                  className="font-label text-label-sm text-dark-secondary hover:text-dark-primary transition-colors underline underline-offset-4"
                >
                  {t.modelsView.inspectModelsBtn}
                </button>
              </div>
              <div className="h-1.5 rounded-full bg-dark-surface-container-highest overflow-hidden">
                <motion.div
                  key={`${cropForecast.cropSlug}-${cropForecast.marketId}`}
                  className="h-full rounded-full bg-gradient-to-r from-dark-primary-container via-dark-primary to-dark-secondary suchak-trust-bar-sheen"
                  initial={{ width: '0%' }}
                  animate={{ width: `${Math.max(4, Math.min(100, cropForecast.modelAccuracyPct))}%` }}
                  transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
            </div>
          )}

          {chartCrop === 'all_staples' ? (
            <MultiLineTrendChart
              data={trendSeries}
              series={[
                { key: 'onion', label: trCrop('onion', lang), color: '#F59E0B' },
                { key: 'paddy', label: trCrop('paddy', lang), color: '#57F1DB' },
                { key: 'potato', label: trCrop('potato', lang), color: '#7BD0FF' },
                { key: 'maize', label: trCrop('maize', lang), color: '#A78BFA' },
                { key: 'tomato', label: trCrop('tomato', lang), color: '#FF8796' },
              ]}
            />
          ) : cropForecast ? (
            <ForecastChart points={cropForecast.points.slice(-45)} />
          ) : (
            <div className="h-72 flex items-center justify-center text-sm text-dark-on-surface-variant">
              {t.dash.loadingChart}
            </div>
          )}
        </article>

        {/* Top-Performing Crops */}
        <article className="xl:col-span-4 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">{t.dash.topCropsTitle}</h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">{t.dash.topCropsSub}</p>
            </div>
            <div className="inline-flex rounded-DEFAULT bg-dark-surface-container p-0.5 border border-dark-outline-variant/60">
              {(
                [
                  { id: 'all', label: t.dash.filterAll },
                  { id: 'up', label: t.dash.filterUp },
                  { id: 'down', label: t.dash.filterDown },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMoverFilter(f.id)}
                  className={`px-2.5 py-1 rounded-sm text-[11px] font-label ${
                    moverFilter === f.id
                      ? 'bg-dark-primary-container text-dark-on-primary font-semibold'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {filteredMovements.slice(0, 5).map((m) => {
              const isUp = m.changePct >= 0;
              return (
                <button
                  key={m.slug}
                  type="button"
                  onClick={() => {
                    onSelectCrop(m.slug);
                    onNavigate('crops');
                  }}
                  className="w-full flex items-center justify-between p-3 rounded-md bg-dark-surface-container border border-transparent hover:border-dark-primary/40 transition-all text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CropVisual slug={m.slug} name={trCrop(m.slug, lang)} imageUrl={m.imageUrl} sizeClass="w-10 h-10" />
                    <div className="min-w-0">
                      <p className="font-label text-label-lg text-dark-on-surface truncate">{trCrop(m.slug, lang)}</p>
                      <p className="font-body text-body-sm text-dark-on-surface-variant truncate">
                        {trCategory(m.category, lang)} · ₹{m.currentModalAvg.toLocaleString('en-IN')}/{qtlUnit}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-mono-sm px-2.5 py-1 rounded-full tabular-nums shrink-0 ${
                      isUp
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-dark-error-container text-dark-on-error-container'
                    }`}
                  >
                    {isUp ? '+' : ''}
                    {m.changePct}%
                  </span>
                </button>
              );
            })}
          </div>
        </article>
      </section>

      {/* Cross-District Modal Price Variations Table */}
      <section
        aria-label="Cross-district modal price comparison"
        className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-headline-sm text-dark-on-surface">
              {t.dash.matrixTitle}
            </h2>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              {t.dash.matrixSub}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-DEFAULT bg-dark-surface-container p-0.5 border border-dark-outline-variant/60">
              <button
                type="button"
                onClick={() => setTableViewMode('matrix')}
                className={`px-3 py-1.5 rounded-sm text-xs font-label whitespace-nowrap shrink-0 transition-colors ${
                  tableViewMode === 'matrix'
                    ? 'bg-dark-primary-container text-dark-on-primary font-semibold'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                {t.dash.sideBySideMatrix}
              </button>
              <button
                type="button"
                onClick={() => setTableViewMode('flat')}
                className={`px-3 py-1.5 rounded-sm text-xs font-label whitespace-nowrap shrink-0 transition-colors ${
                  tableViewMode === 'flat'
                    ? 'bg-dark-primary-container text-dark-on-primary font-semibold'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                {t.dash.districtBreakdown}
              </button>
            </div>

            <select
              value={tableCropFilter}
              onChange={(e) => setTableCropFilter(e.target.value)}
              aria-label="Filter comparison table by commodity"
              className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-1.5 text-body-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
            >
              <option value="all">{t.dash.allCommodities(districtComparison.length)}</option>
              {districtComparison.map((c) => (
                <option key={c.cropSlug} value={c.cropSlug}>
                  {trCrop(c.cropSlug, lang)} ({t.dash.districtsCount(c.districts.length)})
                </option>
              ))}
            </select>

            <div className="relative flex items-center">
              <span
                className="material-symbols-outlined text-[16px] text-dark-on-surface-variant absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder={t.dash.filterTablePlaceholder}
                aria-label="Filter district price table"
                className="w-52 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container pl-8 pr-3 py-1.5 text-body-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {filteredDistrictComparison.length === 0 ? (
          <div className="py-10 px-4 text-center border border-dashed border-dark-outline-variant/60 rounded-lg flex flex-col items-center gap-3">
            <p className="font-body text-body-md text-dark-on-surface-variant">
              {t.dash.noMatchingDistricts}
            </p>
            <button
              type="button"
              onClick={() => {
                setTableCropFilter('all');
                setTableSearch('');
              }}
              className="px-4 py-2 rounded-DEFAULT bg-dark-surface-container border border-dark-outline-variant text-xs font-label font-semibold text-dark-primary hover:bg-dark-surface-container-high"
            >
              {t.dash.resetFilters}
            </button>
          </div>
        ) : tableViewMode === 'matrix' ? (
          <div className="overflow-x-auto border border-dark-outline-variant/60 rounded-lg">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-dark-outline-variant/70 bg-dark-surface-container text-dark-on-surface-variant">
                  <th className="py-3 px-4 font-label text-label-sm font-semibold whitespace-nowrap">
                    {t.dash.colCommodity}
                  </th>
                  <th className="py-3 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    {t.dash.colStateAvg}
                  </th>
                  <th className="py-3 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    {t.dash.colDistrictSpread}
                  </th>
                  {Array.from({ length: maxMatrixDistrictCols }).map((_, idx) => (
                    <th
                      key={idx}
                      className="py-3 px-4 font-label text-label-sm font-semibold whitespace-nowrap border-l border-dark-outline-variant/40"
                    >
                      {idx === 0 ? t.dash.peakDistrict : t.dash.majorDistrict(idx + 1)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-outline-variant/40">
                {filteredDistrictComparison.map((crop) => (
                  <tr
                    key={crop.cropSlug}
                    className="hover:bg-dark-surface-container/55 transition-colors align-top"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCrop(crop.cropSlug);
                          onNavigate('crops');
                        }}
                        className="text-left group"
                      >
                        <div className="font-label text-label-lg text-dark-on-surface group-hover:text-dark-primary transition-colors">
                          {trCrop(crop.cropSlug, lang)}
                        </div>
                        <div className="font-body text-xs text-dark-on-surface-variant">
                          {trCategory(crop.category, lang)} · {crop.districts.length} {t.dash.apmcsBadge}
                        </div>
                      </button>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="font-mono text-mono-md text-dark-on-surface tabular-nums">
                        ₹{crop.stateAvgModal.toLocaleString('en-IN')}
                      </div>
                      <div className="font-mono text-[11px] text-dark-on-surface-variant tabular-nums">
                        {t.dash.perQuintal}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="font-mono text-mono-md text-dark-secondary tabular-nums">
                        ₹{crop.spreadAmount.toLocaleString('en-IN')}
                      </div>
                      <div className="font-mono text-[11px] text-dark-on-surface-variant tabular-nums">
                        {t.dash.rangePct(crop.spreadPct)}
                      </div>
                    </td>

                    {Array.from({ length: maxMatrixDistrictCols }).map((_, idx) => {
                      const d = crop.districts[idx];
                      if (!d) {
                        return (
                          <td
                            key={`empty-${crop.cropSlug}-${idx}`}
                            className="py-3.5 px-4 border-l border-dark-outline-variant/40 text-dark-on-surface-variant/50 font-mono text-xs"
                          >
                            —
                          </td>
                        );
                      }
                      const aboveAvg = d.deltaFromAvgPct >= 0;
                      const up7d = d.change7dPct >= 0;
                      return (
                        <td
                          key={`cell-${crop.cropSlug}-${d.marketId}`}
                          className="py-3.5 px-4 border-l border-dark-outline-variant/40 whitespace-nowrap"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-label text-label-md text-dark-on-surface">
                              {trDistrict(d.districtName, lang)}
                            </span>
                            <span className="font-mono text-mono-md font-semibold text-dark-on-surface tabular-nums">
                              ₹{d.modalPrice.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-1 text-[11px]">
                            <span className="text-dark-on-surface-variant truncate max-w-[110px]">
                              {trMarket(d.marketName, lang, true)}
                            </span>
                            <span
                              className={`font-mono tabular-nums ${
                                aboveAvg ? 'text-dark-primary' : 'text-dark-error'
                              }`}
                            >
                              {aboveAvg ? '+' : ''}
                              {d.deltaFromAvgPct}% {t.dash.vsAvg}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px] text-dark-on-surface-variant font-mono tabular-nums">
                            <span>{d.arrivalsQtl.toLocaleString('en-IN')} {qtlUnit}</span>
                            <span>
                              7D {up7d ? '+' : ''}
                              {d.change7dPct}%
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto border border-dark-outline-variant/60 rounded-lg">
            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="border-b border-dark-outline-variant/70 bg-dark-surface-container text-dark-on-surface-variant">
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold whitespace-nowrap">
                    {t.dash.colDistrictRegion}
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold whitespace-nowrap">
                    {t.dash.colApmcYard}
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold whitespace-nowrap">
                    {t.dash.colCommodity}
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleFlatSort('modalPrice')}
                      className="inline-flex items-center gap-1 hover:text-dark-on-surface"
                    >
                      <span>{t.dash.colModalQt}</span>
                      {flatSortKey === 'modalPrice' && (
                        <span>{flatSortDir === 'desc' ? '↓' : '↑'}</span>
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    {t.dash.colMinMaxQt}
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleFlatSort('deltaFromAvgPct')}
                      className="inline-flex items-center gap-1 hover:text-dark-on-surface"
                    >
                      <span>{t.dash.colVarStateAvg}</span>
                      {flatSortKey === 'deltaFromAvgPct' && (
                        <span>{flatSortDir === 'desc' ? '↓' : '↑'}</span>
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleFlatSort('change7dPct')}
                      className="inline-flex items-center gap-1 hover:text-dark-on-surface"
                    >
                      <span>{t.dash.col7dShift}</span>
                      {flatSortKey === 'change7dPct' && (
                        <span>{flatSortDir === 'desc' ? '↓' : '↑'}</span>
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleFlatSort('arrivalsQtl')}
                      className="inline-flex items-center gap-1 hover:text-dark-on-surface"
                    >
                      <span>{t.dash.colArrivals}</span>
                      {flatSortKey === 'arrivalsQtl' && (
                        <span>{flatSortDir === 'desc' ? '↓' : '↑'}</span>
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    {t.dash.colAction}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-outline-variant/40">
                {flatDistrictRows.map((row) => {
                  const aboveAvg = row.deltaFromAvgPct >= 0;
                  const up7d = row.change7dPct >= 0;
                  return (
                    <tr
                      key={`${row.cropSlug}-${row.marketId}`}
                      className="hover:bg-dark-surface-container/55 transition-colors"
                    >
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-label text-label-md text-dark-on-surface">
                          {trDistrict(row.districtName, lang)}
                        </span>
                        <span className="text-xs text-dark-on-surface-variant ml-1.5">
                          · {trRegion(row.region, lang)}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-body text-body-sm text-dark-on-surface-variant">
                        {trMarket(row.marketName, lang)} · <span className="font-mono text-xs">{row.apmcCode}</span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-label text-label-md text-dark-on-surface">
                        {trCrop(row.cropSlug, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono text-mono-md font-semibold text-dark-on-surface tabular-nums">
                        ₹{row.modalPrice.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono text-xs text-dark-on-surface-variant tabular-nums">
                        ₹{row.minPrice.toLocaleString('en-IN')} – ₹{row.maxPrice.toLocaleString('en-IN')}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right whitespace-nowrap font-mono text-xs tabular-nums ${
                          aboveAvg ? 'text-dark-primary' : 'text-dark-error'
                        }`}
                      >
                        {row.deltaFromAvgAmount >= 0 ? '+₹' : '-₹'}
                        {Math.abs(row.deltaFromAvgAmount).toLocaleString('en-IN')} (
                        {aboveAvg ? '+' : ''}
                        {row.deltaFromAvgPct}%)
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right whitespace-nowrap font-mono text-xs tabular-nums ${
                          up7d ? 'text-dark-primary' : 'text-dark-error'
                        }`}
                      >
                        {up7d ? '+' : ''}
                        {row.change7dPct}%
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono text-xs text-dark-on-surface-variant tabular-nums">
                        {row.arrivalsQtl.toLocaleString('en-IN')} {qtlUnit}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCrop(row.cropSlug);
                            onNavigate('forecast');
                          }}
                          className="font-label text-label-sm text-dark-primary hover:underline"
                        >
                          {t.dash.forecastAction}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Important Market Alerts + Recent Market Activity */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-dark-primary text-[22px]">notifications_active</span>
              <h2 className="font-headline text-headline-md text-dark-on-surface">{t.dash.importantAlerts}</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('supply')}
              className="font-label text-label-md text-dark-primary hover:underline"
            >
              {t.dash.viewSupplyDemand}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            {alerts.slice(0, 4).map((a) => {
              const isHigh = a.riskLevel === 'High';
              return (
                <article
                  key={a.id}
                  className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col justify-between gap-3"
                >
                  <header className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-title text-title-md text-dark-on-surface">
                        {trCrop(a.cropSlug, lang)} · {trMarket(a.marketName, lang, true)}
                      </h3>
                      <p className="font-body text-body-sm text-dark-on-surface-variant">
                        {trImbalance(a.imbalanceStatus, lang)}
                      </p>
                    </div>
                    <span
                      className={`font-label text-label-sm px-2.5 py-1 rounded-full shrink-0 ${
                        isHigh
                          ? 'bg-dark-error-container text-dark-on-error-container'
                          : 'bg-dark-secondary-container/25 text-dark-secondary'
                      }`}
                    >
                      {trRisk(a.riskLevel, lang)} {t.dash.riskSuffix}
                    </span>
                  </header>
                  <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">
                    {trAlertExplanation(a, lang)}
                  </p>
                  <footer className="flex items-center justify-between pt-2 border-t border-dark-outline-variant/40">
                    <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                      {a.priceChange7dPct >= 0 ? '+' : ''}
                      {a.priceChange7dPct}% 7D · ₹{a.latestModalPrice.toLocaleString('en-IN')}/{qtlUnit}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCrop(a.cropSlug);
                        onNavigate(a.imbalanceStatus === 'Potential Oversupply' ? 'recommend' : 'forecast');
                      }}
                      className="font-label text-label-md text-dark-primary hover:underline"
                    >
                      {a.imbalanceStatus === 'Potential Oversupply' ? t.dash.compareMarkets : t.dash.viewForecast}
                    </button>
                  </footer>
                </article>
              );
            })}
          </div>
        </div>

        {/* Recent Market Activity */}
        <article className="xl:col-span-5 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">{t.dash.recentActivityTitle}</h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {t.dash.recentActivitySub}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('data')}
              className="font-label text-label-md text-dark-primary hover:underline"
            >
              {t.dash.dataExplorerLink}
            </button>
          </div>
          <div className="flex flex-col gap-2.5">
            {recentActivity.slice(0, 5).map((row, idx) => (
              <div
                key={`${row.crop_slug}-${row.market_name}-${idx}`}
                className="flex items-center justify-between gap-3 p-3 rounded-md bg-dark-surface-container"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      idx % 3 === 0 ? 'bg-dark-primary' : idx % 3 === 1 ? 'bg-dark-secondary' : 'bg-dark-error'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-label text-label-md text-dark-on-surface truncate">
                      {trMarket(row.market_name, lang)} · {trCrop(row.crop_slug || row.crop_name, lang)}
                    </p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant tabular-nums">
                      {row.arrivals_qtl.toLocaleString('en-IN')} {t.dash.qtArrived} ₹
                      {row.modal_price.toLocaleString('en-IN')}/{qtlUnit}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-mono-sm text-dark-on-surface-variant shrink-0">
                  {row.price_date.slice(5)}
                </span>
              </div>
            ))}
          </div>
        </article>
      </section>

      {/* Market Intelligence & Data Provenance Footer */}
      <div className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-dark-on-surface-variant max-w-3xl leading-relaxed">
          <span className="font-semibold text-dark-on-surface">{t.dash.provenanceLabel}</span>
          {lang === 'en' ? dataDisclaimer : t.dash.provenanceDisclaimer}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('simulate')}
            className="px-3.5 py-2 text-xs font-medium bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface rounded-DEFAULT hover:bg-dark-surface-container-high"
          >
            {t.dash.whatIfBtn}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('models')}
            className="px-3.5 py-2 text-xs font-medium bg-dark-surface-container border border-dark-primary/30 text-dark-primary rounded-DEFAULT hover:bg-dark-surface-container-high"
          >
            {t.dash.modelIntelBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
