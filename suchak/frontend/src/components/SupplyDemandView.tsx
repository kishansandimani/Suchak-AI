import { useEffect, useMemo, useState } from 'react';
import { api, type CropCatalogItem, type SupplyDemandResponse } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import {
  trAlertExplanation,
  trCrop,
  trDistrict,
  trImbalance,
  trMarket,
  trRisk,
  useI18n,
} from '../lib/i18n.ts';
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
  const { lang, t } = useI18n();
  const qtlUnit = lang === 'kn' ? 'ಕ್ವಿಂ' : lang === 'hi' ? 'क्विं' : 'qt';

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
        label: trMarket(m, lang, true),
        color: palette[idx % palette.length],
      })),
    };
  }, [data, lang]);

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
    if (lang === 'kn') {
      const base = `ಪೂರೈಕೆ ಮತ್ತು ಬೇಡಿಕೆ ವಿಶ್ಲೇಷಣೆಯಲ್ಲಿ ${counts.oversupply} ಹೆಚ್ಚುವರಿ ಪೂರೈಕೆ, ${counts.shortage} ಕೊರತೆ, ${counts.unusual} ಅಸಾಮಾನ್ಯ ಆವಕ ಮತ್ತು ${counts.balanced} ಸಮತೋಲಿತ ಮಾರುಕಟ್ಟೆಗಳಿವೆ.`;
      return topAlert
        ? `${base} ಪ್ರಮುಖ ಸೂಚನೆ: ${trMarket(topAlert.marketName, 'kn')} ನಲ್ಲಿ ${trCrop(topAlert.cropSlug, 'kn')} — ${trImbalance(topAlert.imbalanceStatus, 'kn')}.`
        : base;
    }
    if (lang === 'hi') {
      const base = `आपूर्ति और मांग विश्लेषण में ${counts.oversupply} अधिशेष, ${counts.shortage} कमी, ${counts.unusual} असामान्य आवक उछाल और ${counts.balanced} संतुलित मंडियां हैं।`;
      return topAlert
        ? `${base} प्रमुख संकेत: ${trMarket(topAlert.marketName, 'hi')} में ${trCrop(topAlert.cropSlug, 'hi')} — ${trImbalance(topAlert.imbalanceStatus, 'hi')}।`
        : base;
    }
    const base = `Supply and demand monitoring shows ${counts.oversupply} potential oversupply alerts, ${counts.shortage} shortage signals, ${counts.unusual} unusual arrival spikes, and ${counts.balanced} balanced markets.`;
    if (!topAlert) return base;
    return `${base} Top signal is ${topAlert.cropName} at ${topAlert.marketName}, flagged as ${topAlert.imbalanceStatus} with ${topAlert.riskLevel} risk and latest price Rupees ${topAlert.latestModalPrice.toLocaleString('en-IN')} per quintal. Demand indices are estimated proxies based on price-arrival momentum.`;
  }, [data, counts, lang]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-dark-on-surface">
            {t.supplyView.title}
          </h1>
          <p className="font-body text-body-md text-dark-on-surface-variant">
            {t.supplyView.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
          <VoiceSummaryButton
            voiceId="supply-demand-voice"
            compact
            label={t.supplyView.speakAlerts}
            summaryText={voiceSummary}
          />
          <span className="px-2.5 py-1 rounded-full bg-dark-error-container text-dark-on-error-container">
            {t.supplyView.oversupply}: {counts.oversupply}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-dark-secondary-container/25 text-dark-secondary">
            {t.supplyView.shortage}: {counts.shortage}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container">
            {t.supplyView.spike}: {counts.unusual}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-success-container text-on-success-container">
            {t.supplyView.balanced}: {counts.balanced}
          </span>
        </div>
      </div>

      {/* Transparent Demand Methodology Banner */}
      {data && (
        <div className="bg-dark-surface-container-low border border-dark-secondary/30 rounded-xl p-4 flex items-start gap-3">
          <span className="material-symbols-outlined text-dark-secondary text-[20px] shrink-0 mt-0.5">info</span>
          <p className="font-body text-body-sm text-dark-on-surface-variant leading-relaxed">
            <span className="font-semibold text-dark-on-surface">{t.supplyView.methodologyTitle}</span>
            {lang === 'en' ? data.methodologyNote : t.supplyView.methodologyBody}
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
            <option value="all">{t.supplyView.allMonitoredCrops}</option>
            {crops
              .filter((c) => c.record_count > 0)
              .map((c) => (
                <option key={c.slug} value={c.slug}>
                  {trCrop(c.slug, lang)}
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
                {r === 'all' ? t.supplyView.allRisks : `${trRisk(r, lang)} ${t.supplyView.riskSuffix}`}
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
            {t.supplyView.checkRawLog}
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
                  {t.supplyView.arrivalTitle(trCrop(data.chartCropSlug, lang))}
                </h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">
                  {t.supplyView.arrivalSub}
                </p>
              </div>
              <MultiLineTrendChart
                data={arrivalChartSeries}
                series={marketLineConfigs}
                unit={t.supplyView.unitsQuintals}
              />
            </section>
          )}

          {/* Alerts Stream + Alert Preferences */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-8 flex flex-col gap-3">
              {data.alerts.length === 0 ? (
                <div className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-8 text-center text-sm text-dark-on-surface-variant">
                  {t.supplyView.noAlertsMatch}
                </div>
              ) : (
                data.alerts.map((a) => {
                  const isHigh = a.riskLevel === 'High';
                  const isMod = a.riskLevel === 'Moderate';
                  const cropDisplay = trCrop(a.cropSlug, lang);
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
                            {trRisk(a.riskLevel, lang)} {t.supplyView.riskSuffix} · {trImbalance(a.imbalanceStatus, lang)}
                          </span>
                          <span className="font-label text-label-lg text-dark-on-surface">
                            {cropDisplay} · {trMarket(a.marketName, lang)}
                          </span>
                        </div>
                        <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                          {trDistrict(a.districtName, lang)} · {a.indicatorDate}
                        </span>
                      </div>

                      <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed">
                        {trAlertExplanation(a, lang)}
                      </p>

                      <div className="grid grid-cols-3 gap-3 p-3 rounded-md bg-dark-surface-container text-xs font-mono tabular-nums">
                        <div>
                          <span className="text-dark-on-surface-variant font-body block">{t.supplyView.arrivals3d}</span>
                          <span className="text-dark-on-surface font-semibold">
                            {a.arrivalQtl.toLocaleString('en-IN')} {qtlUnit}
                          </span>
                          <span className="text-dark-secondary ml-1.5">
                            ({a.arrivalChangePct >= 0 ? '+' : ''}
                            {a.arrivalChangePct}%)
                          </span>
                        </div>
                        <div>
                          <span className="text-dark-on-surface-variant font-body block">{t.supplyView.estDemandIdx}</span>
                          <span className="text-dark-on-surface font-semibold">{a.estimatedDemandIndex}</span>
                          <span className="text-dark-on-surface-variant ml-1">{t.supplyView.proxy}</span>
                        </div>
                        <div>
                          <span className="text-dark-on-surface-variant font-body block">{t.supplyView.modalDelta7d}</span>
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
                            {t.supplyView.compareRoutesFor(cropDisplay)}
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            <aside className="xl:col-span-4 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
              <h2 className="font-headline text-headline-sm text-dark-on-surface">{t.supplyView.alertPreferences}</h2>
              {[
                { key: 'priceSpike', label: t.supplyView.prefPriceSpike },
                { key: 'arrivalAnomaly', label: t.supplyView.prefArrivalAnomaly },
                { key: 'freshnessWarn', label: t.supplyView.prefFreshness },
                { key: 'dailyDigest', label: t.supplyView.prefDigest },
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
