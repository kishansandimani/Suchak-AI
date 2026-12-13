import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { api, type ForecastResponse, type ModelOverviewResponse } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { trCrop, trDistrict, trMarket, trModel, useI18n } from '../lib/i18n.ts';
import { ForecastChart } from './Charts.tsx';
import { TrustRadialGauge } from './PublicTrustScore.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

export function ModelIntelligenceView({
  onOpenForecast,
}: {
  onOpenForecast: (slug: string, marketId?: number) => void;
}) {
  const [overview, setOverview] = useState<ModelOverviewResponse | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string>('tomato');
  const [selectedMarketId, setSelectedMarketId] = useState<number | undefined>(undefined);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingChart, setLoadingChart] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { lang, t } = useI18n();
  const qtlUnit = lang === 'kn' ? 'ಕ್ವಿಂ' : lang === 'hi' ? 'क्विं' : 'qt';

  useEffect(() => {
    let active = true;
    setLoadingOverview(true);
    api
      .fetchModelOverview()
      .then((res) => {
        if (!active) return;
        setOverview(res);
        if (res.benchmarks.length > 0) {
          setSelectedSlug(res.benchmarks[0].cropSlug);
          setSelectedMarketId(res.benchmarks[0].marketId);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load model benchmarks.');
      })
      .finally(() => {
        if (active) setLoadingOverview(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedSlug) return;
    let active = true;
    setLoadingChart(true);
    api
      .fetchForecast(selectedSlug, selectedMarketId, 'daily', 14)
      .then((res) => {
        if (active) setForecast(res);
      })
      .catch(() => {
        if (active) setForecast(null);
      })
      .finally(() => {
        if (active) setLoadingChart(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSlug, selectedMarketId]);

  const handleRetrainSelected = async () => {
    if (!selectedSlug || retraining) return;
    setRetraining(true);
    try {
      const res = await api.retrainForecast(selectedSlug, selectedMarketId, 'daily', 14);
      setForecast(res);
      const refreshed = await api.fetchModelOverview();
      setOverview(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to re-evaluate forecast pipeline.');
    } finally {
      setRetraining(false);
    }
  };

  const benchmarks = overview?.benchmarks ?? [];
  const productionBenchmarks = benchmarks.filter((b) => !b.isExperimental);
  const statBase = productionBenchmarks.length > 0 ? productionBenchmarks : benchmarks;
  const avgMae = statBase.length
    ? Math.round(statBase.reduce((sum, b) => sum + b.mae, 0) / statBase.length)
    : 0;
  const avgRmse = statBase.length
    ? Math.round(statBase.reduce((sum, b) => sum + b.rmse, 0) / statBase.length)
    : 0;
  const avgMape = statBase.length
    ? Number((statBase.reduce((sum, b) => sum + b.mape, 0) / statBase.length).toFixed(2))
    : 0;
  const avgAccuracy = statBase.length
    ? Number((statBase.reduce((sum, b) => sum + b.accuracyPct, 0) / statBase.length).toFixed(1))
    : 0;
  const avgDirectional = statBase.length
    ? Number((statBase.reduce((sum, b) => sum + b.directionalAccuracyPct, 0) / statBase.length).toFixed(1))
    : 0;
  const avgWithin5 = statBase.length
    ? Number((statBase.reduce((sum, b) => sum + b.within5PctAccuracy, 0) / statBase.length).toFixed(1))
    : 0;
  const avgR2 = statBase.length
    ? Number((statBase.reduce((sum, b) => sum + b.r2, 0) / statBase.length).toFixed(3))
    : 0;

  const activeBenchmark =
    benchmarks.find((b) => b.cropSlug === selectedSlug && (!selectedMarketId || b.marketId === selectedMarketId)) ??
    benchmarks[0];

  const voiceSummary = useMemo(() => {
    if (!overview || benchmarks.length === 0) return '';
    if (lang === 'kn') {
      return `ಮಾದರಿ ಬುದ್ಧಿಮತ್ತೆ ವಿಭಾಗವು ${overview.totalObservations.toLocaleString('en-IN')} ದಾಖಲೆಗಳ ಮೇಲೆ ${benchmarks.length} ಬೆಳೆ ಮಾದರಿಗಳನ್ನು ಮೌಲ್ಯಮಾಪನ ಮಾಡುತ್ತಿದೆ. ಸರಾಸರಿ ಬೆಲೆ ನಿಖರತೆ ${avgAccuracy}%, ದಿಕ್ಕಿನ ನಿಖರತೆ ${avgDirectional}% ಮತ್ತು ಸರಾಸರಿ MAPE ${avgMape}%.`;
    }
    if (lang === 'hi') {
      return `मॉडल इंटेलिजेंस ${overview.totalObservations.toLocaleString('en-IN')} रिकॉर्ड पर ${benchmarks.length} फसल मॉडल का 80/20 होल्डआउट मूल्यांकन कर रहा है। औसत मूल्य सटीकता ${avgAccuracy}%, दिशा सटीकता ${avgDirectional}% और औसत MAPE ${avgMape}% है।`;
    }
    const activeDetail = activeBenchmark
      ? ` Currently inspecting ${activeBenchmark.cropName} at ${activeBenchmark.marketName}, where ${activeBenchmark.selectedModel} achieved ${activeBenchmark.accuracyPct.toFixed(1)} percent accuracy and ${activeBenchmark.directionalAccuracyPct.toFixed(0)} percent trend direction accuracy.`
      : '';
    return `Model Intelligence is evaluating ${benchmarks.length} crop pipelines over ${overview.totalObservations.toLocaleString('en-IN')} observations using strict chronological 80-20 holdout testing. Mean holdout price accuracy is ${avgAccuracy} percent, directional accuracy is ${avgDirectional} percent, and mean MAPE is ${avgMape} percent.${activeDetail}`;
  }, [overview, benchmarks.length, avgAccuracy, avgDirectional, avgMape, activeBenchmark, lang]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-dark-on-surface">
            {t.modelsView.title}
          </h1>
          <p className="font-body text-body-md text-dark-on-surface-variant mt-0.5">
            {t.modelsView.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <VoiceSummaryButton
            voiceId="model-intelligence-voice"
            compact
            label={t.modelsView.speakMetrics}
            summaryText={voiceSummary}
          />
          <span className="font-label text-label-sm px-3 py-1.5 rounded-full bg-dark-secondary-container/25 border border-dark-secondary/30 text-dark-secondary">
            {t.modelsView.noLeakageBadge}
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-dark-error-container border border-dark-error/40 text-dark-on-error-container text-body-sm">
          {error}
        </div>
      )}

      {/* Trained AI Model Accuracy Showcase */}
      <section
        aria-label={t.modelsView.accuracyTitle}
        className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col lg:flex-row items-center gap-6"
      >
        <TrustRadialGauge
          score={loadingOverview ? 0 : Math.round(avgAccuracy)}
          size={146}
          scoreOutOfLabel={loadingOverview ? '—' : `${avgAccuracy.toFixed(1)}%`}
        />

        <div className="flex-1 w-full flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-md text-dark-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-dark-primary text-[22px]" aria-hidden="true">
                  verified
                </span>
                <span>{t.modelsView.accuracyTitle}</span>
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">
                {t.modelsView.overallAccuracySub}
              </p>
            </div>
            <div className="text-right">
              <p className="font-label text-label-sm text-dark-on-surface-variant">
                {t.modelsView.overallAccuracyLabel}
              </p>
              <p className="font-mono text-2xl font-bold text-dark-primary tabular-nums">
                {loadingOverview ? '—' : `${avgAccuracy.toFixed(1)}%`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            {[
              {
                label: t.modelsView.directionalAccuracyLabel,
                display: loadingOverview ? '—' : `${avgDirectional.toFixed(1)}%`,
                pct: Math.max(0, Math.min(100, avgDirectional)),
                accent: 'from-dark-primary-container to-dark-secondary',
              },
              {
                label: t.modelsView.within5Label,
                display: loadingOverview ? '—' : `${avgWithin5.toFixed(1)}%`,
                pct: Math.max(0, Math.min(100, avgWithin5)),
                accent: 'from-dark-primary to-success',
              },
              {
                label: t.modelsView.r2Label,
                display: loadingOverview ? '—' : avgR2.toFixed(3),
                pct: Math.max(0, Math.min(100, avgR2 * 100)),
                accent: 'from-secondary-70 to-dark-primary',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg bg-dark-surface-container border border-dark-outline-variant/50 p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">{item.label}</span>
                  <span className="font-mono text-mono-md text-dark-on-surface tabular-nums font-semibold">
                    {item.display}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-dark-surface-container-highest overflow-hidden">
                  <motion.div
                    className={`h-full rounded-full bg-gradient-to-r ${item.accent} suchak-trust-bar-sheen`}
                    initial={{ width: '0%' }}
                    animate={{ width: `${loadingOverview ? 0 : item.pct}%` }}
                    transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <span className="font-label text-label-md text-dark-on-surface-variant">{t.modelsView.activePipelines}</span>
          <p className="font-mono text-mono-lg text-dark-on-surface tabular-nums mt-1.5">
            {loadingOverview ? '—' : t.modelsView.cropsCount(benchmarks.length)}
          </p>
          <p className="font-body text-body-sm text-dark-primary mt-1">
            {overview ? t.modelsView.sqliteObs(overview.totalObservations.toLocaleString('en-IN')) : t.modelsView.loading}
          </p>
        </article>

        <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <span className="font-label text-label-md text-dark-on-surface-variant">{t.modelsView.meanMae}</span>
          <p className="font-mono text-mono-lg text-dark-on-surface tabular-nums mt-1.5">
            {loadingOverview ? '—' : `₹${avgMae.toLocaleString('en-IN')}/${qtlUnit}`}
          </p>
          <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
            {t.modelsView.testWindow}
          </p>
        </article>

        <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <span className="font-label text-label-md text-dark-on-surface-variant">{t.modelsView.meanRmse}</span>
          <p className="font-mono text-mono-lg text-dark-on-surface tabular-nums mt-1.5">
            {loadingOverview ? '—' : `₹${avgRmse.toLocaleString('en-IN')}/${qtlUnit}`}
          </p>
          <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
            {t.modelsView.rmseSub}
          </p>
        </article>

        <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <span className="font-label text-label-md text-dark-on-surface-variant">{t.modelsView.meanMape}</span>
          <p className="font-mono text-mono-lg text-success tabular-nums mt-1.5">
            {loadingOverview ? '—' : `${avgMape}%`}
          </p>
          <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
            {t.modelsView.mapeSub}
          </p>
        </article>
      </section>

      {/* Backtest Chart + Specifications */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <article className="xl:col-span-7 suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">
                {t.modelsView.backtestTitle}
                {activeBenchmark
                  ? ` · ${trCrop(activeBenchmark.cropSlug, lang)} (${trMarket(activeBenchmark.marketName, lang)})`
                  : ''}
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">
                {forecast
                  ? t.modelsView.selectedWinner(trModel(forecast.selectedModel, lang), forecast.totalObservations)
                  : t.modelsView.selectBelow}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRetrainSelected()}
                disabled={retraining || !selectedSlug}
                className="px-3 py-1.5 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container text-label-md text-dark-primary hover:bg-dark-surface-container-high disabled:opacity-50"
              >
                {retraining ? t.modelsView.evaluating : t.modelsView.rerunHoldout}
              </button>
              <button
                type="button"
                onClick={() => onOpenForecast(selectedSlug, selectedMarketId)}
                className="suchak-btn-sheen px-3 py-1.5 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary font-label text-label-md"
              >
                {t.modelsView.openFullForecast}
              </button>
            </div>
          </div>

          {loadingChart ? (
            <div className="h-72 flex items-center justify-center text-body-md text-dark-on-surface-variant">
              {t.modelsView.runningChart}
            </div>
          ) : forecast ? (
            <ForecastChart points={forecast.points} />
          ) : (
            <div className="h-72 flex items-center justify-center text-body-md text-dark-on-surface-variant">
              {t.modelsView.noChartObs}
            </div>
          )}
        </article>

        <aside className="xl:col-span-5 suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-3">
          <h2 className="font-headline text-headline-sm text-dark-on-surface">
            {t.modelsView.specsTitle}
          </h2>
          <dl className="flex flex-col gap-2.5 text-body-sm text-dark-on-surface">
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">{t.modelsView.candidateAlgos}</dt>
              <dd className="font-semibold text-right">{t.modelsView.algoList}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">{t.modelsView.validationProtocol}</dt>
              <dd className="font-mono text-right">{t.modelsView.splitLabel}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">{t.modelsView.supportedHorizons}</dt>
              <dd className="font-semibold text-right">{t.modelsView.horizonsList}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">{t.modelsView.minSampleGate}</dt>
              <dd className="text-right font-mono">{t.modelsView.sampleGateValue}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">{t.modelsView.selectedPipeline}</dt>
              <dd className="text-right text-dark-primary font-semibold">
                {forecast?.selectedModel
                  ? trModel(forecast.selectedModel, lang)
                  : activeBenchmark?.selectedModel
                  ? trModel(activeBenchmark.selectedModel, lang)
                  : t.modelsView.autoSelected}
              </dd>
            </div>
          </dl>

          <div className="p-3.5 rounded-lg bg-dark-secondary-container/20 border border-dark-secondary/30 mt-auto">
            <p className="font-body text-body-sm text-dark-secondary">
              {t.modelsView.limitations}
            </p>
          </div>
        </aside>
      </section>

      {/* Cross-Crop Benchmark Matrix */}
      <section className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 overflow-hidden">
        <div className="px-5 py-4 border-b border-dark-outline-variant/60 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-sm text-dark-on-surface">
              {t.modelsView.matrixTitle}
            </h2>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              {t.modelsView.matrixSub}
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-dark-surface-container border-b border-dark-outline-variant/60 text-dark-on-surface">
              <tr>
                <th className="px-4 py-3 font-label text-label-md">{t.modelsView.colCrop}</th>
                <th className="px-4 py-3 font-label text-label-md">{t.modelsView.colLeadApmc}</th>
                <th className="px-4 py-3 font-label text-label-md">{t.modelsView.colObsSplit}</th>
                <th className="px-4 py-3 font-label text-label-md">{t.modelsView.colWinningModel}</th>
                <th className="px-4 py-3 font-label text-label-md">{t.modelsView.colAccuracy}</th>
                <th className="px-4 py-3 font-label text-label-md">{t.modelsView.colDirectional}</th>
                <th className="px-4 py-3 font-label text-label-md">MAE</th>
                <th className="px-4 py-3 font-label text-label-md">RMSE</th>
                <th className="px-4 py-3 font-label text-label-md">MAPE</th>
                <th className="px-4 py-3 font-label text-label-md">{t.modelsView.colStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dark-outline-variant/40 text-dark-on-surface">
              {benchmarks.map((row) => {
                const isSelected = row.cropSlug === selectedSlug && row.marketId === selectedMarketId;
                return (
                  <tr
                    key={`${row.cropSlug}-${row.marketId}`}
                    onClick={() => {
                      setSelectedSlug(row.cropSlug);
                      setSelectedMarketId(row.marketId);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-dark-primary-container/12'
                        : 'hover:bg-dark-surface-container-high/50'
                    }`}
                  >
                    <td className="px-4 py-3 text-body-md font-semibold">{trCrop(row.cropSlug, lang)}</td>
                    <td className="px-4 py-3 text-body-sm text-dark-on-surface-variant">
                      {trMarket(row.marketName, lang)} ({trDistrict(row.districtName, lang)})
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm tabular-nums">
                      {row.totalObservations} ({row.trainSize}/{row.testSize})
                    </td>
                    <td className="px-4 py-3 text-body-sm text-dark-secondary font-medium">
                      {trModel(row.selectedModel, lang)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1 min-w-[92px]">
                        <span className="font-mono text-mono-sm text-success font-semibold tabular-nums">
                          {row.accuracyPct.toFixed(1)}%
                        </span>
                        <div className="h-1.5 rounded-full bg-dark-surface-container-highest overflow-hidden">
                          <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-dark-primary-container to-dark-primary"
                            initial={{ width: '0%' }}
                            animate={{ width: `${Math.max(4, Math.min(100, row.accuracyPct))}%` }}
                            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm text-dark-on-surface tabular-nums">
                      {row.directionalAccuracyPct.toFixed(0)}%
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm tabular-nums">
                      ₹{row.mae.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm tabular-nums">
                      ₹{row.rmse.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm text-dark-primary tabular-nums">
                      {row.mape}%
                    </td>
                    <td className="px-4 py-3">
                      {row.isExperimental ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-label bg-warning-container text-on-warning-container">
                          {t.modelsView.experimentalBadge}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-label bg-success-container text-on-success-container">
                          {t.modelsView.prodReadyBadge}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Evaluation History Log */}
      {overview && overview.recentLogs.length > 0 && (
        <section className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <h2 className="font-headline text-headline-sm text-dark-on-surface mb-3">
            {t.modelsView.recentRunsTitle}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {overview.recentLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="rounded-lg bg-dark-surface-container border border-dark-outline-variant/50 p-3.5 text-body-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-dark-on-surface">
                    {trCrop(log.crop_name, lang)} · {trMarket(log.market_name, lang)}
                  </span>
                  <span className="font-mono text-[11px] text-success tabular-nums">
                    {(Math.max(0, 100 - log.mape)).toFixed(1)}% · {log.mape}% MAPE
                  </span>
                </div>
                <p className="text-dark-on-surface-variant text-xs mt-1">{trModel(log.model_name, lang)}</p>
                <div className="flex items-center justify-between text-[11px] font-mono text-dark-on-surface-variant mt-2">
                  <span>MAE ₹{Math.round(log.mae).toLocaleString('en-IN')}</span>
                  <span>{log.evaluated_at.slice(0, 16).replace('T', ' ')}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
