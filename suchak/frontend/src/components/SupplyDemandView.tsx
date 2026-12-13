import { useEffect, useMemo, useState } from 'react';
import { api, type CropCatalogItem, type SupplyDemandResponse } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { MultiLineTrendChart } from './Charts.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

export function SupplyDemandView({
  onOpenRecommend,
  onOpenDataExplorer,
}: {
  onOpenRecommend?: (slug: string) => void;
  onOpenDataExplorer?: () => void;
}) {
  const [crops, setCrops] = useState<CropCatalogItem[]>([]);
  const [cropFilter, setCropFilter] = useState<string>('all');
  const [riskFilter, setRiskFilter] = useState<string>('all');
  const [data, setData] = useState<SupplyDemandResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState({
    priceSpike: true,
    arrivalAnomaly: true,
    freshnessWarn: true,
    dailyDigest: true,
  });

  useEffect(() => {
    api.fetchCropsCatalog().then((res) => setCrops(res.crops)).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .fetchSupplyDemand(cropFilter, riskFilter)
      .then((res) => setData(res))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load supply-demand analysis'))
      .finally(() => setLoading(false));
  }, [cropFilter, riskFilter]);

  const { arrivalChartSeries, marketLineConfigs } = useMemo(() => {
    if (!data?.arrivalTrend || data.arrivalTrend.length === 0) {
      return { arrivalChartSeries: [], marketLineConfigs: [] };
    }
    const markets = Array.from(new Set(data.arrivalTrend.map((r) => r.market_name))).slice(0, 4);
    const palette = ['#57F1DB', '#7BD0FF', '#FCD34D', '#FF8796'];
    const byDate = new Map<string, { date: string; [key: string]: string | number | null }>();
    for (const row of data.arrivalTrend) {
      if (!markets.includes(row.market_name)) continue;
      const entry = byDate.get(row.date) ?? { date: row.date };
      entry[row.market_name] = row.arrivals_qtl;
      byDate.set(row.date, entry);
    }
    return {
      arrivalChartSeries: Array.from(byDate.values()),
      marketLineConfigs: markets.map((m, idx) => ({
        key: m,
        label: m.replace(' APMC', ''),
        color: palette[idx % palette.length],
      })),
    };
  }, [data]);

  const counts = useMemo(() => {
    const list = data?.alerts ?? [];
    return {
      oversupply: list.filter((a) => a.imbalanceStatus === 'Potential Oversupply').length,
      shortage: list.filter((a) => a.imbalanceStatus === 'Potential Shortage').length,
      unusual: list.filter((a) => a.imbalanceStatus === 'Unusual Arrival Spike').length,
      balanced: list.filter((a) => a.imbalanceStatus === 'Balanced').length,
    };
  }, [data]);

  const voiceSummary = useMemo(() => {
    if (!data) return '';
    const topAlert = data.alerts[0];
    const base = `Supply and demand monitoring shows ${counts.oversupply} potential oversupply alerts, ${counts.shortage} shortage signals, ${counts.unusual} unusual arrival spikes, and ${counts.balanced} balanced markets.`;
    if (!topAlert) return base;
    return `${base} Top signal is ${topAlert.cropName} at ${topAlert.marketName}, flagged as ${topAlert.imbalanceStatus} with ${topAlert.riskLevel} risk and latest price Rupees ${topAlert.latestModalPrice.toLocaleString('en-IN')} per quintal. Demand indices are estimated proxies based on price-arrival momentum.`;
  }, [data, counts]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-dark-on-surface">
            Supply-Demand Imbalance & Market Alerts
          </h1>
          <p className="font-body text-body-md text-dark-on-surface-variant">
            Detecting APMC arrival surges, potential shortages, and price elasticity pressure across Karnataka.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <VoiceSummaryButton
            voiceId="supply-demand-voice"
            compact
            label="Speak Alerts"
            summaryText={voiceSummary}
          />
          <span className="px-2.5 py-1 rounded-full bg-dark-error-container text-dark-on-error-container">
            Oversupply: {counts.oversupply}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-dark-secondary-container/25 text-dark-secondary">
            Shortage: {counts.shortage}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container">
            Spike: {counts.unusual}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-success-container text-on-success-container">
            Balanced: {counts.balanced}
          </span>
        </div>
      </div>

      {/* Transparent Demand Methodology Banner */}
      {data && (
        <div className="bg-dark-surface-container-low border border-dark-secondary/30 rounded-xl p-4 flex items-start gap-3">
          <span className="material-symbols-outlined text-dark-secondary text-[20px] shrink-0 mt-0.5">info</span>
          <p className="font-body text-body-sm text-dark-on-surface-variant leading-relaxed">
            <span className="font-semibold text-dark-on-surface">Transparent Demand Methodology: </span>
            {data.methodologyNote}
          </p>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={cropFilter}
            onChange={(e) => setCropFilter(e.target.value)}
            aria-label="Filter by Crop"
            className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
          >
            <option value="all">All Monitored Crops</option>
            {crops
              .filter((c) => c.record_count > 0)
              .map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
          </select>

          <div className="inline-flex rounded-DEFAULT bg-dark-surface-container p-1 border border-dark-outline-variant/60">
            {(['all', 'High', 'Moderate', 'Low'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRiskFilter(r)}
                className={`px-3 py-1 rounded-sm text-label-md font-label transition-colors whitespace-nowrap ${
                  riskFilter === r
                    ? 'bg-dark-primary-container text-dark-on-primary font-semibold'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                {r === 'all' ? 'All Risks' : `${r} Risk`}
              </button>
            ))}
          </div>
        </div>

        {onOpenDataExplorer && (
          <button
            type="button"
            onClick={onOpenDataExplorer}
            className="font-label text-label-md text-dark-primary hover:underline"
          >
            Check raw dataset log →
          </button>
        )}
      </div>

      {error && (
        <div className="bg-dark-error-container border border-dark-error/40 rounded-xl p-4 text-sm text-dark-on-error-container">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-80 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl animate-pulse" />
      ) : data ? (
        <>
          {/* Historical Arrival Trends Chart */}
          {arrivalChartSeries.length > 0 && (
            <section className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-6 flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-headline-sm text-dark-on-surface">
                  21-Day Market-Wise Arrival Comparison ({data.chartCropSlug.toUpperCase()})
                </h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">
                  Daily physical arrivals in Quintals (qtl) across key Karnataka yards
                </p>
              </div>
              <MultiLineTrendChart
                data={arrivalChartSeries}
                series={marketLineConfigs}
                unit="Quintals (qtl)"
              />
            </section>
          )}

          {/* Alerts Stream + Alert Preferences */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-8 flex flex-col gap-3">
              {data.alerts.length === 0 ? (
                <div className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-8 text-center text-sm text-dark-on-surface-variant">
                  No market pairs match the current crop and risk filter.
                </div>
              ) : (
                data.alerts.map((a) => {
                  const isHigh = a.riskLevel === 'High';
                  const isMod = a.riskLevel === 'Moderate';
                  return (
                    <article
                      key={a.id}
                      className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                              isHigh
                                ? 'bg-dark-error-container text-dark-on-error-container'
                                : isMod
                                ? 'bg-warning-container text-on-warning-container'
                                : 'bg-success-container text-on-success-container'
                            }`}
                          >
                            {a.riskLevel} Risk · {a.imbalanceStatus}
                          </span>
                          <span className="font-label text-label-lg text-dark-on-surface">
                            {a.cropName} · {a.marketName}
                          </span>
                        </div>
                        <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                          {a.districtName} · {a.indicatorDate}
                        </span>
                      </div>

                      <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                        {a.explanation}
                      </p>

                      <div className="grid grid-cols-3 gap-3 p-3 rounded-md bg-dark-surface-container text-xs font-mono tabular-nums">
                        <div>
                          <span className="text-dark-on-surface-variant font-body block">3d Arrivals</span>
                          <span className="text-dark-on-surface font-semibold">
                            {a.arrivalQtl.toLocaleString('en-IN')} qt
                          </span>
                          <span className="text-dark-secondary ml-1.5">
                            ({a.arrivalChangePct >= 0 ? '+' : ''}
                            {a.arrivalChangePct}%)
                          </span>
                        </div>
                        <div>
                          <span className="text-dark-on-surface-variant font-body block">Est. Demand Idx</span>
                          <span className="text-dark-on-surface font-semibold">{a.estimatedDemandIndex}</span>
                          <span className="text-dark-on-surface-variant ml-1">(Proxy)</span>
                        </div>
                        <div>
                          <span className="text-dark-on-surface-variant font-body block">Modal / 7D Delta</span>
                          <span className="text-dark-primary font-semibold">
                            ₹{a.latestModalPrice.toLocaleString('en-IN')}
                          </span>
                          <span className={`ml-1.5 ${a.priceChange7dPct >= 0 ? 'text-success' : 'text-dark-error'}`}>
                            {a.priceChange7dPct >= 0 ? '+' : ''}
                            {a.priceChange7dPct}%
                          </span>
                        </div>
                      </div>

                      {onOpenRecommend && (
                        <div className="flex items-center gap-4 pt-1">
                          <button
                            type="button"
                            onClick={() => onOpenRecommend(a.cropSlug)}
                            className="font-label text-label-md text-dark-primary hover:underline"
                          >
                            Compare net-return routes for {a.cropName} →
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            <aside className="xl:col-span-4 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
              <h2 className="font-headline text-headline-sm text-dark-on-surface">Alert Preferences</h2>
              {[
                { key: 'priceSpike', label: 'Price Spike (>5% 7D move)' },
                { key: 'arrivalAnomaly', label: 'Arrival Anomaly (>20% surge/drop)' },
                { key: 'freshnessWarn', label: 'Data Freshness Warnings' },
                { key: 'dailyDigest', label: 'Daily Morning Summary' },
              ].map((item) => {
                const k = item.key as keyof typeof prefs;
                return (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 py-2 border-b border-dark-outline-variant/40 text-dark-on-surface cursor-pointer"
                  >
                    <span className="font-body text-body-md">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={prefs[k]}
                      onChange={(e) => setPrefs((p) => ({ ...p, [k]: e.target.checked }))}
                      className="rounded border-dark-outline-variant bg-dark-surface-container text-dark-primary-container focus:ring-dark-primary"
                    />
                  </label>
                );
              })}
            </aside>
          </section>
        </>
      ) : null}
    </div>
  );
}
