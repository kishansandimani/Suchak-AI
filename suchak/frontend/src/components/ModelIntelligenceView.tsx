import { useEffect, useMemo, useState } from 'react';
import { api, type ForecastResponse, type ModelOverviewResponse } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { ForecastChart } from './Charts.tsx';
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

  const activeBenchmark =
    benchmarks.find((b) => b.cropSlug === selectedSlug && (!selectedMarketId || b.marketId === selectedMarketId)) ??
    benchmarks[0];

  const voiceSummary = useMemo(() => {
    if (!overview || benchmarks.length === 0) return '';
    const activeDetail = activeBenchmark
      ? ` Currently inspecting ${activeBenchmark.cropName} at ${activeBenchmark.marketName}, where ${activeBenchmark.selectedModel} achieved ${activeBenchmark.mape} percent MAPE and Rupees ${activeBenchmark.mae.toLocaleString('en-IN')} per quintal MAE.`
      : '';
    return `Model Intelligence is evaluating ${benchmarks.length} crop pipelines over ${overview.totalObservations.toLocaleString('en-IN')} observations using strict chronological 80-20 holdout testing. Mean holdout MAE is Rupees ${avgMae.toLocaleString('en-IN')} per quintal, and mean MAPE is ${avgMape} percent.${activeDetail}`;
  }, [overview, benchmarks.length, avgMae, avgMape, activeBenchmark]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-dark-on-surface">
            Model Intelligence &amp; Monitoring
          </h1>
          <p className="font-body text-body-md text-dark-on-surface-variant mt-0.5">
            Chronological 80/20 holdout evaluation metrics across Ridge Autoregressive, Holt-Winters, and Rolling Baselines.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <VoiceSummaryButton
            voiceId="model-intelligence-voice"
            compact
            label="Speak Metrics"
            summaryText={voiceSummary}
          />
          <span className="font-label text-label-sm px-3 py-1.5 rounded-full bg-dark-secondary-container/25 border border-dark-secondary/30 text-dark-secondary">
            Chronological Holdout Benchmarks · No Future Leakage
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-dark-error-container border border-dark-error/40 text-dark-on-error-container text-body-sm">
          {error}
        </div>
      )}

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <span className="font-label text-label-md text-dark-on-surface-variant">Active Pipelines</span>
          <p className="font-mono text-mono-lg text-dark-on-surface tabular-nums mt-1.5">
            {loadingOverview ? '—' : `${benchmarks.length} Crops`}
          </p>
          <p className="font-body text-body-sm text-dark-primary mt-1">
            {overview ? `${overview.totalObservations.toLocaleString('en-IN')} SQLite observations` : 'Loading...'}
          </p>
        </article>

        <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <span className="font-label text-label-md text-dark-on-surface-variant">Mean Holdout MAE</span>
          <p className="font-mono text-mono-lg text-dark-on-surface tabular-nums mt-1.5">
            {loadingOverview ? '—' : `₹${avgMae.toLocaleString('en-IN')}/qt`}
          </p>
          <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
            20% out-of-sample test window
          </p>
        </article>

        <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <span className="font-label text-label-md text-dark-on-surface-variant">Mean Holdout RMSE</span>
          <p className="font-mono text-mono-lg text-dark-on-surface tabular-nums mt-1.5">
            {loadingOverview ? '—' : `₹${avgRmse.toLocaleString('en-IN')}/qt`}
          </p>
          <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
            Root Mean Squared Error
          </p>
        </article>

        <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5">
          <span className="font-label text-label-md text-dark-on-surface-variant">Mean Holdout MAPE</span>
          <p className="font-mono text-mono-lg text-success tabular-nums mt-1.5">
            {loadingOverview ? '—' : `${avgMape}%`}
          </p>
          <p className="font-body text-body-sm text-dark-on-surface-variant mt-1">
            Mean Absolute Percentage Error
          </p>
        </article>
      </section>

      {/* Backtest Chart + Specifications */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <article className="xl:col-span-7 suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">
                Backtest: Actual vs. Predicted Modal Prices
                {activeBenchmark ? ` · ${activeBenchmark.cropName} (${activeBenchmark.marketName})` : ''}
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">
                {forecast
                  ? `Selected winner: ${forecast.selectedModel} · ${forecast.totalObservations} observations`
                  : 'Select a crop benchmark below to inspect holdout fit'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRetrainSelected()}
                disabled={retraining || !selectedSlug}
                className="px-3 py-1.5 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container text-label-md text-dark-primary hover:bg-dark-surface-container-high disabled:opacity-50"
              >
                {retraining ? 'Evaluating...' : 'Re-run Holdout'}
              </button>
              <button
                type="button"
                onClick={() => onOpenForecast(selectedSlug, selectedMarketId)}
                className="suchak-btn-sheen px-3 py-1.5 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary font-label text-label-md"
              >
                Open Full Forecast
              </button>
            </div>
          </div>

          {loadingChart ? (
            <div className="h-72 flex items-center justify-center text-body-md text-dark-on-surface-variant">
              Running chronological holdout chart...
            </div>
          ) : forecast ? (
            <ForecastChart points={forecast.points} />
          ) : (
            <div className="h-72 flex items-center justify-center text-body-md text-dark-on-surface-variant">
              No chart observations available.
            </div>
          )}
        </article>

        <aside className="xl:col-span-5 suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-3">
          <h2 className="font-headline text-headline-sm text-dark-on-surface">
            Model Specifications &amp; Limitations
          </h2>
          <dl className="flex flex-col gap-2.5 text-body-sm text-dark-on-surface">
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">Candidate Algorithms</dt>
              <dd className="font-semibold text-right">Ridge AR(7) · Holt-Winters · Rolling 7D</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">Validation Protocol</dt>
              <dd className="font-mono text-right">Chronological 80/20 Split</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">Supported Horizons</dt>
              <dd className="font-semibold text-right">Daily, Weekly, Monthly</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">Minimum Sample Gate</dt>
              <dd className="text-right font-mono">&ge; 35 obs (below flagged Experimental)</dd>
            </div>
            <div className="flex justify-between gap-4 py-1.5 border-b border-dark-outline-variant/40">
              <dt className="text-dark-on-surface-variant">Selected Pipeline</dt>
              <dd className="text-right text-dark-primary font-semibold">
                {forecast?.selectedModel ?? activeBenchmark?.selectedModel ?? 'Auto-selected by lowest MAE'}
              </dd>
            </div>
          </dl>

          <div className="p-3.5 rounded-lg bg-dark-secondary-container/20 border border-dark-secondary/30 mt-auto">
            <p className="font-body text-body-sm text-dark-secondary">
              Limitations: Sudden unseasonal rainfall, export bans, MSP revisions, or mandi yard strikes are not fully captured by historical price-arrival series alone.
            </p>
          </div>
        </aside>
      </section>

      {/* Cross-Crop Benchmark Matrix */}
      <section className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 overflow-hidden">
        <div className="px-5 py-4 border-b border-dark-outline-variant/60 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-sm text-dark-on-surface">
              Cross-Crop Holdout Benchmark Matrix
            </h2>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Click any crop row to inspect its actual vs. predicted holdout backtest above.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-dark-surface-container border-b border-dark-outline-variant/60 text-dark-on-surface">
              <tr>
                <th className="px-4 py-3 font-label text-label-md">Crop</th>
                <th className="px-4 py-3 font-label text-label-md">Lead APMC</th>
                <th className="px-4 py-3 font-label text-label-md">Obs (Train / Test)</th>
                <th className="px-4 py-3 font-label text-label-md">Winning Model</th>
                <th className="px-4 py-3 font-label text-label-md">MAE</th>
                <th className="px-4 py-3 font-label text-label-md">RMSE</th>
                <th className="px-4 py-3 font-label text-label-md">MAPE</th>
                <th className="px-4 py-3 font-label text-label-md">Status</th>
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
                    <td className="px-4 py-3 text-body-md font-semibold">{row.cropName}</td>
                    <td className="px-4 py-3 text-body-sm text-dark-on-surface-variant">
                      {row.marketName} ({row.districtName})
                    </td>
                    <td className="px-4 py-3 font-mono text-mono-sm tabular-nums">
                      {row.totalObservations} ({row.trainSize}/{row.testSize})
                    </td>
                    <td className="px-4 py-3 text-body-sm text-dark-secondary font-medium">
                      {row.selectedModel}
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
                          Experimental Baseline
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-label bg-success-container text-on-success-container">
                          Production Ready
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
            Recent Holdout Evaluation Runs
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {overview.recentLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="rounded-lg bg-dark-surface-container border border-dark-outline-variant/50 p-3.5 text-body-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-dark-on-surface">
                    {log.crop_name} · {log.market_name}
                  </span>
                  <span className="font-mono text-[11px] text-dark-primary">{log.mape}% MAPE</span>
                </div>
                <p className="text-dark-on-surface-variant text-xs mt-1">{log.model_name}</p>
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
