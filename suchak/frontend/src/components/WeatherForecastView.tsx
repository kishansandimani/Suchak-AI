import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { api, type WeatherForecastResponse } from '../lib/api.ts';
import {
  trDistrict,
  trMarket,
  trRegion,
  trWeatherCondition,
  trWindCardinal,
  useI18n,
} from '../lib/i18n.ts';
import { useRegisterPageVoiceSummary } from '../lib/voice.ts';
import { VoiceSummaryButton } from './VoiceSummaryButton.tsx';

function WeatherConditionVisual({
  iconBaseUri,
  conditionType,
  isDaytime = true,
  sizeClass = 'w-12 h-12',
}: {
  iconBaseUri: string | null;
  conditionType: string;
  isDaytime?: boolean;
  sizeClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (iconBaseUri && !imgFailed) {
    return (
      <img
        src={`${iconBaseUri}.svg`}
        alt={conditionType}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-contain shrink-0`}
      />
    );
  }

  const iconName = conditionType.includes('THUNDER')
    ? 'thunderstorm'
    : conditionType.includes('RAIN') || conditionType.includes('SHOWER')
    ? 'rainy'
    : conditionType.includes('FOG') || conditionType.includes('HAZE')
    ? 'foggy'
    : conditionType.includes('PARTLY')
    ? 'partly_cloudy_day'
    : conditionType.includes('CLOUD')
    ? 'cloud'
    : isDaytime
    ? 'wb_sunny'
    : 'nights_stay';

  return (
    <span
      className={`material-symbols-outlined text-dark-primary flex items-center justify-center ${sizeClass} text-[36px]`}
      aria-hidden="true"
    >
      {iconName}
    </span>
  );
}

function formatDayShort(dateStr: string, lang: 'en' | 'kn' | 'hi'): { weekday: string; label: string } {
  const locale = lang === 'kn' ? 'kn-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return { weekday: dateStr, label: dateStr };
  return {
    weekday: d.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' }),
    label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
  };
}

function formatClockTime(iso: string | null, timeZone: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timeZone || 'Asia/Kolkata',
  });
}

function WeatherSevenDayChart({
  daily,
  lang,
}: {
  daily: WeatherForecastResponse['daily'];
  lang: 'en' | 'kn' | 'hi';
}) {
  const { t } = useI18n();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!daily.length) return null;

  const width = 760;
  const height = 240;
  const padL = 48;
  const padR = 48;
  const padT = 22;
  const padB = 34;

  const temps = daily.flatMap((d) => [d.maxTempC, d.minTempC]).filter((v): v is number => v !== null);
  const minT = temps.length ? Math.floor(Math.min(...temps) - 2) : 15;
  const maxT = temps.length ? Math.ceil(Math.max(...temps) + 2) : 40;
  const tempRange = Math.max(4, maxT - minT);

  const xFor = (idx: number) =>
    padL + (idx / Math.max(1, daily.length - 1)) * (width - padL - padR);
  const yTemp = (val: number) =>
    padT + (1 - (val - minT) / tempRange) * (height - padT - padB);
  const yRain = (pct: number) =>
    padT + (1 - Math.max(0, Math.min(100, pct)) / 100) * (height - padT - padB);

  const maxLinePts: string[] = [];
  const minLinePts: string[] = [];
  daily.forEach((d, idx) => {
    if (d.maxTempC !== null) {
      maxLinePts.push(`${maxLinePts.length === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yTemp(d.maxTempC).toFixed(1)}`);
    }
    if (d.minTempC !== null) {
      minLinePts.push(`${minLinePts.length === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yTemp(d.minTempC).toFixed(1)}`);
    }
  });

  const activeIdx = hoverIdx ?? 0;
  const activeDay = daily[activeIdx];
  const activeRain = Math.max(
    activeDay?.daytime?.rainProbabilityPct ?? 0,
    activeDay?.nighttime?.rainProbabilityPct ?? 0
  );

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-dark-on-surface-variant">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 rounded-full bg-[#57F1DB]" />
            <span>{t.weather.highTempLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 rounded-full bg-[#7BD0FF]" />
            <span>{t.weather.lowTempLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#2DB7F2]/35 border border-[#2DB7F2]/60" />
            <span>{t.weather.rainProbLabel}</span>
          </span>
        </div>
        {activeDay && (
          <div className="font-mono tabular-nums text-dark-on-surface flex flex-wrap items-center gap-3">
            <span className="text-dark-primary font-semibold">
              {formatDayShort(activeDay.date, lang).weekday} · {formatDayShort(activeDay.date, lang).label}
            </span>
            <span>
              {activeDay.minTempC ?? '—'}° – {activeDay.maxTempC ?? '—'}°C
            </span>
            <span className="text-dark-secondary">
              {t.weather.rainChance}: {activeRain}%
            </span>
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-56 overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {[0, 0.33, 0.67, 1].map((frac, idx) => {
          const val = Math.round(minT + frac * tempRange);
          const y = yTemp(val);
          return (
            <g key={idx}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#222B35" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fill="#94A3B8"
                className="text-[11px] font-mono tabular-nums"
              >
                {val}°
              </text>
              <text
                x={width - padR + 8}
                y={y + 4}
                textAnchor="start"
                fill="#7BD0FF"
                className="text-[10px] font-mono tabular-nums"
              >
                {Math.round(frac * 100)}%
              </text>
            </g>
          );
        })}

        {/* Rain probability bars */}
        {daily.map((d, idx) => {
          const rain = Math.max(
            d.daytime?.rainProbabilityPct ?? 0,
            d.nighttime?.rainProbabilityPct ?? 0
          );
          const barTop = yRain(rain);
          const barH = Math.max(2, height - padB - barTop);
          const cx = xFor(idx);
          return (
            <g key={`bar-${d.date}`}>
              <rect
                x={cx - 12}
                y={barTop}
                width={24}
                height={barH}
                rx={4}
                fill={hoverIdx === idx ? 'rgba(123, 208, 255, 0.36)' : 'rgba(45, 183, 242, 0.18)'}
                stroke="rgba(123, 208, 255, 0.45)"
                strokeWidth="1"
              />
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                fill="#94A3B8"
                className="text-[11px] font-label"
              >
                {formatDayShort(d.date, lang).weekday}
              </text>
            </g>
          );
        })}

        {minLinePts.length > 1 && (
          <path
            d={minLinePts.join(' ')}
            fill="none"
            stroke="#7BD0FF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {maxLinePts.length > 1 && (
          <path
            d={maxLinePts.join(' ')}
            fill="none"
            stroke="#57F1DB"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="suchak-svg-draw"
          />
        )}

        {daily.map((d, idx) => {
          const cx = xFor(idx);
          return (
            <g key={`pt-${d.date}`} onMouseEnter={() => setHoverIdx(idx)} className="cursor-pointer">
              <rect x={cx - 28} y={padT} width={56} height={height - padT - padB} fill="transparent" />
              {d.maxTempC !== null && (
                <circle
                  cx={cx}
                  cy={yTemp(d.maxTempC)}
                  r={hoverIdx === idx ? 5 : 3.5}
                  fill="#57F1DB"
                  stroke="#0B141E"
                  strokeWidth="1.5"
                />
              )}
              {d.minTempC !== null && (
                <circle
                  cx={cx}
                  cy={yTemp(d.minTempC)}
                  r={hoverIdx === idx ? 4.5 : 3}
                  fill="#7BD0FF"
                  stroke="#0B141E"
                  strokeWidth="1.5"
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function WeatherForecastView({
  initialMarketId,
}: {
  initialMarketId?: number;
}) {
  const { lang, t } = useI18n();
  const [marketId, setMarketId] = useState<number | undefined>(initialMarketId);
  const [weather, setWeather] = useState<WeatherForecastResponse | null>(null);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadWeather = async (targetMarketId?: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.fetchWeather(targetMarketId, lang);
      setWeather(res);
      setSelectedDayIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.weather.errorTitle);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWeather(marketId);
  }, [marketId, lang]);

  const voiceSummary = useMemo(() => {
    if (!weather) return '';
    const mkt = trMarket(weather.market.name, lang);
    const cond = trWeatherCondition(weather.current.conditionType, weather.current.description, lang);
    const temp = weather.current.temperatureC !== null ? `${weather.current.temperatureC}°C` : '—';
    const hum = weather.current.humidityPct ?? 0;
    const rain = weather.current.rainProbabilityPct ?? 0;
    if (lang === 'kn') {
      return `${mkt} ಪ್ರಸ್ತುತ ಹವಾಮಾನ: ${cond}, ತಾಪಮಾನ ${temp}, ತೇವಾಂಶ ${hum} ಶೇಕಡಾ ಮತ್ತು ಮಳೆಯ ಸಾಧ್ಯತೆ ${rain} ಶೇಕಡಾ.`;
    }
    if (lang === 'hi') {
      return `${mkt} का वर्तमान मौसम: ${cond}, तापमान ${temp}, नमी ${hum} प्रतिशत और बारिश की संभावना ${rain} प्रतिशत है।`;
    }
    return `Live weather at ${weather.market.name}: ${cond}, temperature ${temp}, humidity ${hum} percent, and precipitation chance ${rain} percent.`;
  }, [weather, lang]);

  useRegisterPageVoiceSummary(voiceSummary);

  const selectedDay = weather?.daily[selectedDayIdx] ?? weather?.daily[0] ?? null;

  const advisoryTitle = (code: WeatherForecastResponse['advisories'][number]['code']) => {
    switch (code) {
      case 'rain_yard':
        return t.weather.advisoryRainTitle;
      case 'heat_perishable':
        return t.weather.advisoryHeatTitle;
      case 'humidity_storage':
        return t.weather.advisoryHumidityTitle;
      case 'favorable_dispatch':
        return t.weather.advisoryFavorableTitle;
    }
  };

  const advisoryBody = (code: WeatherForecastResponse['advisories'][number]['code']) => {
    switch (code) {
      case 'rain_yard':
        return t.weather.advisoryRainBody;
      case 'heat_perishable':
        return t.weather.advisoryHeatBody;
      case 'humidity_storage':
        return t.weather.advisoryHumidityBody;
      case 'favorable_dispatch':
        return t.weather.advisoryFavorableBody;
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Market Selector */}
      <section className="bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-headline text-headline-lg text-dark-on-surface">{t.weather.title}</h1>
            <p className="font-body text-body-md text-dark-on-surface-variant mt-0.5">
              {t.weather.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <VoiceSummaryButton
              voiceId="weather-forecast-voice"
              compact
              label={t.weather.speakBtn}
              summaryText={voiceSummary}
            />
            <button
              type="button"
              onClick={() => void loadWeather(marketId)}
              disabled={loading}
              className="suchak-btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-gradient-to-r from-dark-primary-container to-secondary-70 text-dark-on-primary font-label text-label-md disabled:opacity-55"
            >
              <span className={`material-symbols-outlined text-[17px] ${loading ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>{loading ? t.weather.refreshing : t.weather.refreshBtn}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-dark-on-surface">{t.weather.selectMarket}</span>
            <select
              value={marketId ?? weather?.market.id ?? ''}
              onChange={(e) => setMarketId(e.target.value ? Number(e.target.value) : undefined)}
              className="rounded-DEFAULT border border-dark-outline-variant bg-dark-surface-container px-3 py-2 text-body-md text-dark-on-surface focus:border-dark-primary focus:outline-none"
            >
              {(weather?.markets ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {trMarket(m.name, lang)} · {trDistrict(m.districtName, lang)} ({m.apmcCode})
                </option>
              ))}
            </select>
          </label>

          {weather && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-DEFAULT bg-dark-surface-container border border-dark-outline-variant/60 px-4 py-2.5 text-xs">
              <div className="text-dark-on-surface-variant">
                <span className="font-semibold text-dark-on-surface">
                  {trDistrict(weather.market.districtName, lang)}
                </span>{' '}
                · {trRegion(weather.market.region, lang)}
              </div>
              <div className="font-mono text-dark-secondary tabular-nums">
                {t.weather.coordinates}: {weather.market.lat.toFixed(2)}°N, {weather.market.lng.toFixed(2)}°E
              </div>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="bg-dark-error-container border border-dark-error/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-headline text-sm font-semibold text-dark-on-error-container">
              {t.weather.errorTitle}
            </h2>
            <p className="text-xs text-dark-on-error-container/90 mt-1">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadWeather(marketId)}
            className="px-4 py-2 rounded-DEFAULT bg-dark-surface-container text-dark-on-surface border border-dark-outline-variant text-xs font-semibold hover:border-dark-primary"
          >
            {t.weather.retryBtn}
          </button>
        </div>
      )}

      {loading && !weather ? (
        <div className="h-80 rounded-xl bg-dark-surface-container-low border border-dark-outline-variant/60 animate-pulse flex items-center justify-center text-sm text-dark-on-surface-variant">
          {t.weather.loadingWeather}
        </div>
      ) : weather ? (
        <>
          {/* Real-time Severe Weather Alerts (with mandatory dataSource attribution) */}
          {weather.alerts.length > 0 && (
            <section
              aria-label={t.weather.alertsTitle}
              className="rounded-xl bg-dark-error-container/60 border border-dark-error/50 p-5 flex flex-col gap-3"
            >
              <div className="flex items-center gap-2 text-dark-on-error-container">
                <span className="material-symbols-outlined text-[20px]">warning</span>
                <h2 className="font-headline text-headline-sm">{t.weather.alertsTitle}</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {weather.alerts.map((alert) => (
                  <article
                    key={alert.alertId}
                    className="rounded-lg bg-dark-surface-container-lowest/80 border border-dark-error/40 p-4 flex flex-col gap-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-headline text-sm font-semibold text-dark-on-surface">
                        {alert.title}
                      </span>
                      <span className="font-mono text-[11px] text-dark-error font-semibold">
                        {alert.severity}
                      </span>
                    </div>
                    {alert.areaName && (
                      <p className="text-dark-on-surface-variant">{alert.areaName}</p>
                    )}
                    {alert.description && (
                      <p className="text-dark-on-surface leading-relaxed">{alert.description}</p>
                    )}
                    {alert.dataSource && (
                      <p className="text-[11px] text-dark-on-surface-variant pt-1 border-t border-dark-outline-variant/40">
                        {t.weather.alertSource}:{' '}
                        <a
                          href={alert.dataSource.authorityUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-dark-secondary underline hover:text-dark-primary"
                        >
                          {alert.dataSource.name}
                        </a>
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* Current Conditions Hero + Mandi Advisories */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <motion.article
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32 }}
              className="xl:col-span-7 suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col justify-between gap-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-xl bg-dark-surface-container border border-dark-primary/30 flex items-center justify-center shrink-0">
                    <WeatherConditionVisual
                      iconBaseUri={weather.current.iconBaseUri}
                      conditionType={weather.current.conditionType}
                      isDaytime={weather.current.isDaytime}
                      sizeClass="w-12 h-12"
                    />
                  </div>
                  <div>
                    <span className="font-label text-label-sm uppercase tracking-wider text-dark-primary">
                      {t.weather.observedLabel} · {trMarket(weather.market.name, lang)}
                    </span>
                    <div className="flex items-baseline gap-3 mt-1">
                      <span className="font-mono text-4xl font-bold text-dark-on-surface tabular-nums">
                        {weather.current.temperatureC !== null ? `${weather.current.temperatureC}°C` : '—'}
                      </span>
                      <span className="font-headline text-lg text-dark-secondary">
                        {trWeatherCondition(
                          weather.current.conditionType,
                          weather.current.description,
                          lang
                        )}
                      </span>
                    </div>
                    <p className="font-body text-xs text-dark-on-surface-variant mt-1 tabular-nums">
                      {weather.current.feelsLikeC !== null
                        ? t.weather.feelsLike(`${weather.current.feelsLikeC}°C`)
                        : ''}{' '}
                      {weather.current.past24hMinC !== null && weather.current.past24hMaxC !== null
                        ? `· ${t.weather.past24h(`${weather.current.past24hMinC}°`, `${weather.current.past24hMaxC}°C`)}`
                        : ''}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-dark-outline-variant/50">
                <div className="rounded-lg bg-dark-surface-container p-3">
                  <span className="text-[11px] text-dark-on-surface-variant">{t.weather.rainChance}</span>
                  <p className="font-mono text-mono-md text-dark-primary tabular-nums mt-0.5">
                    {weather.current.rainProbabilityPct ?? 0}%
                  </p>
                  <span className="text-[11px] font-mono text-dark-on-surface-variant tabular-nums">
                    {weather.current.precipitationMm ?? 0} mm
                  </span>
                </div>
                <div className="rounded-lg bg-dark-surface-container p-3">
                  <span className="text-[11px] text-dark-on-surface-variant">{t.weather.humidity}</span>
                  <p className="font-mono text-mono-md text-dark-on-surface tabular-nums mt-0.5">
                    {weather.current.humidityPct ?? '—'}%
                  </p>
                  <span className="text-[11px] font-mono text-dark-on-surface-variant tabular-nums">
                    {t.weather.cloudCover}: {weather.current.cloudCoverPct ?? 0}%
                  </span>
                </div>
                <div className="rounded-lg bg-dark-surface-container p-3">
                  <span className="text-[11px] text-dark-on-surface-variant">{t.weather.wind}</span>
                  <p className="font-mono text-mono-md text-dark-on-surface tabular-nums mt-0.5">
                    {weather.current.windSpeedKmh ?? '—'} km/h
                  </p>
                  <span className="text-[11px] font-mono text-dark-secondary">
                    {trWindCardinal(weather.current.windDirectionCardinal, lang)}
                  </span>
                </div>
                <div className="rounded-lg bg-dark-surface-container p-3">
                  <span className="text-[11px] text-dark-on-surface-variant">{t.weather.uvIndex}</span>
                  <p className="font-mono text-mono-md text-dark-on-surface tabular-nums mt-0.5">
                    {weather.current.uvIndex ?? '—'}
                  </p>
                  <span className="text-[11px] font-mono text-dark-on-surface-variant tabular-nums">
                    {weather.current.pressureMb ? `${weather.current.pressureMb} mb` : '—'}
                  </span>
                </div>
              </div>
            </motion.article>

            {/* Mandi & Crop Weather Advisories */}
            <aside className="xl:col-span-5 suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-headline-sm text-dark-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-dark-primary text-[20px]">agriculture</span>
                  <span>{t.weather.advisoriesTitle}</span>
                </h2>
              </div>

              <div className="flex flex-col gap-2.5">
                {weather.advisories.map((adv) => {
                  const sevClass =
                    adv.severity === 'High'
                      ? 'text-dark-error border-dark-error/40 bg-dark-error-container/25'
                      : adv.severity === 'Moderate'
                      ? 'text-on-warning-container border-amber-400/35 bg-warning-container/40'
                      : 'text-dark-primary border-dark-primary/35 bg-success-container/35';
                  const sevLabel =
                    adv.severity === 'High'
                      ? t.weather.severityHigh
                      : adv.severity === 'Moderate'
                      ? t.weather.severityModerate
                      : t.weather.severityLow;

                  return (
                    <div key={adv.code} className={`rounded-lg border p-3.5 flex flex-col gap-1 ${sevClass}`}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-dark-on-surface">{advisoryTitle(adv.code)}</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {sevLabel} · {adv.metricValue}
                        </span>
                      </div>
                      <p className="font-body text-xs text-dark-on-surface-variant leading-relaxed">
                        {advisoryBody(adv.code)}
                      </p>
                    </div>
                  );
                })}
              </div>

              {weather.alerts.length === 0 && (
                <p className="mt-auto text-xs text-dark-on-surface-variant pt-2 border-t border-dark-outline-variant/40 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-success text-[16px]">check_circle</span>
                  <span>{t.weather.noAlerts}</span>
                </p>
              )}
            </aside>
          </section>

          {/* 7-Day Temperature Band & Rain Probability Chart */}
          <section className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-3">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">{t.weather.chartTitle}</h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">{t.weather.chartSub}</p>
            </div>
            <WeatherSevenDayChart daily={weather.daily} lang={lang} />
          </section>

          {/* 7-Day Forecast Cards + Selected Day Detail */}
          <section className="suchak-card-enhanced bg-dark-surface-container-low rounded-xl border border-dark-outline-variant/60 p-6 flex flex-col gap-5">
            <div>
              <h2 className="font-headline text-headline-sm text-dark-on-surface">{t.weather.dailyStripTitle}</h2>
              <p className="font-body text-body-sm text-dark-on-surface-variant mt-0.5">{t.weather.dailyStripSub}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {weather.daily.map((day, idx) => {
                const { weekday, label } = formatDayShort(day.date, lang);
                const isSelected = idx === selectedDayIdx;
                const rain = Math.max(
                  day.daytime?.rainProbabilityPct ?? 0,
                  day.nighttime?.rainProbabilityPct ?? 0
                );
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDayIdx(idx)}
                    className={`rounded-xl border p-3.5 flex flex-col items-center gap-2 text-center transition-all ${
                      isSelected
                        ? 'bg-gradient-to-b from-dark-primary-container/20 to-dark-surface-container border-dark-primary/60 shadow-sm'
                        : 'bg-dark-surface-container border-dark-outline-variant/50 hover:border-dark-primary/40'
                    }`}
                  >
                    <div className="text-xs">
                      <div className="font-semibold text-dark-on-surface">{weekday}</div>
                      <div className="text-[11px] text-dark-on-surface-variant">{label}</div>
                    </div>
                    <WeatherConditionVisual
                      iconBaseUri={day.daytime?.iconBaseUri ?? null}
                      conditionType={day.daytime?.conditionType ?? 'CLEAR'}
                      isDaytime
                      sizeClass="w-10 h-10"
                    />
                    <div className="font-mono text-xs tabular-nums">
                      <span className="text-dark-primary font-semibold">{day.maxTempC ?? '—'}°</span>
                      <span className="text-dark-on-surface-variant"> / {day.minTempC ?? '—'}°</span>
                    </div>
                    <div className="font-mono text-[11px] text-dark-secondary tabular-nums">
                      {rain}%
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedDay && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-dark-outline-variant/50">
                {[
                  { label: t.weather.daytimeLabel, period: selectedDay.daytime, day: true },
                  { label: t.weather.nighttimeLabel, period: selectedDay.nighttime, day: false },
                ].map(({ label, period, day }) => (
                  <div
                    key={label}
                    className="rounded-lg bg-dark-surface-container border border-dark-outline-variant/50 p-4 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-md text-dark-primary">{label}</span>
                      <span className="font-mono text-xs text-dark-on-surface-variant tabular-nums">
                        {day
                          ? `${t.weather.sunriseLabel}: ${formatClockTime(selectedDay.sunriseTime, weather.current.timeZone)}`
                          : `${t.weather.sunsetLabel}: ${formatClockTime(selectedDay.sunsetTime, weather.current.timeZone)}`}
                      </span>
                    </div>
                    {period && (
                      <>
                        <div className="flex items-center gap-3">
                          <WeatherConditionVisual
                            iconBaseUri={period.iconBaseUri}
                            conditionType={period.conditionType}
                            isDaytime={day}
                            sizeClass="w-9 h-9"
                          />
                          <div>
                            <div className="text-sm font-semibold text-dark-on-surface">
                              {trWeatherCondition(period.conditionType, period.description, lang)}
                            </div>
                            <div className="text-xs font-mono text-dark-on-surface-variant tabular-nums">
                              {t.weather.rainChance}: {period.rainProbabilityPct ?? 0}% ·{' '}
                              {period.precipitationMm ?? 0} mm
                            </div>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums pt-1">
                          <div>
                            <span className="text-[10px] text-dark-on-surface-variant block">
                              {t.weather.humidity}
                            </span>
                            <span className="text-dark-on-surface">{period.humidityPct ?? '—'}%</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-dark-on-surface-variant block">
                              {t.weather.wind}
                            </span>
                            <span className="text-dark-on-surface">
                              {period.windSpeedKmh ?? '—'} km/h{' '}
                              {trWindCardinal(period.windDirectionCardinal, lang)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-dark-on-surface-variant block">
                              {t.weather.uvIndex}
                            </span>
                            <span className="text-dark-on-surface">{period.uvIndex ?? '—'}</span>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
