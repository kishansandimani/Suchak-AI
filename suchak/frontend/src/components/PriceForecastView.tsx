import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { api, type CropCatalogItem, type CropDetailResponse, type ForecastResponse } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { trCrop, trDistrict, trMarket, trModel, trSource, useI18n } from '../lib/i18n.ts';
import { ForecastChart } from './Charts.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

export function PriceForecastView({
  selectedCropSlug,
  onSelectCrop,
  initialMarketId,
}: {
  selectedCropSlug: string;
  onSelectCrop: (slug: string) => void;
  initialMarketId?: number;
}) {
  const [crops, setCrops] = useState<CropCatalogItem[]>([]);
  const [marketOptions, setMarketOptions] = useState<CropDetailResponse['marketComparison']>([]);
  const [marketId, setMarketId] = useState<number | undefined>(initialMarketId);
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [horizon, setHorizon] = useState<number>(14);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { lang, t } = useI18n();
  const qtlUnit = lang === 'kn' ? 'ಕ್ವಿಂ' : lang === 'hi' ? 'क्विं' : 'qt';
  const dayUnit = lang === 'kn' ? 'ದಿನ' : lang === 'hi' ? 'दिन' : 'd';

  useEffect(() => {
    api.fetchCropsCatalog().then((res) => setCrops(res.crops)).catch(() => {});
  }, []);

  useEffect(() => {
    api
      .fetchCropDetail(selectedCropSlug)
      .then((res) => {
        setMarketOptions(res.marketComparison);
        if (initialMarketId && res.marketComparison.some((m) => m.market_id === initialMarketId)) {
          setMarketId(initialMarketId);
        } else {
          setMarketId(res.marketComparison[0]?.market_id);
        }
      })
      .catch(() => setMarketOptions([]));
  }, [selectedCropSlug, initialMarketId]);

  const loadForecast = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.fetchForecast(selectedCropSlug, marketId, granularity, horizon);
      setForecast(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate price forecast');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadForecast();
  }, [selectedCropSlug, marketId, granularity, horizon]);

  const handleRetrain = async () => {
    setRetraining(true);
    setError(null);
    try {
      const res = await api.retrainForecast(selectedCropSlug, marketId, granularity, horizon);
      setForecast(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Retraining failed');
    } finally {
      setRetraining(false);
    }
  };

  const trendDelta = useMemo(() => {
    if (!forecast || forecast.latestActualPrice === null || forecast.nextPeriodExpectedPrice === null) {
      return null;
    }
    const diff = forecast.nextPeriodExpectedPrice - forecast.latestActualPrice;
    const pct = forecast.latestActualPrice > 0 ? Math.round((diff / forecast.latestActualPrice) * 1000) / 10 : 0;
    return { diff, pct };
  }, [forecast]);

  const futureSchedule = useMemo(() => {
    if (!forecast) return [];
    return forecast.points.filter((p) => p.split === 'forecast').slice(0, 10);
  }, [forecast]);

  const voiceSummary = useMemo(() => {
    if (!forecast) return '';
    const cropLabel = trCrop(forecast.cropSlug || forecast.cropName, lang);
    const marketLabel = trMarket(forecast.marketName, lang);
    if (forecast.totalObservations === 0 || forecast.nextPeriodExpectedPrice === null) {
      if (lang === 'kn') {
        return `${cropLabel} ಗೆ ಮುನ್ಸೂಚನೆ ನೀಡಲು ಸಾಕಷ್ಟು ಐತಿಹಾಸಿಕ ಬೆಲೆ ದಾಖಲೆಗಳು ಲಭ್ಯವಿಲ್ಲ.`;
      }
      if (lang === 'hi') {
        return `${cropLabel} के लिए पूर्वानुमान बनाने हेतु ऐतिहासिक भाव रिकॉर्ड उपलब्ध नहीं हैं।`;
      }
      return `No historical price records are available for ${forecast.cropName} to generate a forecast yet.`;
    }
    if (lang === 'kn') {
      return `${marketLabel} ನಲ್ಲಿ ${cropLabel} ಬೆಲೆ ಮುನ್ಸೂಚನೆ. ಇತ್ತೀಚಿನ ಮಾದರಿ ಬೆಲೆ ₹${forecast.latestActualPrice?.toLocaleString('en-IN')}. ಮುಂದಿನ ಗುರಿ ಬೆಲೆ ₹${forecast.nextPeriodExpectedPrice.toLocaleString('en-IN')} ಪ್ರತೀ ಕ್ವಿಂಟಲ್.`;
    }
    if (lang === 'hi') {
      return `${marketLabel} में ${cropLabel} भाव पूर्वानुमान। नवीनतम मॉडल भाव ₹${forecast.latestActualPrice?.toLocaleString('en-IN')} है और अगला लक्षित भाव ₹${forecast.nextPeriodExpectedPrice.toLocaleString('en-IN')} प्रति क्विंटल अनुमानित है।`;
    }
    const expNote = forecast.isExperimental
      ? ' Note: this is an experimental baseline due to sparse historical observations.'
      : '';
    return `Price forecast for ${forecast.cropName} at ${forecast.marketName} using ${forecast.selectedModel}. Latest observed price on ${forecast.latestActualDate} is Rupees ${forecast.latestActualPrice?.toLocaleString('en-IN')} per quintal. Next ${granularity} target price is Rupees ${forecast.nextPeriodExpectedPrice.toLocaleString('en-IN')} per quintal, with an expected range between Rupees ${forecast.nextPeriodMin?.toLocaleString('en-IN')} and ${forecast.nextPeriodMax?.toLocaleString('en-IN')}.${expNote}`;
  }, [forecast, granularity, lang]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      {/* Page Title & Filter Bar */}
      <section className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-headline-lg text-dark-on-surface">
              {t.forecastView.title}
            </h1>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              {t.forecastView.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-DEFAULT bg-dark-surface-container p-1 border border-dark-outline-variant/60" role="group" aria-label="Granularity">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`px-3 py-1.5 rounded-sm text-label-md font-label transition-colors ${
                    granularity === g
                      ? 'bg-dark-primary-container text-dark-on-primary font-semibold'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {t.forecastView[g]}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-DEFAULT bg-dark-surface-container p-1 border border-dark-outline-variant/60" role="group" aria-label="Forecast horizon">
              {[7, 14, 30].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHorizon(h)}
                  className={`px-3 py-1.5 rounded-sm text-label-md font-mono transition-colors ${
                    horizon === h
                      ? 'bg-dark-primary-container text-dark-on-primary font-semibold'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {h}{dayUnit}
                </button>
              ))}
            </div>

            {forecast && forecast.points.length > 0 && (
              <a
                href={api.getForecastExportUrl(selectedCropSlug, marketId, granularity, horizon)}
                download
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container text-dark-primary hover:bg-dark-surface-container-high font-label text-label-md"
              >
                <span className="material-symbols-outlined text-[17px]">download</span>
                <span>{t.forecastView.exportCsv}</span>
              </a>
            )}
            <VoiceSummaryButton
              voiceId="price-forecast-voice"
              compact
              label={t.forecastView.speakForecast}
              summaryText={voiceSummary}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-dark-on-surface">{t.forecastView.commodity}</span>
            <select
              value={selectedCropSlug}
              onChange={(e) => {
                onSelectCrop(e.target.value);
                setMarketId(undefined);
              }}
              className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
            >
              {crops.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {trCrop(c.slug, lang)} ({t.forecastView.recordsCount(c.record_count)})
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-dark-on-surface">{t.forecastView.apmcMarket}</span>
            <select
              value={marketId ?? ''}
              onChange={(e) => setMarketId(e.target.value ? Number(e.target.value) : undefined)}
              disabled={marketOptions.length === 0}
              className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface disabled:opacity-50 focus:border-dark-primary focus:outline-none"
            >
              {marketOptions.length === 0 ? (
                <option value="">{t.forecastView.noMarkets}</option>
              ) : (
                marketOptions.map((m) => (
                  <option key={m.market_id} value={m.market_id}>
                    {trMarket(m.market_name, lang)} ({trDistrict(m.district_name, lang)})
                  </option>
                ))
              )}
            </select>
          </label>

          <button
            type="button"
            onClick={handleRetrain}
            disabled={retraining || loading}
            className="suchak-btn-sheen inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary shadow-sm disabled:opacity-50"
          >
            <span className={`material-symbols-outlined text-[18px] ${retraining ? 'animate-spin' : ''}`}>
              {retraining ? 'sync' : 'auto_awesome'}
            </span>
            <span className="font-label text-label-lg">
              {retraining ? t.forecastView.retrainRunning : t.forecastView.retrainRun}
            </span>
          </button>
        </div>
      </section>

      {error && (
        <div className="bg-dark-error-container border border-dark-error/40 rounded-xl p-4 text-sm text-dark-on-error-container">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-96 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl animate-pulse" />
      ) : forecast ? (
        <>
          {forecast.isExperimental && forecast.experimentalReason && (
            <div className="bg-warning-container border border-amber-400/35 rounded-xl p-4 flex items-start gap-3">
              <span className="material-symbols-outlined text-on-warning-container text-[20px] shrink-0 mt-0.5">
                science
              </span>
              <div className="text-xs text-on-warning-container leading-relaxed">
                <span className="font-semibold">{t.forecastView.experimentalTitle}</span>
                {lang === 'en'
                  ? forecast.experimentalReason
                  : lang === 'kn'
                  ? `ಕಡಿಮೆ ಐತಿಹಾಸಿಕ ದಾಖಲೆಗಳು (${forecast.totalObservations}) ಲಭ್ಯವಿರುವುದರಿಂದ ಇದನ್ನು ಪ್ರಾಯೋಗಿಕ ಮಾದರಿಯಾಗಿ ಗುರುತಿಸಲಾಗಿದೆ.`
                  : `सीमित ऐतिहासिक डेटा (${forecast.totalObservations} रिकॉर्ड) होने के कारण इसे प्रायोगिक आधार के रूप में चिह्नित किया गया है।`}
              </div>
            </div>
          )}

          {/* 4 Prediction Overview KPIs */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
            <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col justify-between gap-2">
              <header className="flex items-center justify-between">
                <span className="font-label text-label-md text-dark-on-surface-variant">{t.forecastView.latestObservedModal}</span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container">
                  {t.forecastView.actualBadge}
                </span>
              </header>
              <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
                {forecast.latestActualPrice !== null
                  ? `₹${forecast.latestActualPrice.toLocaleString('en-IN')}/${qtlUnit}`
                  : '—'}
              </span>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {trMarket(forecast.marketName, lang)} · {forecast.latestActualDate || t.forecastView.noRecords} ({t.forecastView.obsCount(forecast.totalObservations)})
              </p>
            </article>

            <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col justify-between gap-2">
              <header className="flex items-center justify-between">
                <span className="font-label text-label-md text-dark-on-surface-variant">{t.forecastView.predictedTarget}</span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-dark-secondary-container/25 text-dark-secondary">
                  {forecast.isExperimental ? t.forecastView.experimentalBadge : t.forecastView.modelHorizonBadge(horizon)}
                </span>
              </header>
              <span className="font-mono text-mono-lg text-dark-primary tabular-nums">
                {forecast.nextPeriodExpectedPrice !== null
                  ? `₹${forecast.nextPeriodExpectedPrice.toLocaleString('en-IN')}/${qtlUnit}`
                  : '—'}
              </span>
              <p className="font-body text-body-sm text-dark-on-surface-variant tabular-nums">
                {forecast.nextPeriodMin !== null && forecast.nextPeriodMax !== null
                  ? `₹${forecast.nextPeriodMin.toLocaleString('en-IN')} – ₹${forecast.nextPeriodMax.toLocaleString('en-IN')}`
                  : t.forecastView.insufficientHistory}
              </p>
            </article>

            <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col justify-between gap-2">
              <header className="flex items-center justify-between">
                <span className="font-label text-label-md text-dark-on-surface-variant">{t.forecastView.forecastTrend}</span>
                <span
                  className={`material-symbols-outlined text-[20px] ${
                    trendDelta && trendDelta.diff < 0 ? 'text-dark-error' : 'text-success'
                  }`}
                >
                  {trendDelta && trendDelta.diff < 0 ? 'trending_down' : 'trending_up'}
                </span>
              </header>
              <span
                className={`font-mono text-mono-lg tabular-nums ${
                  trendDelta && trendDelta.diff < 0 ? 'text-dark-error' : 'text-success'
                }`}
              >
                {trendDelta
                  ? `${trendDelta.diff >= 0 ? '+' : '−'}₹${Math.abs(trendDelta.diff).toLocaleString('en-IN')} (${trendDelta.pct >= 0 ? '+' : ''}${trendDelta.pct}%)`
                  : '—'}
              </span>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {trendDelta
                  ? trendDelta.pct > 1.5
                    ? t.forecastView.upwardMomentum
                    : trendDelta.pct < -1.5
                    ? t.forecastView.downwardPressure
                    : t.forecastView.sideways
                  : t.forecastView.requires10}
              </p>
            </article>

            <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col justify-between gap-2">
              <header className="flex items-center justify-between">
                <span className="font-label text-label-md text-dark-on-surface-variant">{t.forecastView.uncertaintyBand}</span>
                <span className="material-symbols-outlined text-dark-secondary text-[20px]">tune</span>
              </header>
              <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
                ±{forecast.uncertaintyPct}%
              </span>
              <p className="font-body text-body-sm text-dark-on-surface-variant truncate">
                {trModel(forecast.selectedModel, lang)}
              </p>
            </article>
          </section>

          {/* Main Time-Series Chart + Explanation Panel */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <article className="xl:col-span-8 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-headline text-headline-sm text-dark-on-surface">
                    {t.forecastView.chartTitle(
                      trCrop(forecast.cropSlug || forecast.cropName, lang),
                      trMarket(forecast.marketName, lang)
                    )}
                  </h2>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    {t.forecastView.chartSub}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                    {t.forecastView.actualBadge}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-dark-error-container text-dark-on-error-container font-label text-label-sm">
                    {t.forecastView.predictedBadge}
                  </span>
                </div>
              </div>
              {forecast.totalObservations > 0 && (
                <div className="rounded-lg bg-dark-surface-container border border-dark-outline-variant/60 px-4 py-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-dark-primary font-semibold tabular-nums flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        verified
                      </span>
                      <span>
                        {t.modelsView.modelAccuracyReadout(
                          forecast.modelAccuracyPct,
                          forecast.directionalAccuracyPct,
                          forecast.modelR2
                        )}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-dark-on-surface-variant tabular-nums">
                      {t.modelsView.within5Label}: {forecast.within5PctAccuracy.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-dark-surface-container-highest overflow-hidden">
                    <motion.div
                      key={`${forecast.cropSlug}-${forecast.marketId}-${forecast.selectedModel}`}
                      className="h-full rounded-full bg-gradient-to-r from-dark-primary-container via-dark-primary to-dark-secondary suchak-trust-bar-sheen"
                      initial={{ width: '0%' }}
                      animate={{ width: `${Math.max(4, Math.min(100, forecast.modelAccuracyPct))}%` }}
                      transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                </div>
              )}
              <ForecastChart points={forecast.points} />
            </article>

            <aside className="xl:col-span-4 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-md bg-gradient-to-br from-dark-primary-container to-secondary-70 text-dark-on-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[20px]">psychology</span>
                  </div>
                  <h2 className="font-headline text-headline-sm text-dark-on-surface">
                    {t.forecastView.whyTitle}
                  </h2>
                </div>
                <div className="flex flex-col gap-3">
                  <div className="p-3.5 rounded-md bg-dark-surface-container">
                    <p className="font-label text-label-md text-dark-on-surface">{t.forecastView.step1Title}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
                      {lang === 'en'
                        ? forecast.explanation
                        : lang === 'kn'
                        ? `ಹಿಂದಿನ 80% ದೈನಂದಿನ ಬೆಲೆ-ಆವಕ ದಾಖಲೆಗಳ ಮೇಲೆ ತರಬೇತಿ ನೀಡಿ ಕೊನೆಯ 20% ಅವಧಿಯಲ್ಲಿ ಪರೀಕ್ಷಿಸಲಾಗಿದೆ; ಕಡಿಮೆ ದೋಷದ ${trModel(forecast.selectedModel, 'kn')} ಮಾದರಿಯನ್ನು ಆಯ್ಕೆ ಮಾಡಲಾಗಿದೆ.`
                        : `पहले 80% दैनिक भाव-आवक डेटा पर प्रशिक्षित और अंतिम 20% होल्डआउट अवधि पर परीक्षित; न्यूनतम त्रुटि के आधार पर ${trModel(forecast.selectedModel, 'hi')} चुना गया।`}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-md bg-dark-surface-container">
                    <p className="font-label text-label-md text-dark-on-surface">{t.forecastView.step2Title}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
                      {t.forecastView.step2Body(trModel(forecast.selectedModel, lang), forecast.totalObservations)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-md bg-dark-surface-container">
                    <p className="font-label text-label-md text-dark-on-surface">{t.forecastView.step3Title}</p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
                      {trSource(forecast.dataProvenance, lang)}
                    </p>
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-md bg-dark-secondary-container/20 border border-dark-secondary/30">
                <p className="font-body text-body-sm text-dark-secondary">
                  {t.forecastView.disclaimer}
                </p>
              </div>
            </aside>
          </section>

          {/* Day-wise Forecast Table */}
          {futureSchedule.length > 0 && (
            <section className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-sm text-dark-on-surface">
                  {t.forecastView.scheduleTitle(t.forecastView[granularity])}
                </h2>
                <span className="font-label text-label-sm px-2.5 py-1 rounded-full bg-dark-secondary-container/25 text-dark-secondary">
                  {trModel(forecast.selectedModel, lang)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-dark-surface-container border-b border-dark-outline-variant/60">
                    <tr>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.forecastView.colDate}</th>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.forecastView.colExpectedPrice}</th>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.forecastView.colExpectedRange}</th>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.forecastView.colShift}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-outline-variant/40">
                    {futureSchedule.map((p) => {
                      const base = forecast.latestActualPrice ?? p.predictedPrice ?? 1;
                      const pct = p.predictedPrice ? Math.round(((p.predictedPrice - base) / base) * 1000) / 10 : 0;
                      const isUp = pct >= 0;
                      return (
                        <tr key={p.date} className="hover:bg-dark-surface-container/60">
                          <td className="px-4 py-3 font-mono text-mono-sm text-dark-on-surface">{p.date}</td>
                          <td className="px-4 py-3 font-mono text-mono-md tabular-nums text-dark-primary">
                            ₹{(p.predictedPrice ?? 0).toLocaleString('en-IN')}/{qtlUnit}
                          </td>
                          <td className="px-4 py-3 font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                            ₹{(p.expectedMin ?? 0).toLocaleString('en-IN')} – ₹{(p.expectedMax ?? 0).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-mono text-label-sm px-2.5 py-0.5 rounded-full ${
                                isUp
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-dark-error-container text-dark-on-error-container'
                              }`}
                            >
                              {isUp ? '+' : ''}
                              {pct}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Chronological Holdout Model Evaluation Table */}
          {forecast.modelComparison.length > 0 && (
            <section className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-headline-sm text-dark-on-surface">
                  {t.forecastView.holdoutTitle}
                </h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">
                  {t.forecastView.holdoutSub}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-dark-surface-container border-b border-dark-outline-variant/60 text-dark-on-surface-variant">
                    <tr>
                      <th className="px-4 py-3 font-label">{t.forecastView.colModel}</th>
                      <th className="px-4 py-3 font-label text-right">{t.forecastView.colTrainDays}</th>
                      <th className="px-4 py-3 font-label text-right">{t.forecastView.colTestDays}</th>
                      <th className="px-4 py-3 font-label text-right">{t.modelsView.colAccuracy}</th>
                      <th className="px-4 py-3 font-label text-right">{t.modelsView.colDirectional}</th>
                      <th className="px-4 py-3 font-label text-right">{t.forecastView.colMae}</th>
                      <th className="px-4 py-3 font-label text-right">{t.forecastView.colRmse}</th>
                      <th className="px-4 py-3 font-label text-right">{t.forecastView.colMape}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-outline-variant/40">
                    {forecast.modelComparison.map((m) => (
                      <tr
                        key={m.modelName}
                        className={m.selected ? 'bg-dark-primary-container/10' : 'hover:bg-dark-surface-container/50'}
                      >
                        <td className="px-4 py-3 font-medium text-dark-on-surface">
                          {trModel(m.modelName, lang)}
                          {m.selected && (
                            <span className="ml-2 px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[10px]">
                              {t.forecastView.selectedBadge}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-dark-on-surface-variant">
                          {m.trainSize}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-dark-on-surface-variant">
                          {m.testSize}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-success">
                          {m.accuracyPct.toFixed(1)}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-dark-on-surface">
                          {m.directionalAccuracyPct.toFixed(0)}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-dark-on-surface">
                          ₹{m.mae.toFixed(1)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-dark-primary">
                          ₹{m.rmse.toFixed(1)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-dark-on-surface">
                          {m.mape.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
