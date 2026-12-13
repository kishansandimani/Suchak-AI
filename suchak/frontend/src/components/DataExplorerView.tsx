import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { api, type CropCatalogItem, type DataRecordsResponse, type MarketItem } from '../lib/api.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { trCategory, trCrop, trDistrict, trMarket, trSource, useI18n } from '../lib/i18n.ts';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

function parseCsvText(csvText: string) {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.findIndex((h) => h.includes(name));
  const cIdx = idx('crop');
  const mIdx = idx('market');
  const dIdx = idx('date');
  const minIdx = idx('min');
  const maxIdx = idx('max');
  const modIdx = idx('modal');
  const arrIdx = idx('arrival');

  if (cIdx < 0 || mIdx < 0 || dIdx < 0 || modIdx < 0) {
    throw new Error('Required CSV columns: crop, market, date, modalPrice');
  }

  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim());
    const modal = Number(cols[modIdx]);
    return {
      crop: cols[cIdx] || '',
      market: cols[mIdx] || '',
      date: cols[dIdx] || '',
      minPrice: minIdx >= 0 ? Number(cols[minIdx]) : modal,
      maxPrice: maxIdx >= 0 ? Number(cols[maxIdx]) : modal,
      modalPrice: modal,
      arrivalsQtl: arrIdx >= 0 ? Number(cols[arrIdx]) : 0,
    };
  });
}

export function DataExplorerView({ onImported }: { onImported: () => void }) {
  const [crops, setCrops] = useState<CropCatalogItem[]>([]);
  const [markets, setMarkets] = useState<MarketItem[]>([]);
  const [selectedCrop, setSelectedCrop] = useState<string>('all');
  const [selectedMarketId, setSelectedMarketId] = useState<number | undefined>(undefined);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 25;

  const [data, setData] = useState<DataRecordsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const { lang, t } = useI18n();
  const qtlUnit = lang === 'kn' ? 'ಕ್ವಿಂ' : lang === 'hi' ? 'क्विं' : 'qt';

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setOffset(0);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    api
      .fetchCropsCatalog()
      .then((res) => {
        if (!active) return;
        setCrops(res.crops);
        setMarkets(res.markets);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .fetchDataRecords({
        crop: selectedCrop,
        marketId: selectedMarketId,
        search: debouncedSearch || undefined,
        limit,
        offset,
      })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load APMC records.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCrop, selectedMarketId, debouncedSearch, offset, reloadNonce]);

  const processCsvFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setImportStatus(null);
    try {
      const text = await file.text();
      const records = parseCsvText(text);
      const res = await api.importCsvRecords(records);
      setImportStatus({
        type: 'ok',
        msg: `Imported ${file.name}: processed ${res.processed} rows, saved ${res.inserted} records (skipped ${res.skipped}).`,
      });
      setOffset(0);
      setReloadNonce((n) => n + 1);
      onImported();
    } catch (err) {
      setImportStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to parse or import CSV file.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    void processCsvFile(file);
  };

  const summary = data?.summary;
  const filteredCount = data?.filteredCount ?? 0;
  const pageStart = filteredCount === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(filteredCount, offset + (data?.records.length ?? 0));

  const voiceSummary = useMemo(() => {
    if (!summary) return '';
    const firstRow = data?.records[0];
    if (lang === 'kn') {
      const rowNote = firstRow
        ? ` ಇತ್ತೀಚಿನ ದಾಖಲೆ ${trMarket(firstRow.market_name, 'kn')} ನಲ್ಲಿ ${trCrop(firstRow.crop_slug || firstRow.crop_name, 'kn')} ₹${Math.round(firstRow.modal_price).toLocaleString('en-IN')}.`
        : '';
      return `ಡೇಟಾ ಎಕ್ಸ್‌ಪ್ಲೋರರ್ ನಲ್ಲಿ ${summary.totalRecords.toLocaleString('en-IN')} ಎಪಿಎಂಸಿ ದಾಖಲೆಗಳಿವೆ. ಪ್ರಸ್ತುತ ${filteredCount.toLocaleString('en-IN')} ದಾಖಲೆಗಳು ಹೊಂದಾಣಿಕೆಯಾಗಿವೆ.${rowNote}`;
    }
    if (lang === 'hi') {
      const rowNote = firstRow
        ? ` नवीनतम रिकॉर्ड ${trMarket(firstRow.market_name, 'hi')} में ${trCrop(firstRow.crop_slug || firstRow.crop_name, 'hi')} ₹${Math.round(firstRow.modal_price).toLocaleString('en-IN')} है।`
        : '';
      return `कर्नाटक डेटा एक्सप्लोरर में ${summary.totalRecords.toLocaleString('en-IN')} एपीएमसी रिकॉर्ड उपलब्ध हैं। वर्तमान में ${filteredCount.toLocaleString('en-IN')} रिकॉर्ड मेल खाते हैं।${rowNote}`;
    }
    const rowNote = firstRow
      ? ` Latest visible record is ${firstRow.crop_name} at ${firstRow.market_name} on ${firstRow.price_date} with modal price Rupees ${Math.round(firstRow.modal_price).toLocaleString('en-IN')} per quintal.`
      : '';
    return `Karnataka Market Data Explorer holds ${summary.totalRecords.toLocaleString('en-IN')} standardized APMC records across ${summary.activeDistricts} of ${summary.totalDistricts} Karnataka districts, spanning ${summary.minDate ?? 'start'} to ${summary.maxDate ?? 'latest'}. Currently matching ${filteredCount.toLocaleString('en-IN')} records.${rowNote}`;
  }, [summary, filteredCount, data, lang]);

  useRegisterPageVoiceSummary(voiceSummary);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-lg text-dark-on-surface">
            {t.dataView.title}
          </h1>
          <p className="font-body text-body-md text-dark-on-surface-variant mt-0.5">
            {t.dataView.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <VoiceSummaryButton
            voiceId="data-explorer-voice"
            compact
            label={t.dataView.speakDataset}
            summaryText={voiceSummary}
          />
          <a
            href={api.getDataExportUrl(selectedCrop, selectedMarketId)}
            download
            className="suchak-btn-sheen inline-flex items-center gap-2 px-4 py-2.5 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container-low text-dark-primary hover:bg-dark-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">download</span>
            <span className="font-label text-label-lg">{t.dataView.downloadCsv}</span>
          </a>
        </div>
      </div>

      {/* Dataset Summary + Drag & Drop CSV Upload */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between">
            <span className="font-body text-body-sm text-dark-on-surface-variant">{t.dataView.availableRecords}</span>
            <p className="font-mono text-mono-lg text-dark-on-surface tabular-nums mt-2">
              {summary ? summary.totalRecords.toLocaleString('en-IN') : '—'}
            </p>
            <span className="font-label text-label-sm text-dark-primary mt-2">
              {t.dataView.verifiedRows}
            </span>
          </article>
          <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between">
            <span className="font-body text-body-sm text-dark-on-surface-variant">{t.dataView.districtCoverage}</span>
            <p className="font-mono text-mono-lg text-dark-on-surface tabular-nums mt-2">
              {summary ? `${summary.activeDistricts} / ${summary.totalDistricts}` : '—'}
            </p>
            <span className="font-label text-label-sm text-dark-secondary mt-2">
              {t.dataView.activeApmcs}
            </span>
          </article>
          <article className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-col justify-between">
            <span className="font-body text-body-sm text-dark-on-surface-variant">{t.dataView.coveragePeriod}</span>
            <p className="font-mono text-mono-md text-dark-on-surface tabular-nums mt-2">
              {summary?.minDate && summary?.maxDate ? `${summary.minDate} – ${summary.maxDate}` : '—'}
            </p>
            <span className="font-label text-label-sm text-dark-on-surface-variant mt-2">
              {t.dataView.chronologicalSeries}
            </span>
          </article>
        </div>

        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`xl:col-span-5 rounded-xl border-2 border-dashed p-5 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors ${
            dragActive
              ? 'border-dark-primary bg-dark-primary-container/15'
              : 'border-dark-primary/50 bg-dark-surface-container-low hover:bg-dark-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-dark-primary text-[28px]">
            {importing ? 'hourglass_top' : 'upload_file'}
          </span>
          <span className="font-label text-label-lg text-dark-on-surface">
            {importing ? t.dataView.validatingCsv : t.dataView.dropCsv}
          </span>
          <span className="font-body text-body-sm text-dark-on-surface-variant">
            {t.dataView.requiredCols}
          </span>
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            disabled={importing}
            onChange={(e) => {
              void processCsvFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      </section>

      {importStatus && (
        <div
          className={`p-3.5 rounded-xl border text-body-sm flex items-center justify-between gap-3 ${
            importStatus.type === 'ok'
              ? 'bg-success-container border-dark-primary/40 text-on-success-container'
              : 'bg-dark-error-container border-dark-error/40 text-dark-on-error-container'
          }`}
        >
          <span>{importStatus.msg}</span>
          <button
            type="button"
            onClick={() => setImportStatus(null)}
            className="text-xs underline opacity-80 hover:opacity-100"
          >
            {t.dataView.dismiss}
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <section className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-4 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[210px]">
          <label className="block font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant mb-1.5">
            {t.dataView.searchLabel}
          </label>
          <div className="relative flex items-center">
            <span className="material-symbols-outlined text-[18px] text-dark-on-surface-variant absolute left-3 pointer-events-none">
              search
            </span>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t.dataView.searchPlaceholder}
              className="w-full rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container pl-9 pr-3 py-2 text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:outline-none focus:border-dark-primary"
            />
          </div>
        </div>

        <div className="min-w-[180px]">
          <label className="block font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant mb-1.5">
            {t.dataView.commodity}
          </label>
          <select
            value={selectedCrop}
            onChange={(e) => {
              setSelectedCrop(e.target.value);
              setOffset(0);
            }}
            className="w-full rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:outline-none focus:border-dark-primary"
          >
            <option value="all">{t.dataView.allCommodities}</option>
            {crops.map((c) => (
              <option key={c.slug} value={c.slug}>
                {trCrop(c.slug, lang)} ({c.record_count})
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[200px]">
          <label className="block font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant mb-1.5">
            {t.dataView.apmcMarket}
          </label>
          <select
            value={selectedMarketId ?? ''}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedMarketId(v ? Number(v) : undefined);
              setOffset(0);
            }}
            className="w-full rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:outline-none focus:border-dark-primary"
          >
            <option value="">{t.dataView.allApmcs}</option>
            {markets.map((m) => (
              <option key={m.id} value={m.id}>
                {trMarket(m.name, lang)} ({trDistrict(m.district_name, lang)})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedCrop('all');
            setSelectedMarketId(undefined);
            setSearchInput('');
            setOffset(0);
          }}
          className="px-3.5 py-2 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container text-body-sm text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container-high transition-colors"
        >
          {t.dataView.resetFilters}
        </button>
      </section>

      {/* Records Table */}
      <section className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 overflow-hidden">
        {error ? (
          <div className="p-6 text-body-md text-dark-error">{error}</div>
        ) : loading ? (
          <div className="p-8 text-center text-body-md text-dark-on-surface-variant">
            {t.dataView.loadingRecords}
          </div>
        ) : !data || data.records.length === 0 ? (
          <div className="p-10 text-center flex flex-col items-center gap-2">
            <span className="material-symbols-outlined text-[32px] text-dark-on-surface-variant">
              database_off
            </span>
            <p className="font-headline text-headline-sm text-dark-on-surface">
              {t.dataView.noMatchTitle}
            </p>
            <p className="font-body text-body-sm text-dark-on-surface-variant max-w-md">
              {t.dataView.noMatchBody}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-dark-surface-container border-b border-dark-outline-variant/60 text-dark-on-surface">
                  <tr>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colDate}</th>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colDistrict}</th>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colMarket}</th>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colCommodity}</th>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colCategory}</th>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colMinMax}</th>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colModal}</th>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colArrivals}</th>
                    <th className="px-4 py-3 font-label text-label-md">{t.dataView.colSource}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dark-outline-variant/40 text-dark-on-surface">
                  {data.records.map((row) => (
                    <tr key={row.id} className="hover:bg-dark-surface-container-high/50 transition-colors">
                      <td className="px-4 py-3 font-mono text-mono-sm whitespace-nowrap">{row.price_date}</td>
                      <td className="px-4 py-3 text-body-md whitespace-nowrap">{trDistrict(row.district_name, lang)}</td>
                      <td className="px-4 py-3 text-body-md font-semibold whitespace-nowrap">
                        {trMarket(row.market_name, lang)}
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-dark-on-surface-variant">
                          {row.apmc_code}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-body-md whitespace-nowrap">{trCrop(row.crop_slug || row.crop_name, lang)}</td>
                      <td className="px-4 py-3 text-body-sm text-dark-on-surface-variant whitespace-nowrap">
                        {trCategory(row.category, lang)}
                      </td>
                      <td className="px-4 py-3 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        ₹{Math.round(row.min_price).toLocaleString('en-IN')} – ₹
                        {Math.round(row.max_price).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 font-mono text-mono-md font-semibold text-dark-primary tabular-nums whitespace-nowrap">
                        ₹{Math.round(row.modal_price).toLocaleString('en-IN')}/{qtlUnit}
                      </td>
                      <td className="px-4 py-3 font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {Math.round(row.arrivals_qtl).toLocaleString('en-IN')} {qtlUnit}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-label ${
                            row.source_type === 'uploaded_csv'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-dark-surface-container text-dark-secondary border border-dark-secondary/30'
                          }`}
                        >
                          {trSource(row.source_label, lang)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 bg-dark-surface-container border-t border-dark-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                {t.dataView.showing(pageStart, pageEnd, filteredCount.toLocaleString('en-IN'))}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset((o) => Math.max(0, o - limit))}
                  className="px-3 py-1.5 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container-low text-label-md text-dark-on-surface hover:bg-dark-surface-container-high disabled:opacity-40 disabled:pointer-events-none"
                >
                  {t.dataView.previous}
                </button>
                <button
                  type="button"
                  disabled={offset + limit >= filteredCount}
                  onClick={() => setOffset((o) => o + limit)}
                  className="px-3 py-1.5 rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container-low text-label-md text-dark-on-surface hover:bg-dark-surface-container-high disabled:opacity-40 disabled:pointer-events-none"
                >
                  {t.dataView.next}
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
