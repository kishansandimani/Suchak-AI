import { useEffect, useMemo, useState } from 'react';
import { api, type CropCatalogItem, type CropDetailResponse, type DistrictItem } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import {
  trCategory,
  trCrop,
  trCropDesc,
  trDistrict,
  trMarket,
  trRegion,
  trSource,
  useI18n,
} from '../lib/i18n.ts';
import { CropVisual } from './CropVisual.tsx';
import { MultiLineTrendChart } from './Charts.tsx';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

// Geographic SVG projection coordinates within Karnataka outline (viewBox 0 0 460 380)
const DISTRICT_SVG_POS: Record<string, { x: number; y: number }> = {
  Raichur: { x: 256, y: 74 },
  Koppal: { x: 214, y: 112 },
  Ballari: { x: 244, y: 132 },
  Dharwad: { x: 146, y: 112 },
  Gadag: { x: 180, y: 118 },
  Haveri: { x: 158, y: 150 },
  Davanagere: { x: 184, y: 174 },
  Chitradurga: { x: 218, y: 186 },
  Hassan: { x: 176, y: 248 },
  Tumakuru: { x: 234, y: 232 },
  Chickballapur: { x: 274, y: 222 },
  Kolar: { x: 306, y: 244 },
  'Bengaluru Urban': { x: 278, y: 256 },
  Mandya: { x: 238, y: 280 },
  Mysuru: { x: 216, y: 302 },
};

export function CropSelectionView({
  selectedCropSlug,
  externalSearch = '',
  onSelectCrop,
  onOpenCsvModal,
  onJumpToForecast,
  onJumpToRecommend,
}: {
  selectedCropSlug: string;
  externalSearch?: string;
  onSelectCrop: (slug: string) => void;
  onOpenCsvModal: () => void;
  onJumpToForecast: (slug: string, marketId?: number) => void;
  onJumpToRecommend: (slug: string) => void;
}) {
  const [crops, setCrops] = useState<CropCatalogItem[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [searchQuery, setSearchQuery] = useState(externalSearch);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [selectedDistrictId, setSelectedDistrictId] = useState<number | undefined>(undefined);
  const [selectedMarketId, setSelectedMarketId] = useState<number | undefined>(undefined);
  const [detail, setDetail] = useState<CropDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { lang, t } = useI18n();
  const qtlUnit = lang === 'kn' ? 'ಕ್ವಿಂ' : lang === 'hi' ? 'क्विं' : 'qt';

  useEffect(() => {
    if (externalSearch) setSearchQuery(externalSearch);
  }, [externalSearch]);

  useEffect(() => {
    api
      .fetchCropsCatalog()
      .then((res) => {
        setCrops(res.crops);
        setDistricts(res.districts);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load crops catalog'));
  }, []);

  useEffect(() => {
    if (!selectedCropSlug) return;
    setLoadingDetail(true);
    setError(null);
    api
      .fetchCropDetail(selectedCropSlug, selectedDistrictId, selectedMarketId)
      .then((res) => {
        setDetail(res);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load crop records'))
      .finally(() => setLoadingDetail(false));
  }, [selectedCropSlug, selectedDistrictId, selectedMarketId]);

  const categories = useMemo(() => {
    const set = new Set(crops.map((c) => c.category));
    return ['All', ...Array.from(set)];
  }, [crops]);

  const filteredCrops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return crops.filter((c) => {
      const matchesCat = categoryFilter === 'All' || c.category === categoryFilter;
      const matchesText =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.kannada_name.includes(q) ||
        c.category.toLowerCase().includes(q) ||
        trCrop(c.slug, lang).toLowerCase().includes(q) ||
        trCategory(c.category, lang).toLowerCase().includes(q);
      return matchesCat && matchesText;
    });
  }, [crops, searchQuery, categoryFilter, lang]);

  const activeMarketSummary = useMemo(() => {
    if (!detail || !detail.hasRecords) return null;
    return (
      detail.marketComparison.find((m) => m.market_id === detail.selectedMarketId) ??
      detail.marketComparison[0]
    );
  }, [detail]);

  const voiceSummary = useMemo(() => {
    if (!detail) return '';
    const cropLabel = trCrop(detail.crop.slug, lang);
    if (!detail.hasRecords || !activeMarketSummary) {
      if (lang === 'kn') {
        return `${cropLabel} ಗೆ ಪ್ರಸ್ತುತ SUCHAK ನಲ್ಲಿ ಯಾವುದೇ ಎಪಿಎಂಸಿ ವ್ಯಾಪಾರ ದಾಖಲೆಗಳಿಲ್ಲ. ವಿಶ್ಲೇಷಿಸಲು ಪರಿಶೀಲಿಸಿದ CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.`;
      }
      if (lang === 'hi') {
        return `${cropLabel} के लिए SUCHAK में अभी कोई एपीएमसी रिकॉर्ड नहीं है। विश्लेषण के लिए सत्यापित CSV अपलोड करें।`;
      }
      return `${detail.crop.name} currently has zero recorded APMC trades in SUCHAK. Upload a verified CSV batch to analyze ${detail.crop.name} markets.`;
    }
    if (lang === 'kn') {
      return `${cropLabel} ಬೆಳೆ ಆಯ್ಕೆ. ${trDistrict(activeMarketSummary.district_name, 'kn')} ಜಿಲ್ಲೆಯ ${trMarket(activeMarketSummary.market_name, 'kn')} ನಲ್ಲಿ ${activeMarketSummary.price_date} ರಂದು ಮಾದರಿ ಬೆಲೆ ಪ್ರತಿ ಕ್ವಿಂಟಲ್‌ಗೆ ₹${activeMarketSummary.modal_price.toLocaleString('en-IN')} ಆಗಿದೆ. ಆವಕ ${activeMarketSummary.arrivals_qtl.toLocaleString('en-IN')} ಕ್ವಿಂಟಲ್.`;
    }
    if (lang === 'hi') {
      return `${cropLabel} फसल चयन। ${trDistrict(activeMarketSummary.district_name, 'hi')} जिले की ${trMarket(activeMarketSummary.market_name, 'hi')} में ${activeMarketSummary.price_date} को मॉडल भाव ₹${activeMarketSummary.modal_price.toLocaleString('en-IN')} प्रति क्विंटल है, आवक ${activeMarketSummary.arrivals_qtl.toLocaleString('en-IN')} क्विंटल रही।`;
    }
    return `Crop selection for ${detail.crop.name}. Currently showing ${activeMarketSummary.market_name} in ${activeMarketSummary.district_name} district on ${activeMarketSummary.price_date}. Modal price is Rupees ${activeMarketSummary.modal_price.toLocaleString('en-IN')} per quintal, ranging from Rupees ${activeMarketSummary.min_price.toLocaleString('en-IN')} to ${activeMarketSummary.max_price.toLocaleString('en-IN')}, with arrivals of ${activeMarketSummary.arrivals_qtl.toLocaleString('en-IN')} quintals across ${detail.marketComparison.length} active markets.`;
  }, [detail, activeMarketSummary, lang]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Searchable Crop / District / APMC Controls */}
      <section className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-headline-lg text-dark-on-surface">
              {t.cropsView.title}
            </h1>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              {t.cropsView.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Crop categories">
            <VoiceSummaryButton
              voiceId="crop-selection-voice"
              compact
              label={t.cropsView.speakCropInfo}
              summaryText={voiceSummary}
            />
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-full text-label-md font-label transition-colors ${
                  categoryFilter === cat
                    ? 'bg-dark-primary-container text-dark-on-primary font-semibold'
                    : 'bg-dark-surface-container text-dark-on-surface-variant border border-dark-outline-variant/60 hover:text-dark-on-surface'
                }`}
              >
                {cat === 'All' ? t.cropsView.allCrops : trCategory(cat, lang)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-dark-on-surface">{t.cropsView.searchCrop}</span>
            <div className="relative">
              <span className="material-symbols-outlined text-[18px] text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.cropsView.searchPlaceholder}
                className="w-full rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container pl-9 pr-3 py-2 text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:outline-none"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-dark-on-surface">{t.cropsView.karnatakaDistrict}</span>
            <select
              value={selectedDistrictId ?? ''}
              onChange={(e) => {
                const val = e.target.value ? Number(e.target.value) : undefined;
                setSelectedDistrictId(val);
                setSelectedMarketId(undefined);
              }}
              className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
            >
              <option value="">{t.cropsView.allDistricts(districts.length)}</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {trDistrict(d.name, lang)} ({trRegion(d.region, lang)})
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-dark-on-surface">{t.cropsView.apmcMarket}</span>
            <select
              value={selectedMarketId ?? ''}
              onChange={(e) => setSelectedMarketId(e.target.value ? Number(e.target.value) : undefined)}
              className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
            >
              <option value="">{t.cropsView.autoSelectTop}</option>
              {detail?.marketComparison.map((m) => (
                <option key={m.market_id} value={m.market_id}>
                  {trMarket(m.market_name, lang)} ({trDistrict(m.district_name, lang)})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('All');
              setSelectedDistrictId(undefined);
              setSelectedMarketId(undefined);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:bg-dark-surface-container-high"
          >
            <span className="material-symbols-outlined text-[18px]">restart_alt</span>
            <span className="font-label text-label-lg">{t.cropsView.resetSelection}</span>
          </button>
        </div>
      </section>

      {/* Crop Cards Grid */}
      {filteredCrops.length === 0 ? (
        <div className="rounded-xl bg-dark-surface-container-low border border-dark-outline-variant/60 p-8 text-center flex flex-col items-center gap-3">
          <span className="material-symbols-outlined text-[36px] text-dark-on-surface-variant">search_off</span>
          <p className="font-title text-title-md text-dark-on-surface">{t.cropsView.noMatchTitle}</p>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            {t.cropsView.noMatchSub}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('All');
            }}
            className="px-4 py-2 rounded-DEFAULT bg-dark-primary-container text-dark-on-primary font-label text-label-md"
          >
            {t.cropsView.resetFilters}
          </button>
        </div>
      ) : (
        <section aria-label="Crop cards" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {filteredCrops.map((crop) => {
            const active = crop.slug === selectedCropSlug;
            const hasData = crop.record_count > 0;
            const displayCrop = trCrop(crop.slug, lang);
            return (
              <button
                key={crop.slug}
                type="button"
                onClick={() => {
                  onSelectCrop(crop.slug);
                  setSelectedMarketId(undefined);
                }}
                className={`suchak-card-enhanced text-left h-full bg-dark-surface-container-low rounded-xl p-4 flex items-center gap-3.5 transition-all ${
                  active ? 'border-2 border-dark-primary' : 'border border-dark-outline-variant/60'
                }`}
              >
                <CropVisual slug={crop.slug} name={displayCrop} imageUrl={crop.image_url} sizeClass="w-14 h-14" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-title text-title-md text-dark-on-surface truncate">{displayCrop}</p>
                  </div>
                  <p className="font-body text-body-sm text-dark-on-surface-variant truncate">
                    {lang === 'en' ? crop.kannada_name : crop.name} · {trCategory(crop.category, lang)}
                  </p>
                  <div className="mt-1.5 font-mono text-mono-sm tabular-nums">
                    {hasData ? (
                      <span className="text-dark-primary">
                        ₹{(crop.latest_avg_modal ?? 0).toLocaleString('en-IN')}/{qtlUnit} · {crop.active_markets} {t.dash.apmcsBadge}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container text-[10px]">
                        {t.cropsView.zeroRecords}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      )}

      {error && (
        <div className="bg-dark-error-container border border-dark-error/40 rounded-xl p-4 text-sm text-dark-on-error-container">
          {error}
        </div>
      )}

      {loadingDetail ? (
        <div className="h-72 bg-dark-surface-container-low border border-dark-outline-variant/60 rounded-xl animate-pulse" />
      ) : detail ? (
        !detail.hasRecords ? (
          <div className="bg-dark-surface-container-low border border-amber-400/35 rounded-xl p-8 text-center flex flex-col items-center gap-3">
            <span className="material-symbols-outlined text-[36px] text-amber-300">database</span>
            <h2 className="font-headline text-headline-sm text-dark-on-surface">
              {t.cropsView.noVerifiedTitle(trCrop(detail.crop.slug, lang))}
            </h2>
            <p className="font-body text-body-md text-dark-on-surface-variant max-w-lg">
              {t.cropsView.noVerifiedBody(trCrop(detail.crop.slug, lang))}
            </p>
            <button
              type="button"
              onClick={onOpenCsvModal}
              className="suchak-btn-sheen inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary font-label text-label-lg"
            >
              <span className="material-symbols-outlined text-[18px]">upload_file</span>
              {t.cropsView.importCsv}
            </button>
          </div>
        ) : (
          <>
            {/* Interactive Karnataka APMC SVG Map + Selected Crop Summary */}
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              <article className="xl:col-span-6 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-dark-on-surface-variant">
                    {t.cropsView.mapInstruction}
                  </span>
                  <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-dark-surface-container text-dark-primary">
                    {t.cropsView.activeYards(detail.marketComparison.length)}
                  </span>
                </div>
                <div className="rounded-lg bg-dark-surface-container border border-dark-outline-variant/60 p-4 flex items-center justify-center min-h-[340px]">
                  <svg viewBox="0 0 460 380" className="w-full max-w-[400px] h-auto" role="img" aria-label="Interactive Karnataka APMC explorer map">
                    <path
                      d="M190,22 L255,30 L292,72 L272,128 L296,184 L340,236 L316,292 L264,326 L204,316 L156,278 L126,216 L102,152 L122,90 L154,48 Z"
                      fill="#131C26"
                      stroke="#2DD4BF"
                      strokeWidth="2.5"
                    />
                    <path
                      d="M154,96 L284,110 M122,170 L296,184 M156,248 L322,254"
                      stroke="#233242"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    {detail.marketComparison.map((m) => {
                      const pos = DISTRICT_SVG_POS[m.district_name] ?? { x: 220, y: 200 };
                      const isSelected = m.market_id === activeMarketSummary?.market_id;
                      return (
                        <g
                          key={m.market_id}
                          className="cursor-pointer"
                          onClick={() => setSelectedMarketId(m.market_id)}
                        >
                          {isSelected && (
                            <circle
                              cx={pos.x}
                              cy={pos.y}
                              r="14"
                              fill="none"
                              stroke="#57F1DB"
                              strokeWidth="2"
                              className="suchak-pin-ring"
                            />
                          )}
                          <circle
                            cx={pos.x}
                            cy={pos.y}
                            r={isSelected ? 10 : 8}
                            fill={isSelected ? '#57F1DB' : '#7BD0FF'}
                            stroke="#060F18"
                            strokeWidth="2.5"
                          />
                          <text
                            x={pos.x + 13}
                            y={pos.y + 4}
                            fontSize="11.5"
                            fontWeight="600"
                            fill={isSelected ? '#57F1DB' : '#DAE3F1'}
                          >
                            {trMarket(m.market_name, lang, true)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </article>

              {/* Selected Crop & Market Summary */}
              {activeMarketSummary && (
                <aside className="xl:col-span-6 bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col justify-between gap-5">
                  <div className="flex flex-col gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3.5">
                        <CropVisual
                          slug={detail.crop.slug}
                          name={trCrop(detail.crop.slug, lang)}
                          imageUrl={detail.crop.image_url}
                          sizeClass="w-16 h-16"
                        />
                        <div>
                          <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container">
                            {t.cropsView.summaryBadge}
                          </span>
                          <h2 className="font-headline text-headline-md text-dark-on-surface mt-2">
                            {trMarket(activeMarketSummary.market_name, lang)}
                          </h2>
                          <p className="font-body text-body-sm text-dark-on-surface-variant">
                            {trDistrict(activeMarketSummary.district_name, lang)} {t.cropsView.districtSuffix} · APMC {activeMarketSummary.apmc_code}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-mono-sm text-dark-on-surface-variant shrink-0">
                        {activeMarketSummary.price_date}
                      </span>
                    </div>

                    <p className="font-body text-body-sm text-dark-on-surface-variant leading-relaxed">
                      {trCropDesc(detail.crop.slug, detail.crop.description, lang)}
                    </p>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-md bg-dark-surface-container">
                        <span className="font-body text-body-sm text-dark-on-surface-variant">{t.cropsView.selectedCropLabel}</span>
                        <p className="font-label text-label-lg text-dark-on-surface mt-0.5">
                          {trCrop(detail.crop.slug, lang)} ({lang === 'en' ? detail.crop.kannada_name : detail.crop.name})
                        </p>
                      </div>
                      <div className="p-3.5 rounded-md bg-dark-surface-container">
                        <span className="font-body text-body-sm text-dark-on-surface-variant">{t.cropsView.latestModalPrice}</span>
                        <p className="font-mono text-mono-lg text-dark-primary mt-0.5 tabular-nums">
                          ₹{activeMarketSummary.modal_price.toLocaleString('en-IN')}/{qtlUnit}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-md bg-dark-surface-container">
                        <span className="font-body text-body-sm text-dark-on-surface-variant">{t.cropsView.minMaxRange}</span>
                        <p className="font-mono text-mono-md text-dark-on-surface mt-0.5 tabular-nums">
                          ₹{activeMarketSummary.min_price.toLocaleString('en-IN')} – ₹
                          {activeMarketSummary.max_price.toLocaleString('en-IN')}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-md bg-dark-surface-container">
                        <span className="font-body text-body-sm text-dark-on-surface-variant">{t.cropsView.latestArrivals}</span>
                        <p className="font-mono text-mono-md text-dark-on-surface mt-0.5 tabular-nums">
                          {activeMarketSummary.arrivals_qtl.toLocaleString('en-IN')} {qtlUnit}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2 border-t border-dark-outline-variant/60">
                    <button
                      type="button"
                      onClick={() => onJumpToForecast(detail.crop.slug, activeMarketSummary.market_id)}
                      className="suchak-btn-sheen flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary shadow-sm"
                    >
                      <span className="font-label text-label-lg">{t.cropsView.viewPriceForecast}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToRecommend(detail.crop.slug)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container text-dark-primary hover:bg-dark-surface-container-high"
                    >
                      <span className="font-label text-label-lg">{t.cropsView.compareNetReturn}</span>
                    </button>
                  </div>
                </aside>
              )}
            </section>

            {/* Historical Price Chart */}
            <section className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
              <div>
                <h2 className="font-headline text-headline-sm text-dark-on-surface">
                  {t.cropsView.histTitle(trMarket(activeMarketSummary?.market_name ?? '', lang))}
                </h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  {t.cropsView.dailyObs(detail.history.length, trSource(activeMarketSummary?.source_label ?? '', lang))}
                </p>
              </div>
              <MultiLineTrendChart
                data={detail.history.map((h) => ({
                  date: h.price_date,
                  max_price: h.max_price,
                  modal_price: h.modal_price,
                  min_price: h.min_price,
                }))}
                series={[
                  { key: 'max_price', label: t.cropsView.maxPrice, color: '#7BD0FF' },
                  { key: 'modal_price', label: t.cropsView.modalPrice, color: '#57F1DB' },
                  { key: 'min_price', label: t.cropsView.minPrice, color: '#94A3B8' },
                ]}
              />
            </section>

            {/* Multi-Market Comparison Table */}
            <section className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-headline-sm text-dark-on-surface">
                    {t.cropsView.compareMultiTitle}
                  </h2>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    {t.cropsView.compareMultiSub(trCrop(detail.crop.slug, lang))}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-dark-secondary-container/25 text-dark-secondary font-label text-label-sm">
                  {t.cropsView.marketsCompared(detail.marketComparison.length)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-dark-surface-container border-b border-dark-outline-variant/60">
                    <tr>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.cropsView.colMarket}</th>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.cropsView.colDistrict}</th>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.cropsView.colModal}</th>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.cropsView.colMinMax}</th>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.cropsView.colArrivals}</th>
                      <th className="px-4 py-3 text-dark-on-surface-variant font-label text-label-md">{t.cropsView.colDate}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-outline-variant/40">
                    {detail.marketComparison.map((m) => {
                      const isSelected = m.market_id === activeMarketSummary?.market_id;
                      return (
                        <tr
                          key={m.market_id}
                          onClick={() => setSelectedMarketId(m.market_id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-dark-primary-container/10' : 'hover:bg-dark-surface-container/60'
                          }`}
                        >
                          <td className={`px-4 py-3 font-label text-label-md ${isSelected ? 'text-dark-primary font-semibold' : 'text-dark-on-surface'}`}>
                            {trMarket(m.market_name, lang)}
                          </td>
                          <td className="px-4 py-3 font-body text-body-sm text-dark-on-surface-variant">
                            {trDistrict(m.district_name, lang)}
                          </td>
                          <td className="px-4 py-3 font-mono text-mono-md tabular-nums text-dark-on-surface">
                            ₹{m.modal_price.toLocaleString('en-IN')}/{qtlUnit}
                          </td>
                          <td className="px-4 py-3 font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                            ₹{m.min_price.toLocaleString('en-IN')} – ₹{m.max_price.toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 font-mono text-mono-sm tabular-nums text-dark-on-surface">
                            {m.arrivals_qtl.toLocaleString('en-IN')} {qtlUnit}
                          </td>
                          <td className="px-4 py-3 font-mono text-mono-sm text-dark-on-surface-variant">
                            {m.price_date}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )
      ) : null}
    </div>
  );
}
