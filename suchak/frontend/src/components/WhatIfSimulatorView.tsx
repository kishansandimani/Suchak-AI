import { useEffect, useMemo, useState } from 'react';
import {
  api,
  type CropCatalogItem,
  type CropDetailResponse,
  type SimulationResponse,
} from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import {
  trCrop,
  trDistrict,
  trMarket,
  trOutlook,
  trSimulationExplanation,
  useI18n,
} from '../lib/i18n.ts';
import { MultiLineTrendChart } from './Charts.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

export function WhatIfSimulatorView({
  selectedCropSlug,
  onSelectCrop,
}: {
  selectedCropSlug: string;
  onSelectCrop: (slug: string) => void;
}) {
  const [crops, setCrops] = useState<CropCatalogItem[]>([]);
  const [markets, setMarkets] = useState<CropDetailResponse['marketComparison']>([]);
  const [marketId, setMarketId] = useState<number>(0);
  const [arrivalDeltaPct, setArrivalDeltaPct] = useState<number>(20);
  const [demandDeltaPct, setDemandDeltaPct] = useState<number>(0);
  const [periodDays, setPeriodDays] = useState<number>(14);
  const [quantityQtl, setQuantityQtl] = useState<number>(20);
  const [simResult, setSimResult] = useState<SimulationResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { lang, t } = useI18n();
  const qtlUnit = lang === 'kn' ? 'ಕ್ವಿಂ' : lang === 'hi' ? 'क्विं' : 'qt';

  useEffect(() => {
    api
      .fetchCropsCatalog()
      .then((res) => setCrops(res.crops.filter((c) => c.record_count > 0)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api
      .fetchCropDetail(selectedCropSlug)
      .then((res) => {
        setMarkets(res.marketComparison);
        if (res.marketComparison.length > 0) {
          const firstId = res.marketComparison[0].market_id;
          setMarketId(firstId);
          void executeSimulation(selectedCropSlug, firstId, arrivalDeltaPct, demandDeltaPct, periodDays, quantityQtl);
        }
      })
      .catch(() => setMarkets([]));
  }, [selectedCropSlug]);

  const executeSimulation = async (
    crop: string,
    mId: number,
    arrDelta: number,
    demDelta: number,
    days: number,
    qty: number
  ) => {
    if (!mId) return;
    setRunning(true);
    setError(null);
    try {
      const res = await api.runSimulation({
        crop,
        marketId: mId,
        arrivalDeltaPct: arrDelta,
        demandDeltaPct: demDelta,
        periodDays: days,
        quantityQtl: qty,
      });
      setSimResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Simulation failed');
    } finally {
      setRunning(false);
    }
  };

  const voiceSummary = useMemo(() => {
    if (!simResult) return '';
    if (lang === 'kn') {
      return `${simResult.periodDays} ದಿನಗಳಲ್ಲಿ ${trMarket(simResult.marketName, 'kn')} ನಲ್ಲಿ ${trCrop(simResult.cropSlug || simResult.cropName, 'kn')} ಸಿಮ್ಯುಲೇಶನ್. ಆಧಾರ ಬೆಲೆ ₹${simResult.baselinePrice.toLocaleString('en-IN')} ನಿಂದ ₹${simResult.simulatedPrice.toLocaleString('en-IN')} (${simResult.priceChangePct}%) ಗೆ ಬದಲಾಗುತ್ತದೆ. ದೃಷ್ಟಿಕೋನ: ${trOutlook(simResult.imbalanceOutlook, 'kn')}.`;
    }
    if (lang === 'hi') {
      return `${simResult.periodDays} दिनों में ${trMarket(simResult.marketName, 'hi')} में ${trCrop(simResult.cropSlug || simResult.cropName, 'hi')} का सिमुलेशन। आधार भाव ₹${simResult.baselinePrice.toLocaleString('en-IN')} से ₹${simResult.simulatedPrice.toLocaleString('en-IN')} (${simResult.priceChangePct}%) होता है। दृष्टिकोण: ${trOutlook(simResult.imbalanceOutlook, 'hi')}।`;
    }
    return `Simulated estimate for ${simResult.cropName} at ${simResult.marketName} over ${simResult.periodDays} days, with ${simResult.arrivalDeltaPct} percent arrival change and ${simResult.demandDeltaPct} percent demand shift. Baseline modal price of Rupees ${simResult.baselinePrice.toLocaleString('en-IN')} shifts to an estimated Rupees ${simResult.simulatedPrice.toLocaleString('en-IN')} per quintal, a ${simResult.priceChangePct} percent move. Net return for ${simResult.quantityQtl} quintals moves from Rupees ${simResult.baselineNetReturn.toLocaleString('en-IN')} to ${simResult.simulatedNetReturn.toLocaleString('en-IN')}. Outlook: ${simResult.imbalanceOutlook}.`;
  }, [simResult, lang]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-dark-on-surface">
            {t.simView.title}
          </h1>
          <p className="font-body text-body-md text-dark-on-surface-variant mt-0.5">
            {t.simView.subtitle}
          </p>
        </div>
        <VoiceSummaryButton
          voiceId="whatif-simulator-voice"
          label={t.simView.speakSim}
          summaryText={voiceSummary}
        />
      </div>

      {/* Clear Simulated Estimate Warning */}
      <div className="bg-warning-container border border-amber-400/35 rounded-xl p-4 flex items-start gap-3">
        <span className="material-symbols-outlined text-on-warning-container text-[20px] shrink-0 mt-0.5">
          science
        </span>
        <p className="font-body text-body-sm text-on-warning-container leading-relaxed">
          <span className="font-semibold">{t.simView.warningTitle}</span>
          {t.simView.warningBody}
        </p>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls Column */}
        <div className="lg:col-span-4 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-6 flex flex-col gap-5">
          <h2 className="font-headline text-headline-sm text-dark-on-surface">{t.simView.paramsTitle}</h2>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-dark-on-surface">{t.simView.crop}</span>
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
            <span className="font-label text-label-md text-dark-on-surface">{t.simView.apmcMarket}</span>
            <select
              value={marketId}
              onChange={(e) => setMarketId(Number(e.target.value))}
              className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
            >
              {markets.map((m) => (
                <option key={m.market_id} value={m.market_id}>
                  {trMarket(m.market_name, lang)} ({trDistrict(m.district_name, lang)})
                </option>
              ))}
            </select>
          </label>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-label text-dark-on-surface-variant">{t.simView.arrivalChange}</span>
              <span className="font-mono tabular-nums font-semibold text-dark-primary">
                {arrivalDeltaPct >= 0 ? '+' : ''}
                {arrivalDeltaPct}%
              </span>
            </div>
            <input
              type="range"
              min={-50}
              max={60}
              step={5}
              value={arrivalDeltaPct}
              onChange={(e) => setArrivalDeltaPct(Number(e.target.value))}
              className="w-full accent-[#2DD4BF]"
            />
            <div className="flex justify-between text-[11px] text-dark-on-surface-variant">
              <span>{t.simView.drop50}</span>
              <span>0%</span>
              <span>{t.simView.surge60}</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-label text-dark-on-surface-variant">{t.simView.demandChange}</span>
              <span className="font-mono tabular-nums font-semibold text-dark-secondary">
                {demandDeltaPct >= 0 ? '+' : ''}
                {demandDeltaPct}%
              </span>
            </div>
            <input
              type="range"
              min={-40}
              max={50}
              step={5}
              value={demandDeltaPct}
              onChange={(e) => setDemandDeltaPct(Number(e.target.value))}
              className="w-full accent-[#7BD0FF]"
            />
            <div className="flex justify-between text-[11px] text-dark-on-surface-variant">
              <span>{t.simView.soft40}</span>
              <span>0%</span>
              <span>{t.simView.strong50}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-dark-on-surface">{t.simView.periodDays}</span>
              <select
                value={periodDays}
                onChange={(e) => setPeriodDays(Number(e.target.value))}
                className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md font-mono text-dark-on-surface focus:border-dark-primary focus:outline-none"
              >
                <option value={7}>{t.simView.daysOption(7)}</option>
                <option value={14}>{t.simView.daysOption(14)}</option>
                <option value={30}>{t.simView.daysOption(30)}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-dark-on-surface">{t.simView.lotSize}</span>
              <input
                type="number"
                min={1}
                max={500}
                value={quantityQtl}
                onChange={(e) => setQuantityQtl(Math.max(1, Number(e.target.value) || 1))}
                className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md font-mono tabular-nums text-dark-on-surface focus:border-dark-primary focus:outline-none"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() =>
              executeSimulation(selectedCropSlug, marketId, arrivalDeltaPct, demandDeltaPct, periodDays, quantityQtl)
            }
            disabled={running || !marketId}
            className="suchak-btn-sheen w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary font-label text-label-lg disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[18px]">play_arrow</span>
            {running ? t.simView.running : t.simView.run}
          </button>
        </div>

        {/* Results Column */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          {error && (
            <div className="bg-dark-error-container border border-dark-error/40 rounded-xl p-4 text-sm text-dark-on-error-container">
              {error}
            </div>
          )}

          {simResult && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <article className="suchak-card-enhanced bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-5">
                  <span className="font-label text-label-md text-dark-on-surface-variant">
                    {t.simView.baselineVsSim}
                  </span>
                  <div className="mt-2 flex items-baseline gap-2 font-mono tabular-nums">
                    <span className="text-sm text-dark-on-surface-variant line-through">
                      ₹{simResult.baselinePrice.toLocaleString('en-IN')}
                    </span>
                    <span className="text-2xl font-semibold text-dark-on-surface">
                      ₹{simResult.simulatedPrice.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-xs font-mono tabular-nums font-medium ${
                      simResult.priceChangePct >= 0 ? 'text-success' : 'text-dark-error'
                    }`}
                  >
                    {simResult.priceChangePct >= 0 ? '+' : ''}
                    {simResult.priceChangePct}% {t.simView.simShift}
                  </p>
                </article>

                <article className="suchak-card-enhanced bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-5">
                  <span className="font-label text-label-md text-dark-on-surface-variant">
                    {t.simView.expectedNetReturn(simResult.quantityQtl)}
                  </span>
                  <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-dark-primary">
                    ₹{simResult.simulatedNetReturn.toLocaleString('en-IN')}
                  </div>
                  <p
                    className={`mt-1 text-xs font-mono tabular-nums font-medium ${
                      simResult.netReturnDelta >= 0 ? 'text-success' : 'text-dark-error'
                    }`}
                  >
                    {simResult.netReturnDelta >= 0 ? '+' : ''}₹{simResult.netReturnDelta.toLocaleString('en-IN')} {t.simView.vsBaseline}
                  </p>
                </article>

                <article className="suchak-card-enhanced bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-5">
                  <span className="font-label text-label-md text-dark-on-surface-variant">{t.simView.simBalance}</span>
                  <div className="mt-2 text-base font-semibold text-dark-on-surface">
                    {trOutlook(simResult.imbalanceOutlook, lang)}
                  </div>
                  <p className="mt-1 text-xs font-mono tabular-nums text-dark-on-surface-variant">
                    {t.simView.arrivalsLabel} {simResult.baselineArrival} → {simResult.simulatedArrival} {qtlUnit}
                  </p>
                </article>
              </div>

              <div className="bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl p-6 flex flex-col gap-4">
                <div>
                  <h3 className="font-headline text-headline-sm text-dark-on-surface">
                    {t.simView.trajTitle(simResult.periodDays)}
                  </h3>
                  <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">
                    {t.simView.trajSub(
                      simResult.elasticityUsed.supplyElasticity,
                      simResult.elasticityUsed.demandElasticity
                    )}
                  </p>
                </div>
                <MultiLineTrendChart
                  data={simResult.series.map((s) => ({
                    date: s.day,
                    baseline: s.baselinePrice,
                    simulated: s.simulatedPrice,
                  }))}
                  series={[
                    { key: 'baseline', label: t.simView.baselineModal, color: '#7BD0FF' },
                    { key: 'simulated', label: t.simView.simulatedEstimate, color: '#FF8796' },
                  ]}
                />
                <p className="pt-3 border-t border-dark-outline-variant/40 text-xs text-dark-on-surface-variant leading-relaxed">
                  {trSimulationExplanation(simResult, lang)}
                </p>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
