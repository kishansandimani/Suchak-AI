import { useEffect, useMemo, useState } from 'react';
import { api, type DashboardResponse, type ForecastResponse } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { ForecastChart, MultiLineTrendChart } from './Charts.tsx';
import { CropVisual } from './CropVisual.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';
import type { SectionId } from '../App.tsx';

export function DashboardView({
  userName,
  onSelectCrop,
  onNavigate,
}: {
  userName: string;
  onSelectCrop: (slug: string) => void;
  onNavigate: (tab: SectionId) => void;
}) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chartCrop, setChartCrop] = useState<string>('chilli');
  const [cropForecast, setCropForecast] = useState<ForecastResponse | null>(null);
  const [moverFilter, setMoverFilter] = useState<'all' | 'up' | 'down'>('all');
  const [tableViewMode, setTableViewMode] = useState<'matrix' | 'flat'>('matrix');
  const [tableCropFilter, setTableCropFilter] = useState<string>('all');
  const [tableSearch, setTableSearch] = useState<string>('');
  const [flatSortKey, setFlatSortKey] = useState<'modalPrice' | 'deltaFromAvgPct' | 'change7dPct' | 'arrivalsQtl'>('modalPrice');
  const [flatSortDir, setFlatSortDir] = useState<'desc' | 'asc'>('desc');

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
        const cropMatches = g.cropName.toLowerCase().includes(q) || g.category.toLowerCase().includes(q);
        if (cropMatches) return g;
        const matchedDistricts = g.districts.filter(
          (d) =>
            d.districtName.toLowerCase().includes(q) ||
            d.marketName.toLowerCase().includes(q) ||
            d.region.toLowerCase().includes(q)
        );
        return { ...g, districts: matchedDistricts };
      })
      .filter((g) => g.districts.length > 0);
  }, [data, tableCropFilter, tableSearch]);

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
  }, [data]);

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
            Unable to load dashboard metrics
          </h2>
          <p className="text-sm text-dark-error mt-1">{error || 'No response from market intelligence API'}</p>
        </div>
        <button
          onClick={load}
          className="px-4 py-2 text-sm font-semibold bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary rounded-DEFAULT"
        >
          Retry
        </button>
      </div>
    );
  }

  const { kpis, movements, trendSeries, alerts, recentActivity, districtComparison = [], dataDisclaimer } = data;
  const firstName = userName.split(/\s+/)[0] || 'Partner';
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
              <span className="font-label text-label-sm">SUCHAK Market Brief</span>
            </span>
            <span className="font-body text-body-sm text-dark-on-surface-variant">
              Latest Record {kpis.latestDate} · {kpis.totalRecords.toLocaleString('en-IN')} APMC Observations
            </span>
          </div>

          <h1 className="font-headline text-headline-lg text-dark-on-surface text-balance">
            Welcome back, {firstName} — {kpis.marketsMonitored} Karnataka APMCs active across {kpis.cropsMonitored} crops
          </h1>

          <p className="font-body text-body-md text-dark-on-surface-variant max-w-prose text-pretty">
            {topMover
              ? `${topMover.name} leads 7-day movement (${topMover.changePct >= 0 ? '+' : ''}${topMover.changePct}%) at ₹${topMover.currentModalAvg.toLocaleString('en-IN')}/qt, while ${alerts.length} supply-demand signals are active across monitored mandis.`
              : 'Review walk-forward ML forecasts and net-return APMC routes before dispatching today’s lots.'}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('forecast')}
              className="suchak-btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">trending_up</span>
              <span className="font-label text-label-lg">Open Price Forecast</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('recommend')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-dark-surface-container text-dark-primary border border-dark-outline-variant hover:bg-dark-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">route</span>
              <span className="font-label text-label-lg">Find Best Mandi</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('crops')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-dark-surface-container text-dark-on-surface border border-dark-outline-variant hover:bg-dark-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">eco</span>
              <span className="font-label text-label-lg">Select Crop & Market</span>
            </button>
            <VoiceSummaryButton
              voiceId="dashboard-voice-summary"
              label="Speak Brief"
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
              Karnataka APMC Network
            </span>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-dark-surface-container/90 border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary/60"
            >
              <span className="material-symbols-outlined text-[14px]">refresh</span>
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </section>

      {/* 6 KPI Cards */}
      <section aria-label="Key market indicators" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 items-stretch">
        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">Crops Monitored</span>
            <span className="material-symbols-outlined text-dark-primary text-[20px]">eco</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">{kpis.cropsMonitored}</span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
              {kpis.marketsMonitored} APMCs
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            of {kpis.totalCatalogCrops} catalogued crops
          </p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">Avg Market Price</span>
            <span className="material-symbols-outlined text-dark-primary text-[20px]">currency_rupee</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
              ₹{kpis.avgModalPrice.toLocaleString('en-IN')}
            </span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-dark-surface-container text-dark-secondary">
              /qtl
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">Cross-market latest modal</p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">Highest Crop Price</span>
            <span className="material-symbols-outlined text-success text-[20px]">arrow_upward</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-primary tabular-nums">
              {kpis.highestCrop ? `₹${kpis.highestCrop.modalPrice.toLocaleString('en-IN')}` : '—'}
            </span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
              Peak
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant truncate">
            {kpis.highestCrop ? `${kpis.highestCrop.cropName} · ${kpis.highestCrop.marketName.replace(' APMC', '')}` : '—'}
          </p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">Lowest Crop Price</span>
            <span className="material-symbols-outlined text-dark-secondary text-[20px]">arrow_downward</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
              {kpis.lowestCrop ? `₹${kpis.lowestCrop.modalPrice.toLocaleString('en-IN')}` : '—'}
            </span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-dark-surface-container text-dark-on-surface-variant">
              Floor
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant truncate">
            {kpis.lowestCrop ? `${kpis.lowestCrop.cropName} · ${kpis.lowestCrop.marketName.replace(' APMC', '')}` : '—'}
          </p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">Market Trend (7D)</span>
            <span className="material-symbols-outlined text-dark-secondary text-[20px]">trending_up</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">
              {marketTrend7d.avgPct >= 0 ? '+' : ''}
              {marketTrend7d.avgPct}%
            </span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-dark-secondary-container/25 text-dark-secondary">
              {marketTrend7d.avgPct >= 0 ? 'Firming' : 'Easing'}
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            {marketTrend7d.up} Up · {marketTrend7d.down} Down
          </p>
        </article>

        <article className="suchak-card-enhanced h-full bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-dark-on-surface-variant">Market Alerts</span>
            <span className="material-symbols-outlined text-dark-error text-[20px]">warning</span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-mono-lg text-dark-on-surface tabular-nums">{alerts.length}</span>
            <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-dark-error-container text-dark-on-error-container">
              {highRiskCount} High
            </span>
          </div>
          <p className="font-body text-body-sm text-dark-on-surface-variant">Shortage & spike signals</p>
        </article>
      </section>

      {/* Primary Charts Row */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <article className="xl:col-span-8 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">
                Market Price Overview Chart
              </h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                {chartCrop === 'all_staples'
                  ? '30-Day Karnataka Statewide Average Across 5 Staple Crops · ₹/quintal'
                  : cropForecast
                  ? `${cropForecast.cropName} · ${cropForecast.marketName} (${cropForecast.districtName}) · ${cropForecast.selectedModel}`
                  : 'Loading observed & model forecast series...'}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={chartCrop}
                onChange={(e) => setChartCrop(e.target.value)}
                aria-label="Select chart crop"
                className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-1.5 text-body-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
              >
                <option value="chilli">Byadgi Chilli (Observed + 14D ML)</option>
                <option value="tomato">Tomato (Observed + 14D ML)</option>
                <option value="onion">Onion (Observed + 14D ML)</option>
                <option value="potato">Potato (Observed + 14D ML)</option>
                <option value="maize">Maize (Observed + 14D ML)</option>
                <option value="paddy">Paddy (Observed + 14D ML)</option>
                <option value="all_staples">All 5 Staples (30D Multi-Line)</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (chartCrop !== 'all_staples') onSelectCrop(chartCrop);
                  onNavigate('forecast');
                }}
                className="px-3 py-1.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm hover:opacity-90"
              >
                Full Forecast →
              </button>
            </div>
          </div>

          {chartCrop === 'all_staples' ? (
            <MultiLineTrendChart
              data={trendSeries}
              series={[
                { key: 'onion', label: 'Onion', color: '#F59E0B' },
                { key: 'paddy', label: 'Paddy', color: '#57F1DB' },
                { key: 'potato', label: 'Potato', color: '#7BD0FF' },
                { key: 'maize', label: 'Maize', color: '#A78BFA' },
                { key: 'tomato', label: 'Tomato', color: '#FF8796' },
              ]}
            />
          ) : cropForecast ? (
            <ForecastChart points={cropForecast.points.slice(-45)} />
          ) : (
            <div className="h-72 flex items-center justify-center text-sm text-dark-on-surface-variant">
              Loading chart series...
            </div>
          )}
        </article>

        {/* Top-Performing Crops */}
        <article className="xl:col-span-4 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">Top-Performing Crops</h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">7-day modal price shifts</p>
            </div>
            <div className="inline-flex rounded-DEFAULT bg-dark-surface-container p-0.5 border border-dark-outline-variant/60">
              {(['all', 'up', 'down'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setMoverFilter(f)}
                  className={`px-2.5 py-1 rounded-sm text-[11px] font-label capitalize ${
                    moverFilter === f
                      ? 'bg-dark-primary-container text-dark-on-primary font-semibold'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {f}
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
                    <CropVisual slug={m.slug} name={m.name} imageUrl={m.imageUrl} sizeClass="w-10 h-10" />
                    <div className="min-w-0">
                      <p className="font-label text-label-lg text-dark-on-surface truncate">{m.name}</p>
                      <p className="font-body text-body-sm text-dark-on-surface-variant truncate">
                        {m.category} · ₹{m.currentModalAvg.toLocaleString('en-IN')}/qt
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
              Side-by-Side APMC District Modal Price Variations
            </h2>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Latest mandi modal prices (₹/quintal), cross-district spread, and percentage variance against state crop average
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
                Side-by-Side Matrix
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
                District Breakdown
              </button>
            </div>

            <select
              value={tableCropFilter}
              onChange={(e) => setTableCropFilter(e.target.value)}
              aria-label="Filter comparison table by commodity"
              className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-1.5 text-body-sm text-dark-on-surface focus:border-dark-primary focus:outline-none"
            >
              <option value="all">All Commodities ({districtComparison.length})</option>
              {districtComparison.map((c) => (
                <option key={c.cropSlug} value={c.cropSlug}>
                  {c.cropName} ({c.districts.length} districts)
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
                placeholder="Filter district, APMC, or crop..."
                aria-label="Filter district price table"
                className="w-52 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container pl-8 pr-3 py-1.5 text-body-sm text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {filteredDistrictComparison.length === 0 ? (
          <div className="py-10 px-4 text-center border border-dashed border-dark-outline-variant/60 rounded-lg flex flex-col items-center gap-3">
            <p className="font-body text-body-md text-dark-on-surface-variant">
              No APMC district records match the current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setTableCropFilter('all');
                setTableSearch('');
              }}
              className="px-4 py-2 rounded-DEFAULT bg-dark-surface-container border border-dark-outline-variant text-xs font-label font-semibold text-dark-primary hover:bg-dark-surface-container-high"
            >
              Reset Filters
            </button>
          </div>
        ) : tableViewMode === 'matrix' ? (
          <div className="overflow-x-auto border border-dark-outline-variant/60 rounded-lg">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-dark-outline-variant/70 bg-dark-surface-container text-dark-on-surface-variant">
                  <th className="py-3 px-4 font-label text-label-sm font-semibold whitespace-nowrap">
                    Commodity
                  </th>
                  <th className="py-3 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    State Avg
                  </th>
                  <th className="py-3 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    District Spread
                  </th>
                  {Array.from({ length: maxMatrixDistrictCols }).map((_, idx) => (
                    <th
                      key={idx}
                      className="py-3 px-4 font-label text-label-sm font-semibold whitespace-nowrap border-l border-dark-outline-variant/40"
                    >
                      {idx === 0 ? 'Peak District (#1)' : `Major District (#${idx + 1})`}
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
                          {crop.cropName}
                        </div>
                        <div className="font-body text-xs text-dark-on-surface-variant">
                          {crop.category} · {crop.districts.length} APMCs
                        </div>
                      </button>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="font-mono text-mono-md text-dark-on-surface tabular-nums">
                        ₹{crop.stateAvgModal.toLocaleString('en-IN')}
                      </div>
                      <div className="font-mono text-[11px] text-dark-on-surface-variant tabular-nums">
                        /quintal
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="font-mono text-mono-md text-dark-secondary tabular-nums">
                        ₹{crop.spreadAmount.toLocaleString('en-IN')}
                      </div>
                      <div className="font-mono text-[11px] text-dark-on-surface-variant tabular-nums">
                        {crop.spreadPct}% range
                      </div>
                    </td>

                    {Array.from({ length: maxMatrixDistrictCols }).map((_, idx) => {
                      const d = crop.districts[idx];
                      if (!d) {
                        return (
                          <td
                            key={idx}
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
                          key={d.marketId}
                          className="py-3.5 px-4 border-l border-dark-outline-variant/40 whitespace-nowrap"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-label text-label-md text-dark-on-surface">
                              {d.districtName}
                            </span>
                            <span className="font-mono text-mono-md font-semibold text-dark-on-surface tabular-nums">
                              ₹{d.modalPrice.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-1 text-[11px]">
                            <span className="text-dark-on-surface-variant truncate max-w-[110px]">
                              {d.marketName.replace(' APMC', '')}
                            </span>
                            <span
                              className={`font-mono tabular-nums ${
                                aboveAvg ? 'text-dark-primary' : 'text-dark-error'
                              }`}
                            >
                              {aboveAvg ? '+' : ''}
                              {d.deltaFromAvgPct}% vs avg
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px] text-dark-on-surface-variant font-mono tabular-nums">
                            <span>{d.arrivalsQtl.toLocaleString('en-IN')} qt</span>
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
                    District / Region
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold whitespace-nowrap">
                    APMC Yard
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold whitespace-nowrap">
                    Commodity
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleFlatSort('modalPrice')}
                      className="inline-flex items-center gap-1 hover:text-dark-on-surface"
                    >
                      <span>Modal (₹/qt)</span>
                      {flatSortKey === 'modalPrice' && (
                        <span>{flatSortDir === 'desc' ? '↓' : '↑'}</span>
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    Min – Max (₹/qt)
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleFlatSort('deltaFromAvgPct')}
                      className="inline-flex items-center gap-1 hover:text-dark-on-surface"
                    >
                      <span>Var. vs State Avg</span>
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
                      <span>7D Shift</span>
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
                      <span>Arrivals</span>
                      {flatSortKey === 'arrivalsQtl' && (
                        <span>{flatSortDir === 'desc' ? '↓' : '↑'}</span>
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-4 font-label text-label-sm font-semibold text-right whitespace-nowrap">
                    Action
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
                          {row.districtName}
                        </span>
                        <span className="text-xs text-dark-on-surface-variant ml-1.5">
                          · {row.region}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-body text-body-sm text-dark-on-surface-variant">
                        {row.marketName} · <span className="font-mono text-xs">{row.apmcCode}</span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-label text-label-md text-dark-on-surface">
                        {row.cropName}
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
                        {row.arrivalsQtl.toLocaleString('en-IN')} qt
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
                          Forecast →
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
              <h2 className="font-headline text-headline-md text-dark-on-surface">Important Market Alerts</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('supply')}
              className="font-label text-label-md text-dark-primary hover:underline"
            >
              View Supply-Demand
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
                        {a.cropName} · {a.marketName.replace(' APMC', '')}
                      </h3>
                      <p className="font-body text-body-sm text-dark-on-surface-variant">{a.imbalanceStatus}</p>
                    </div>
                    <span
                      className={`font-label text-label-sm px-2.5 py-1 rounded-full shrink-0 ${
                        isHigh
                          ? 'bg-dark-error-container text-dark-on-error-container'
                          : 'bg-dark-secondary-container/25 text-dark-secondary'
                      }`}
                    >
                      {a.riskLevel} Risk
                    </span>
                  </header>
                  <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">
                    {a.explanation}
                  </p>
                  <footer className="flex items-center justify-between pt-2 border-t border-dark-outline-variant/40">
                    <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                      {a.priceChange7dPct >= 0 ? '+' : ''}
                      {a.priceChange7dPct}% 7D · ₹{a.latestModalPrice.toLocaleString('en-IN')}/qt
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCrop(a.cropSlug);
                        onNavigate(a.imbalanceStatus === 'Potential Oversupply' ? 'recommend' : 'forecast');
                      }}
                      className="font-label text-label-md text-dark-primary hover:underline"
                    >
                      {a.imbalanceStatus === 'Potential Oversupply' ? 'Compare markets' : 'View forecast'}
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
              <h2 className="font-headline text-headline-sm text-dark-on-surface">Recent Market Activity</h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Latest APMC yard records from SQLite
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('data')}
              className="font-label text-label-md text-dark-primary hover:underline"
            >
              Data Explorer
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
                      {row.market_name} · {row.crop_name}
                    </p>
                    <p className="font-body text-body-sm text-dark-on-surface-variant tabular-nums">
                      {row.arrivals_qtl.toLocaleString('en-IN')} qt arrived · Modal ₹
                      {row.modal_price.toLocaleString('en-IN')}/qt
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
          <span className="font-semibold text-dark-on-surface">Market Intelligence & Data Provenance: </span>
          {dataDisclaimer}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('simulate')}
            className="px-3.5 py-2 text-xs font-medium bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface rounded-DEFAULT hover:bg-dark-surface-container-high"
          >
            What-If Simulator
          </button>
          <button
            type="button"
            onClick={() => onNavigate('models')}
            className="px-3.5 py-2 text-xs font-medium bg-dark-surface-container border border-dark-primary/30 text-dark-primary rounded-DEFAULT hover:bg-dark-surface-container-high"
          >
            Model Intelligence
          </button>
        </div>
      </div>
    </div>
  );
}
