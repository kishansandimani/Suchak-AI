import { useEffect, useMemo, useState } from 'react';
import {
  api,
  type CropCatalogItem,
  type DistrictItem,
  type RecommendationsResponse,
} from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { HorizontalComparisonChart } from './Charts.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

export function MarketAdvisorView({
  selectedCropSlug,
  onSelectCrop,
}: {
  selectedCropSlug: string;
  onSelectCrop: (slug: string) => void;
}) {
  const [crops, setCrops] = useState<CropCatalogItem[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [originDistrictId, setOriginDistrictId] = useState<number>(1);
  const [qty, setQty] = useState<number>(20);
  const [transportRate, setTransportRate] = useState<number>(3.5);
  const [otherCost, setOtherCost] = useState<number>(35);
  const [result, setResult] = useState<RecommendationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .fetchCropsCatalog()
      .then((res) => {
        setCrops(res.crops);
        setDistricts(res.districts);
        if (res.districts.length > 0) {
          setOriginDistrictId(res.districts[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const loadRecommendations = async () => {
    if (!originDistrictId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.fetchRecommendations({
        crop: selectedCropSlug,
        originDistrictId,
        qty,
        transportRate,
        otherCost,
      });
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to compute net return ranking');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecommendations();
  }, [selectedCropSlug, originDistrictId, qty, transportRate, otherCost]);

  const bestMarket = result?.recommendations[0] ?? null;

  const voiceSummary = useMemo(() => {
    if (!result) return '';
    if (!bestMarket) {
      return `No active market records found for ${result.cropName} from ${result.originDistrictName}.`;
    }
    return `Best market recommendation for selling ${result.quantityQtl} quintals of ${result.cropName} from ${result.originDistrictName}. Top APMC is ${bestMarket.marketName} in ${bestMarket.districtName}, offering a modal price of Rupees ${bestMarket.modalPrice.toLocaleString('en-IN')} per quintal. After Rupees ${bestMarket.totalCosts.toLocaleString('en-IN')} in road transport over ${bestMarket.distanceKm} kilometers and mandi handling fees, expected net return is Rupees ${bestMarket.expectedNetReturn.toLocaleString('en-IN')}.`;
  }, [result, bestMarket]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-dark-on-surface">
            Net-Return Market Recommendation Engine
          </h1>
          <p className="font-body text-body-md text-dark-on-surface-variant mt-0.5">
            Ranks Karnataka APMCs by Expected Net Return = Selling Revenue − Road Transport − Mandi & Handling Fees.
          </p>
        </div>
        <VoiceSummaryButton
          voiceId="market-advisor-voice"
          label="Speak Best Mandi"
          summaryText={voiceSummary}
        />
      </div>

      {/* Configurable Assumptions Panel */}
      <section className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-dark-on-surface">Crop</span>
          <select
            value={selectedCropSlug}
            onChange={(e) => onSelectCrop(e.target.value)}
            className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
          >
            {crops.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-dark-on-surface">Origin District</span>
          <select
            value={originDistrictId}
            onChange={(e) => setOriginDistrictId(Number(e.target.value))}
            className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
          >
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-dark-on-surface">Lot Quantity (qtl)</span>
          <input
            type="number"
            min={1}
            max={500}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
            className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md font-mono tabular-nums text-dark-on-surface focus:border-dark-primary focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-dark-on-surface">Transport (₹ / km / qtl)</span>
          <input
            type="number"
            min={0.5}
            max={25}
            step={0.5}
            value={transportRate}
            onChange={(e) => setTransportRate(Math.max(0.5, Number(e.target.value) || 0.5))}
            className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md font-mono tabular-nums text-dark-on-surface focus:border-dark-primary focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-dark-on-surface">Other Costs (₹ / qtl)</span>
          <input
            type="number"
            min={0}
            max={1000}
            step={5}
            value={otherCost}
            onChange={(e) => setOtherCost(Math.max(0, Number(e.target.value) || 0))}
            className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md font-mono tabular-nums text-dark-on-surface focus:border-dark-primary focus:outline-none"
          />
        </label>
      </section>

      {error && (
        <div className="bg-dark-error-container border border-dark-error/40 rounded-xl p-4 text-sm text-dark-on-error-container">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-80 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl animate-pulse" />
      ) : result ? (
        result.recommendations.length === 0 ? (
          <div className="bg-dark-surface-container-low border border-amber-400/35 rounded-xl p-8 text-center text-sm text-dark-on-surface-variant">
            {result.recommendationReason}
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {/* Best Recommended Market Spotlight */}
            {bestMarket && (
              <section className="suchak-card-enhanced bg-dark-surface-container-low border border-dark-primary/45 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      <span className="material-symbols-outlined text-[15px]">workspace_premium</span>
                      Best Net-Return Market for {result.quantityQtl} qtl {result.cropName} from {result.originDistrictName}
                    </span>
                    <h2 className="font-headline text-headline-md text-dark-on-surface">
                      {bestMarket.marketName} ({bestMarket.districtName})
                    </h2>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">
                      APMC {bestMarket.apmcCode} · Road-adjusted {bestMarket.distanceKm} km · Date {bestMarket.latestDate} ({bestMarket.dataFreshnessDays}d old)
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="font-label text-label-sm text-dark-on-surface-variant block">
                      Expected Net Return
                    </span>
                    <span className="font-mono text-3xl font-bold tabular-nums text-dark-primary">
                      ₹{bestMarket.expectedNetReturn.toLocaleString('en-IN')}
                    </span>
                    <span className="block font-mono text-mono-sm tabular-nums text-dark-secondary mt-0.5">
                      ₹{bestMarket.netReturnPerQtl.toLocaleString('en-IN')} / qtl net
                    </span>
                  </div>
                </div>

                <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed pt-2 border-t border-dark-outline-variant/40">
                  {result.recommendationReason}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono tabular-nums text-xs">
                  <div className="p-3 rounded-md bg-dark-surface-container">
                    <span className="text-dark-on-surface-variant font-body block">Gross Revenue</span>
                    <span className="font-semibold text-dark-on-surface text-sm mt-0.5 block">
                      ₹{bestMarket.grossRevenue.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-3 rounded-md bg-dark-surface-container">
                    <span className="text-dark-on-surface-variant font-body block">Transport Cost</span>
                    <span className="font-semibold text-dark-error text-sm mt-0.5 block">
                      −₹{bestMarket.transportCost.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-3 rounded-md bg-dark-surface-container">
                    <span className="text-dark-on-surface-variant font-body block">Mandi Fee & Handling</span>
                    <span className="font-semibold text-dark-error text-sm mt-0.5 block">
                      −₹{(bestMarket.mandiFeeCost + bestMarket.handlingCost).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-3 rounded-md bg-dark-surface-container">
                    <span className="text-dark-on-surface-variant font-body block">Other Dispatch Costs</span>
                    <span className="font-semibold text-dark-error text-sm mt-0.5 block">
                      −₹{(bestMarket.otherCosts - bestMarket.mandiFeeCost - bestMarket.handlingCost).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </section>
            )}

            {/* Chart + Ranked Breakdown Table */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-4 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-6 flex flex-col gap-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-dark-primary text-[20px]">local_shipping</span>
                  <h3 className="font-headline text-headline-sm text-dark-on-surface">Net Return Comparison</h3>
                </div>
                <HorizontalComparisonChart
                  items={result.recommendations.map((r) => ({
                    label: r.marketName.replace(' APMC', ''),
                    sublabel: `${r.distanceKm} km · ₹${r.modalPrice}/qt`,
                    value: r.expectedNetReturn,
                    highlight: r.isRecommended,
                  }))}
                />
              </div>

              <div className="lg:col-span-8 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-headline-sm text-dark-on-surface">
                    All Eligible Markets Ranked by Net Return
                  </h3>
                  <span className="font-mono text-mono-sm text-dark-secondary">Lot: {result.quantityQtl} qtl</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-dark-surface-container border-b border-dark-outline-variant/60 text-dark-on-surface-variant">
                      <tr>
                        <th className="px-3 py-3 font-label">Market</th>
                        <th className="px-2 py-3 font-label text-right">Dist (km)</th>
                        <th className="px-2 py-3 font-label text-right">Modal (₹/qtl)</th>
                        <th className="px-2 py-3 font-label text-right">Gross (₹)</th>
                        <th className="px-2 py-3 font-label text-right">Transport</th>
                        <th className="px-2 py-3 font-label text-right">Fees/Other</th>
                        <th className="px-3 py-3 font-label text-right">Net Return</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-dark-outline-variant/40 font-mono tabular-nums">
                      {result.recommendations.map((r, i) => (
                        <tr
                          key={r.marketId}
                          className={r.isRecommended ? 'bg-dark-primary-container/10' : 'hover:bg-dark-surface-container/60'}
                        >
                          <td className="px-3 py-3 font-sans">
                            <div className={`font-semibold ${r.isRecommended ? 'text-dark-primary' : 'text-dark-on-surface'}`}>
                              #{i + 1} {r.marketName}
                            </div>
                            <div className="text-dark-on-surface-variant">
                              {r.districtName} · {r.latestDate}
                            </div>
                          </td>
                          <td className="px-2 py-3 text-right text-dark-on-surface-variant">{r.distanceKm}</td>
                          <td className="px-2 py-3 text-right text-dark-on-surface">
                            ₹{r.modalPrice.toLocaleString('en-IN')}
                          </td>
                          <td className="px-2 py-3 text-right text-dark-on-surface-variant">
                            ₹{r.grossRevenue.toLocaleString('en-IN')}
                          </td>
                          <td className="px-2 py-3 text-right text-dark-error">
                            −₹{r.transportCost.toLocaleString('en-IN')}
                          </td>
                          <td className="px-2 py-3 text-right text-dark-error">
                            −₹{r.otherCosts.toLocaleString('en-IN')}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-dark-primary">
                            ₹{r.expectedNetReturn.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* Cost Model Assumptions Transparency */}
            <div className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-4 flex items-start gap-3 text-xs text-dark-on-surface-variant">
              <span className="material-symbols-outlined text-dark-secondary text-[18px] shrink-0 mt-0.5">
                calculate
              </span>
              <div>
                <span className="font-semibold text-dark-on-surface">Cost Model Assumptions: </span>
                Road distance = Haversine km × {result.assumptions.roadFactor} Karnataka highway winding factor · Transport rate = ₹
                {result.assumptions.transportRatePerKmQtl}/km/qtl · {result.assumptions.mandiFeeNote} + ₹
                {result.assumptions.otherCostPerQtl}/qtl miscellaneous packing/weighing.
              </div>
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}
