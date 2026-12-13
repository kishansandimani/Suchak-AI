import { useEffect, useMemo, useState } from 'react';
import {
  api,
  type CropCatalogItem,
  type DistrictItem,
  type RecommendationsResponse,
} from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { trCrop, trDistrict, trMarket, useI18n } from '../lib/i18n.ts';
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
  const { lang, t } = useI18n();
  const qtlUnit = lang === 'kn' ? 'ಕ್ವಿಂ' : lang === 'hi' ? 'क्विं' : 'qt';
  const kmUnit = lang === 'kn' ? 'ಕಿಮೀ' : lang === 'hi' ? 'किमी' : 'km';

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
    const cropLabel = trCrop(selectedCropSlug, lang);
    const originLabel = trDistrict(result.originDistrictName, lang);
    if (!bestMarket) {
      if (lang === 'kn') return `${originLabel} ದಿಂದ ${cropLabel} ಗಾಗಿ ಸಕ್ರಿಯ ಮಾರುಕಟ್ಟೆ ದಾಖಲೆಗಳಿಲ್ಲ.`;
      if (lang === 'hi') return `${originLabel} से ${cropLabel} के लिए कोई सक्रिय मंडी रिकॉर्ड नहीं मिला।`;
      return `No active market records found for ${result.cropName} from ${result.originDistrictName}.`;
    }
    if (lang === 'kn') {
      return `${originLabel} ದಿಂದ ${result.quantityQtl} ಕ್ವಿಂಟಲ್ ${cropLabel} ಮಾರಾಟಕ್ಕೆ ಅತ್ಯುತ್ತಮ ಎಪಿಎಂಸಿ ${trMarket(bestMarket.marketName, 'kn')}. ನಿವ್ವಳ ಆದಾಯ ₹${bestMarket.expectedNetReturn.toLocaleString('en-IN')}.`;
    }
    if (lang === 'hi') {
      return `${originLabel} से ${result.quantityQtl} क्विंटल ${cropLabel} बेचने के लिए सर्वोत्तम मंडी ${trMarket(bestMarket.marketName, 'hi')} है। अपेक्षित शुद्ध लाभ ₹${bestMarket.expectedNetReturn.toLocaleString('en-IN')} है।`;
    }
    return `Best market recommendation for selling ${result.quantityQtl} quintals of ${result.cropName} from ${result.originDistrictName}. Top APMC is ${bestMarket.marketName} in ${bestMarket.districtName}, offering a modal price of Rupees ${bestMarket.modalPrice.toLocaleString('en-IN')} per quintal. After Rupees ${bestMarket.totalCosts.toLocaleString('en-IN')} in road transport over ${bestMarket.distanceKm} kilometers and mandi handling fees, expected net return is Rupees ${bestMarket.expectedNetReturn.toLocaleString('en-IN')}.`;
  }, [result, bestMarket, lang, selectedCropSlug]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-dark-on-surface">
            {t.advisorView.title}
          </h1>
          <p className="font-body text-body-md text-dark-on-surface-variant mt-0.5">
            {t.advisorView.subtitle}
          </p>
        </div>
        <VoiceSummaryButton
          voiceId="market-advisor-voice"
          label={t.advisorView.speakBest}
          summaryText={voiceSummary}
        />
      </div>

      {/* Configurable Assumptions Panel */}
      <section className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-dark-on-surface">{t.advisorView.crop}</span>
          <select
            value={selectedCropSlug}
            onChange={(e) => onSelectCrop(e.target.value)}
            className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
          >
            {crops.map((c) => (
              <option key={c.slug} value={c.slug}>
                {trCrop(c.slug, lang)}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-dark-on-surface">{t.advisorView.originDistrict}</span>
          <select
            value={originDistrictId}
            onChange={(e) => setOriginDistrictId(Number(e.target.value))}
            className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
          >
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {trDistrict(d.name, lang)}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-dark-on-surface">{t.advisorView.lotQty}</span>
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
          <span className="font-label text-label-md text-dark-on-surface">{t.advisorView.transportRate}</span>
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
          <span className="font-label text-label-md text-dark-on-surface">{t.advisorView.otherCosts}</span>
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
            {lang === 'en'
              ? result.recommendationReason
              : lang === 'kn'
              ? `${trCrop(selectedCropSlug, 'kn')} ಗೆ ಸಕ್ರಿಯ ಎಪಿಎಂಸಿ ಮಾರುಕಟ್ಟೆ ದಾಖಲೆಗಳು ಲಭ್ಯವಿಲ್ಲ.`
              : `${trCrop(selectedCropSlug, 'hi')} के लिए कोई सक्रिय एपीएमसी रिकॉर्ड उपलब्ध नहीं है।`}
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
                      {t.advisorView.bestBadge(
                        result.quantityQtl,
                        trCrop(selectedCropSlug, lang),
                        trDistrict(result.originDistrictName, lang)
                      )}
                    </span>
                    <h2 className="font-headline text-headline-md text-dark-on-surface">
                      {trMarket(bestMarket.marketName, lang)} ({trDistrict(bestMarket.districtName, lang)})
                    </h2>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">
                      {t.advisorView.apmcLabel} {bestMarket.apmcCode} · {t.advisorView.roadAdjusted} {bestMarket.distanceKm} {kmUnit} · {t.advisorView.dateLabel} {bestMarket.latestDate} ({bestMarket.dataFreshnessDays}{t.advisorView.daysOld})
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="font-label text-label-sm text-dark-on-surface-variant block">
                      {t.advisorView.expectedNetReturn}
                    </span>
                    <span className="font-mono text-3xl font-bold tabular-nums text-dark-primary">
                      ₹{bestMarket.expectedNetReturn.toLocaleString('en-IN')}
                    </span>
                    <span className="block font-mono text-mono-sm tabular-nums text-dark-secondary mt-0.5">
                      ₹{bestMarket.netReturnPerQtl.toLocaleString('en-IN')} {t.advisorView.perQtlNet}
                    </span>
                  </div>
                </div>

                <p className="font-body text-body-md text-dark-on-surface-variant leading-relaxed pt-2 border-t border-dark-outline-variant/40">
                  {lang === 'en'
                    ? result.recommendationReason
                    : lang === 'kn'
                    ? `${trDistrict(result.originDistrictName, 'kn')} ದಿಂದ ${result.quantityQtl} ಕ್ವಿಂಟಲ್ ${trCrop(selectedCropSlug, 'kn')} ಗೆ ${trMarket(bestMarket.marketName, 'kn')} ಗರಿಷ್ಠ ನಿವ್ವಳ ಆದಾಯ ₹${bestMarket.expectedNetReturn.toLocaleString('en-IN')} ನೀಡುತ್ತದೆ (₹${bestMarket.modalPrice.toLocaleString('en-IN')}/ಕ್ವಿಂ ಬೆಲೆ, ${bestMarket.distanceKm} ಕಿಮೀ ಸಾಗಣೆ ವೆಚ್ಚ ₹${bestMarket.transportCost.toLocaleString('en-IN')}).`
                    : `${trDistrict(result.originDistrictName, 'hi')} से ${result.quantityQtl} क्विंटल ${trCrop(selectedCropSlug, 'hi')} के लिए ${trMarket(bestMarket.marketName, 'hi')} सबसे अधिक शुद्ध लाभ ₹${bestMarket.expectedNetReturn.toLocaleString('en-IN')} देता है (मॉडल भाव ₹${bestMarket.modalPrice.toLocaleString('en-IN')}/क्विं, ${bestMarket.distanceKm} किमी परिवहन लागत ₹${bestMarket.transportCost.toLocaleString('en-IN')}).`}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono tabular-nums text-xs">
                  <div className="p-3 rounded-md bg-dark-surface-container">
                    <span className="text-dark-on-surface-variant font-body block">{t.advisorView.grossRevenue}</span>
                    <span className="font-semibold text-dark-on-surface text-sm mt-0.5 block">
                      ₹{bestMarket.grossRevenue.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-3 rounded-md bg-dark-surface-container">
                    <span className="text-dark-on-surface-variant font-body block">{t.advisorView.transportCost}</span>
                    <span className="font-semibold text-dark-error text-sm mt-0.5 block">
                      −₹{bestMarket.transportCost.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-3 rounded-md bg-dark-surface-container">
                    <span className="text-dark-on-surface-variant font-body block">{t.advisorView.mandiFeeHandling}</span>
                    <span className="font-semibold text-dark-error text-sm mt-0.5 block">
                      −₹{(bestMarket.mandiFeeCost + bestMarket.handlingCost).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-3 rounded-md bg-dark-surface-container">
                    <span className="text-dark-on-surface-variant font-body block">{t.advisorView.otherDispatchCosts}</span>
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
                  <h3 className="font-headline text-headline-sm text-dark-on-surface">{t.advisorView.netReturnComparison}</h3>
                </div>
                <HorizontalComparisonChart
                  items={result.recommendations.map((r) => ({
                    label: trMarket(r.marketName, lang, true),
                    sublabel: `${r.distanceKm} ${kmUnit} · ₹${r.modalPrice}/${qtlUnit}`,
                    value: r.expectedNetReturn,
                    highlight: r.isRecommended,
                  }))}
                />
              </div>

              <div className="lg:col-span-8 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-headline-sm text-dark-on-surface">
                    {t.advisorView.rankedTableTitle}
                  </h3>
                  <span className="font-mono text-mono-sm text-dark-secondary">{t.advisorView.lotLabel(result.quantityQtl)}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-dark-surface-container border-b border-dark-outline-variant/60 text-dark-on-surface-variant">
                      <tr>
                        <th className="px-3 py-3 font-label">{t.advisorView.colMarket}</th>
                        <th className="px-2 py-3 font-label text-right">{t.advisorView.colDist}</th>
                        <th className="px-2 py-3 font-label text-right">{t.advisorView.colModal}</th>
                        <th className="px-2 py-3 font-label text-right">{t.advisorView.colGross}</th>
                        <th className="px-2 py-3 font-label text-right">{t.advisorView.colTransport}</th>
                        <th className="px-2 py-3 font-label text-right">{t.advisorView.colFeesOther}</th>
                        <th className="px-3 py-3 font-label text-right">{t.advisorView.colNetReturn}</th>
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
                              #{i + 1} {trMarket(r.marketName, lang)}
                            </div>
                            <div className="text-dark-on-surface-variant">
                              {trDistrict(r.districtName, lang)} · {r.latestDate}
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
                <span className="font-semibold text-dark-on-surface">{t.advisorView.assumptionsTitle}</span>
                {t.advisorView.assumptionsBody(
                  result.assumptions.roadFactor,
                  result.assumptions.transportRatePerKmQtl,
                  result.assumptions.otherCostPerQtl
                )}
              </div>
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}
