import { useState } from 'react';
import { useI18n } from '../lib/i18n.ts';

interface MultiSeriesPoint {
  date: string;
  [key: string]: string | number | null;
}

export function MultiLineTrendChart({
  data,
  series,
  unit = '₹/qtl',
}: {
  data: MultiSeriesPoint[];
  series: Array<{ key: string; label: string; color: string }>;
  unit?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { t } = useI18n();

  if (!data || data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-dark-on-surface-variant">
        {t.charts.noTrendData}
      </div>
    );
  }

  const width = 760;
  const height = 250;
  const padL = 62;
  const padR = 20;
  const padT = 18;
  const padB = 34;

  const allVals: number[] = [];
  for (const d of data) {
    for (const s of series) {
      const v = d[s.key];
      if (typeof v === 'number' && !Number.isNaN(v)) allVals.push(v);
    }
  }
  const minVal = allVals.length ? Math.floor(Math.min(...allVals) * 0.92) : 0;
  const maxVal = allVals.length ? Math.ceil(Math.max(...allVals) * 1.06) : 100;
  const range = Math.max(1, maxVal - minVal);

  const xFor = (idx: number) =>
    padL + (idx / Math.max(1, data.length - 1)) * (width - padL - padR);
  const yFor = (val: number) =>
    padT + (1 - (val - minVal) / range) * (height - padT - padB);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(minVal + t * range));
  const activeIdx = hoverIdx ?? data.length - 1;
  const activePoint = data[activeIdx];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
        <div className="flex flex-wrap items-center gap-4 text-xs text-dark-on-surface-variant">
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="font-medium text-dark-on-surface">{s.label}</span>
            </div>
          ))}
        </div>
        {activePoint && (
          <div className="text-xs font-mono tabular-nums text-dark-on-surface-variant flex flex-wrap items-center gap-3">
            <span className="text-dark-primary font-semibold">{activePoint.date}</span>
            {series.map((s) => {
              const val = activePoint[s.key];
              return typeof val === 'number' ? (
                <span key={s.key} style={{ color: s.color }}>
                  {s.label}: {unit.includes('₹') ? '₹' : ''}
                  {val.toLocaleString('en-IN')}
                </span>
              ) : null;
            })}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-64 overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {yTicks.map((tick, i) => {
          const y = yFor(tick);
          return (
            <g key={i}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#222B35" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fill="#BACAC5"
                className="text-[11px] font-mono tabular-nums"
              >
                {unit.includes('₹') ? `₹${tick.toLocaleString('en-IN')}` : tick.toLocaleString('en-IN')}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pathParts: string[] = [];
          data.forEach((d, idx) => {
            const val = d[s.key];
            if (typeof val === 'number') {
              const cmd = pathParts.length === 0 ? 'M' : 'L';
              pathParts.push(`${cmd} ${xFor(idx).toFixed(1)} ${yFor(val).toFixed(1)}`);
            }
          });
          return (
            <path
              key={s.key}
              d={pathParts.join(' ')}
              fill="none"
              stroke={s.color}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="suchak-svg-draw"
            />
          );
        })}

        {hoverIdx !== null && (
          <g>
            <line
              x1={xFor(hoverIdx)}
              x2={xFor(hoverIdx)}
              y1={padT}
              y2={height - padB}
              stroke="#57F1DB"
              strokeOpacity="0.55"
              strokeDasharray="4 4"
            />
            {series.map((s) => {
              const val = activePoint?.[s.key];
              if (typeof val !== 'number') return null;
              return (
                <circle
                  key={s.key}
                  cx={xFor(hoverIdx)}
                  cy={yFor(val)}
                  r={4.5}
                  fill={s.color}
                  stroke="#060F18"
                  strokeWidth="2"
                />
              );
            })}
          </g>
        )}

        {data.map((d, idx) => {
          const x = xFor(idx);
          const showLabel = idx === 0 || idx === Math.floor(data.length / 2) || idx === data.length - 1;
          return (
            <g key={d.date + idx}>
              {showLabel && (
                <text
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fill="#BACAC5"
                  className="text-[11px] font-mono"
                >
                  {d.date.slice(5)}
                </text>
              )}
              <rect
                x={x - (width - padL - padR) / Math.max(2, data.length * 2)}
                y={padT}
                width={(width - padL - padR) / Math.max(1, data.length)}
                height={height - padT - padB}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
      <div className="text-[11px] text-dark-on-surface-variant mt-1 text-right font-mono">{t.charts.units} {unit}</div>
    </div>
  );
}

export interface ForecastChartPoint {
  date: string;
  actualPrice: number | null;
  predictedPrice: number | null;
  expectedMin: number | null;
  expectedMax: number | null;
  split: 'train' | 'test' | 'forecast';
}

export function ForecastChart({ points }: { points: ForecastChartPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const { t } = useI18n();

  if (!points || points.length === 0) {
    return (
      <div className="h-72 flex items-center justify-center text-sm text-dark-on-surface-variant">
        {t.charts.noForecastObs}
      </div>
    );
  }

  const width = 820;
  const height = 295;
  const padL = 68;
  const padR = 24;
  const padT = 28;
  const padB = 38;

  const vals: number[] = [];
  for (const p of points) {
    if (p.actualPrice !== null) vals.push(p.actualPrice);
    if (p.predictedPrice !== null) vals.push(p.predictedPrice);
    if (p.expectedMin !== null) vals.push(p.expectedMin);
    if (p.expectedMax !== null) vals.push(p.expectedMax);
  }

  const minVal = Math.floor(Math.min(...vals) * 0.92);
  const maxVal = Math.ceil(Math.max(...vals) * 1.06);
  const range = Math.max(1, maxVal - minVal);

  const xFor = (idx: number) =>
    padL + (idx / Math.max(1, points.length - 1)) * (width - padL - padR);
  const yFor = (val: number) =>
    padT + (1 - (val - minVal) / range) * (height - padT - padB);

  const firstForecastIdx = points.findIndex((p) => p.split === 'forecast');
  const firstTestIdx = points.findIndex((p) => p.split === 'test');

  const actualPts = points
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.actualPrice !== null);

  const actualPath = actualPts
    .map(({ p, i }, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.actualPrice!).toFixed(1)}`)
    .join(' ');

  const actualAreaPath =
    actualPts.length > 1
      ? `${actualPath} L ${xFor(actualPts[actualPts.length - 1].i).toFixed(1)} ${(height - padB).toFixed(1)} L ${xFor(actualPts[0].i).toFixed(1)} ${(height - padB).toFixed(1)} Z`
      : '';

  const histPredPoints = points
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.predictedPrice !== null && p.split !== 'forecast');
  const histPredPath = histPredPoints
    .map(({ p, i }, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.predictedPrice!).toFixed(1)}`)
    .join(' ');

  const futurePoints = points
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.predictedPrice !== null && p.split === 'forecast');

  const lastHistIdx = firstForecastIdx > 0 ? firstForecastIdx - 1 : -1;
  const futureStart =
    lastHistIdx >= 0 && points[lastHistIdx].actualPrice !== null
      ? [{ p: { ...points[lastHistIdx], predictedPrice: points[lastHistIdx].actualPrice }, i: lastHistIdx }, ...futurePoints]
      : futurePoints;

  const futurePredPath = futureStart
    .map(({ p, i }, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.predictedPrice!).toFixed(1)}`)
    .join(' ');

  const bandPts = futurePoints.filter(({ p }) => p.expectedMin !== null && p.expectedMax !== null);
  let bandPath = '';
  if (bandPts.length > 1) {
    const startBridge =
      lastHistIdx >= 0 && points[lastHistIdx].actualPrice !== null
        ? [{ x: xFor(lastHistIdx), yMax: yFor(points[lastHistIdx].actualPrice!), yMin: yFor(points[lastHistIdx].actualPrice!) }]
        : [];
    const upper = [
      ...startBridge.map((b, idx) => `${idx === 0 ? 'M' : 'L'} ${b.x.toFixed(1)} ${b.yMax.toFixed(1)}`),
      ...bandPts.map(({ p, i }, idx) => `${startBridge.length === 0 && idx === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.expectedMax!).toFixed(1)}`),
    ].join(' ');
    const lower = [
      ...[...bandPts].reverse().map(({ p, i }) => `L ${xFor(i).toFixed(1)} ${yFor(p.expectedMin!).toFixed(1)}`),
      ...startBridge.map((b) => `L ${b.x.toFixed(1)} ${b.yMin.toFixed(1)}`),
    ].join(' ');
    bandPath = `${upper} ${lower} Z`;
  }

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(minVal + t * range));
  const activePoint = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
        <div className="flex flex-wrap items-center gap-4 text-xs text-dark-on-surface-variant">
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-0.5 bg-dark-primary-container" />
            <span className="text-dark-on-surface">{t.charts.actualObserved}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-0.5 bg-dark-secondary" />
            <span className="text-dark-on-surface">{t.charts.backtestFit}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-3.5 h-0.5 border-t-2 border-dashed border-dark-error" />
            <span className="text-dark-on-surface">{t.charts.predictedBand}</span>
          </div>
        </div>

        {activePoint && (
          <div className="text-xs font-mono tabular-nums flex flex-wrap items-center gap-3 text-dark-on-surface-variant">
            <span className="font-semibold text-dark-on-surface">{activePoint.date}</span>
            <span className="px-2 py-0.5 rounded-full bg-dark-surface-container text-[10px] uppercase text-dark-secondary">
              {activePoint.split === 'forecast'
                ? t.charts.splitForecast
                : activePoint.split === 'test'
                ? t.charts.splitTest
                : t.charts.splitTrain}
            </span>
            {activePoint.actualPrice !== null && (
              <span className="text-dark-primary">{t.charts.actual}: ₹{activePoint.actualPrice.toLocaleString('en-IN')}</span>
            )}
            {activePoint.predictedPrice !== null && (
              <span className="text-dark-error">
                {t.charts.predicted}: ₹{activePoint.predictedPrice.toLocaleString('en-IN')}
              </span>
            )}
            {activePoint.expectedMin !== null && activePoint.expectedMax !== null && (
              <span className="text-dark-on-surface-variant">
                {t.charts.band}: ₹{activePoint.expectedMin.toLocaleString('en-IN')}–₹{activePoint.expectedMax.toLocaleString('en-IN')}
              </span>
            )}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-72 overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="suchakObsFill" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.34" />
            <stop offset="60%" stopColor="#38BDF8" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="suchakBandFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF8796" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FF8796" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, i) => {
          const y = yFor(tick);
          return (
            <g key={i}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#222B35" strokeWidth="1" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="#BACAC5" className="text-[11px] font-mono tabular-nums">
                ₹{tick.toLocaleString('en-IN')}
              </text>
            </g>
          );
        })}

        {firstTestIdx > 0 && (
          <g>
            <line
              x1={xFor(firstTestIdx)}
              x2={xFor(firstTestIdx)}
              y1={padT}
              y2={height - padB}
              stroke="#334155"
              strokeDasharray="4 4"
            />
            <text x={xFor(firstTestIdx) + 5} y={padT + 12} fill="#94A3B8" className="text-[10px]">
              {t.charts.holdoutTest}
            </text>
          </g>
        )}

        {bandPath && <path d={bandPath} fill="url(#suchakBandFill)" />}
        {actualAreaPath && <path d={actualAreaPath} fill="url(#suchakObsFill)" />}
        {histPredPath && (
          <path d={histPredPath} fill="none" stroke="#7BD0FF" strokeWidth="1.8" strokeOpacity="0.75" strokeDasharray="3 3" />
        )}
        {actualPath && (
          <path d={actualPath} fill="none" stroke="#2DD4BF" strokeWidth="2.8" strokeLinecap="round" className="suchak-svg-draw" />
        )}

        {lastHistIdx >= 0 && (
          <g>
            <line
              x1={xFor(lastHistIdx)}
              x2={xFor(lastHistIdx)}
              y1={padT - 6}
              y2={height - padB}
              stroke="#859490"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <rect x={xFor(lastHistIdx) - 28} y={4} width="56" height="19" rx="9.5" fill="#2DD4BF" />
            <text x={xFor(lastHistIdx)} y={17} textAnchor="middle" fill="#060F18" fontSize="10" fontWeight="700">
              {t.charts.today}
            </text>
          </g>
        )}

        {futurePredPath && (
          <path
            d={futurePredPath}
            fill="none"
            stroke="#FF8796"
            strokeWidth="2.8"
            strokeDasharray="6 5"
            strokeLinecap="round"
            className="suchak-svg-forecast-flow"
          />
        )}

        {lastHistIdx >= 0 && points[lastHistIdx].actualPrice !== null && (
          <circle
            cx={xFor(lastHistIdx)}
            cy={yFor(points[lastHistIdx].actualPrice!)}
            r={5}
            fill="#57F1DB"
            stroke="#060F18"
            strokeWidth="2"
          />
        )}
        {futurePoints.length > 0 && futurePoints[futurePoints.length - 1].p.predictedPrice !== null && (
          <circle
            cx={xFor(futurePoints[futurePoints.length - 1].i)}
            cy={yFor(futurePoints[futurePoints.length - 1].p.predictedPrice!)}
            r={5}
            fill="#FF8796"
            stroke="#060F18"
            strokeWidth="2"
          />
        )}

        {hoverIdx !== null && (
          <line
            x1={xFor(hoverIdx)}
            x2={xFor(hoverIdx)}
            y1={padT}
            y2={height - padB}
            stroke="#57F1DB"
            strokeOpacity="0.6"
            strokeDasharray="2 2"
          />
        )}

        {points.map((p, idx) => {
          const x = xFor(idx);
          const showTick =
            idx === 0 ||
            idx === Math.floor(points.length * 0.33) ||
            idx === Math.floor(points.length * 0.66) ||
            idx === points.length - 1;
          return (
            <g key={p.date + idx}>
              {showTick && (
                <text x={x} y={height - 12} textAnchor="middle" fill="#BACAC5" className="text-[11px] font-mono">
                  {p.date.slice(5)}
                </text>
              )}
              <rect
                x={x - (width - padL - padR) / Math.max(2, points.length * 2)}
                y={padT}
                width={(width - padL - padR) / Math.max(1, points.length)}
                height={height - padT - padB}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function HorizontalComparisonChart({
  items,
}: {
  items: Array<{ label: string; sublabel: string; value: number; secondaryValue?: number; highlight?: boolean }>;
}) {
  if (!items || items.length === 0) return null;
  const maxVal = Math.max(...items.map((i) => Math.max(i.value, i.secondaryValue ?? 0)), 1);

  return (
    <div className="space-y-3.5">
      {items.map((item, idx) => {
        const pct = Math.max(5, Math.round((Math.max(0, item.value) / maxVal) * 100));
        return (
          <div key={`${item.label}-${idx}`} className="space-y-1.5">
            <div className="flex items-baseline justify-between text-xs">
              <div className="truncate pr-3">
                <span className={`font-semibold ${item.highlight ? 'text-dark-primary' : 'text-dark-on-surface'}`}>
                  {item.label}
                </span>
                <span className="text-dark-on-surface-variant ml-2">{item.sublabel}</span>
              </div>
              <span className="font-mono tabular-nums font-semibold text-dark-on-surface shrink-0">
                ₹{item.value.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="w-full h-2.5 bg-dark-surface-container rounded-full overflow-hidden border border-dark-outline-variant/40">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  item.highlight
                    ? 'bg-gradient-to-r from-dark-primary-container to-secondary-70'
                    : 'bg-dark-surface-container-highest'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
