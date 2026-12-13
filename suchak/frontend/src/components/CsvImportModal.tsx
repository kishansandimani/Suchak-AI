import { useState } from 'react';
import { Upload, X } from 'lucide-react';
import { api } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.ts';

const SAMPLE_CSV = `crop,market,date,minPrice,maxPrice,modalPrice,arrivalsQtl
arecanut,KA-DVG-01,2026-12-10,41500,45800,43900,320
arecanut,KA-DVG-01,2026-12-11,42000,46100,44200,295
arecanut,KA-DVG-01,2026-12-12,42200,46400,44500,310`;

export function CsvImportModal({
  isOpen,
  onClose,
  onImported,
}: {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const { t } = useI18n();
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  if (!isOpen) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
  };

  const handleImport = async () => {
    setSubmitting(true);
    setStatus(null);
    try {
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
        throw new Error('Required columns: crop, market, date, modalPrice');
      }

      const records = lines.slice(1).map((line) => {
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

      const res = await api.importCsvRecords(records);
      setStatus({
        type: 'ok',
        msg: `Processed ${res.processed} rows: inserted/updated ${res.inserted} records (skipped ${res.skipped}).`,
      });
      onImported();
    } catch (err) {
      setStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to parse CSV',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="suchak-card-enhanced bg-dark-surface-container-low border border-dark-primary/35 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-headline text-lg font-semibold text-dark-on-surface">{t.csvModal.title}</h2>
            <p className="text-xs text-dark-on-surface-variant mt-0.5">
              {t.csvModal.subtitle}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label={t.csvModal.close}
            className="p-1.5 text-dark-on-surface-variant hover:text-dark-on-surface rounded-lg hover:bg-dark-surface-container"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-dark-outline-variant bg-dark-surface-container rounded-lg cursor-pointer hover:border-dark-primary/60 text-dark-on-surface">
            <Upload className="w-3.5 h-3.5 text-dark-primary" />
            {t.csvModal.chooseFile}
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
          </label>
          <span className="text-xs text-dark-on-surface-variant font-mono">
            {t.csvModal.codesHint}
          </span>
        </div>

        <textarea
          rows={7}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          className="w-full p-3 text-xs font-mono border border-dark-outline-variant bg-dark-surface-container-lowest text-dark-on-surface rounded-lg focus:outline-none focus:ring-2 focus:ring-dark-primary/25 focus:border-dark-primary"
        />

        {status && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              status.type === 'ok'
                ? 'bg-success-container border-dark-primary/40 text-on-success-container'
                : 'bg-dark-error-container border-dark-error/40 text-dark-on-error-container'
            }`}
          >
            {status.msg}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-dark-on-surface border border-dark-outline-variant bg-dark-surface-container rounded-lg hover:bg-dark-surface-container-high"
          >
            {t.csvModal.close}
          </button>
          <button
            onClick={handleImport}
            disabled={submitting}
            className="suchak-btn-sheen px-4 py-2 text-xs font-semibold bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary rounded-lg disabled:opacity-50"
          >
            {submitting ? t.csvModal.importing : t.csvModal.importBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
