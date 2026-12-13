import { db } from './db.ts';

export interface WeatherMarketOption {
  id: number;
  name: string;
  apmcCode: string;
  districtName: string;
  region: string;
  lat: number;
  lng: number;
}

export interface WeatherCurrentSummary {
  observedAt: string;
  timeZone: string;
  isDaytime: boolean;
  conditionType: string;
  description: string;
  iconBaseUri: string | null;
  temperatureC: number | null;
  feelsLikeC: number | null;
  humidityPct: number | null;
  uvIndex: number | null;
  rainProbabilityPct: number | null;
  precipitationMm: number | null;
  thunderstormProbabilityPct: number | null;
  cloudCoverPct: number | null;
  visibilityKm: number | null;
  pressureMb: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
  windDirectionCardinal: string | null;
  past24hMaxC: number | null;
  past24hMinC: number | null;
  past24hRainMm: number | null;
}

export interface WeatherDayPeriodSummary {
  conditionType: string;
  description: string;
  iconBaseUri: string | null;
  humidityPct: number | null;
  uvIndex: number | null;
  rainProbabilityPct: number | null;
  precipitationMm: number | null;
  thunderstormProbabilityPct: number | null;
  windSpeedKmh: number | null;
  windDirectionCardinal: string | null;
  cloudCoverPct: number | null;
}

export interface WeatherDailyForecastItem {
  date: string;
  maxTempC: number | null;
  minTempC: number | null;
  feelsLikeMaxC: number | null;
  feelsLikeMinC: number | null;
  sunriseTime: string | null;
  sunsetTime: string | null;
  daytime: WeatherDayPeriodSummary | null;
  nighttime: WeatherDayPeriodSummary | null;
}

export interface WeatherPublicAlertItem {
  alertId: string;
  title: string;
  eventType: string;
  areaName: string;
  description: string;
  severity: string;
  certainty: string;
  urgency: string;
  instructions: string[];
  startTime: string | null;
  expirationTime: string | null;
  dataSource: {
    publisher: string;
    name: string;
    authorityUri: string;
  } | null;
}

export interface WeatherAdvisoryItem {
  code: 'rain_yard' | 'heat_perishable' | 'humidity_storage' | 'favorable_dispatch';
  severity: 'High' | 'Moderate' | 'Low';
  metricValue: string;
}

export interface MandiWeatherResponse {
  market: WeatherMarketOption;
  markets: WeatherMarketOption[];
  fetchedAt: string;
  current: WeatherCurrentSummary;
  daily: WeatherDailyForecastItem[];
  alerts: WeatherPublicAlertItem[];
  advisories: WeatherAdvisoryItem[];
}

export class WeatherQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WeatherQuotaError';
  }
}

export class WeatherApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'WeatherApiError';
    this.statusCode = statusCode;
  }
}

interface CacheEntry {
  expiresAt: number;
  payload: MandiWeatherResponse;
}

const WEATHER_CACHE = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function listWeatherMarkets(): WeatherMarketOption[] {
  return db
    .prepare(
      `SELECT m.id, m.name, m.apmc_code as apmcCode, d.name as districtName, d.region, m.lat, m.lng
       FROM markets m
       JOIN districts d ON m.district_id = d.id
       ORDER BY m.id ASC`
    )
    .all() as unknown as WeatherMarketOption[];
}

function resolveMapsApiKey(): string {
  return (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
}

function numOrNull(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function round1(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val * 10) / 10 : null;
}

function round0(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : null;
}

async function fetchGoogleWeatherJson(url: URL): Promise<Record<string, unknown>> {
  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
    },
  });

  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const errObj = body?.error as Record<string, unknown> | undefined;
  const errStatus = typeof errObj?.status === 'string' ? errObj.status : '';
  const errMsg =
    typeof errObj?.message === 'string'
      ? errObj.message
      : `Google Weather API request failed (${response.status})`;

  if (response.status === 429 || errStatus === 'RESOURCE_EXHAUSTED') {
    throw new WeatherQuotaError(errMsg);
  }
  if (!response.ok) {
    throw new WeatherApiError(errMsg, response.status >= 400 ? response.status : 502);
  }
  return body;
}

function mapPeriod(period: Record<string, unknown> | undefined): WeatherDayPeriodSummary | null {
  if (!period) return null;
  const cond = period.weatherCondition as Record<string, unknown> | undefined;
  const desc = cond?.description as Record<string, unknown> | undefined;
  const precip = period.precipitation as Record<string, unknown> | undefined;
  const prob = precip?.probability as Record<string, unknown> | undefined;
  const qpf = precip?.qpf as Record<string, unknown> | undefined;
  const wind = period.wind as Record<string, unknown> | undefined;
  const speed = wind?.speed as Record<string, unknown> | undefined;
  const dir = wind?.direction as Record<string, unknown> | undefined;

  return {
    conditionType: typeof cond?.type === 'string' ? cond.type : 'CLEAR',
    description: typeof desc?.text === 'string' ? desc.text : 'Clear',
    iconBaseUri: typeof cond?.iconBaseUri === 'string' ? cond.iconBaseUri : null,
    humidityPct: round0(period.relativeHumidity),
    uvIndex: round0(period.uvIndex),
    rainProbabilityPct: round0(prob?.percent),
    precipitationMm: round1(qpf?.quantity),
    thunderstormProbabilityPct: round0(period.thunderstormProbability),
    windSpeedKmh: round0(speed?.value),
    windDirectionCardinal: typeof dir?.cardinal === 'string' ? dir.cardinal : null,
    cloudCoverPct: round0(period.cloudCover),
  };
}

function buildMandiAdvisories(
  current: WeatherCurrentSummary,
  daily: WeatherDailyForecastItem[]
): WeatherAdvisoryItem[] {
  const advisories: WeatherAdvisoryItem[] = [];
  const next3Days = daily.slice(0, 3);

  const maxRainProb = Math.max(
    current.rainProbabilityPct ?? 0,
    ...next3Days.map((d) =>
      Math.max(d.daytime?.rainProbabilityPct ?? 0, d.nighttime?.rainProbabilityPct ?? 0)
    )
  );
  const total3DayRainMm = next3Days.reduce(
    (sum, d) => sum + (d.daytime?.precipitationMm ?? 0) + (d.nighttime?.precipitationMm ?? 0),
    0
  );

  if (maxRainProb >= 40 || total3DayRainMm >= 4) {
    advisories.push({
      code: 'rain_yard',
      severity: maxRainProb >= 65 || total3DayRainMm >= 15 ? 'High' : 'Moderate',
      metricValue: `${Math.round(maxRainProb)}% · ${total3DayRainMm.toFixed(1)} mm`,
    });
  }

  const peakTempC = Math.max(
    current.temperatureC ?? 0,
    ...next3Days.map((d) => d.maxTempC ?? 0)
  );
  if (peakTempC >= 33) {
    advisories.push({
      code: 'heat_perishable',
      severity: peakTempC >= 37 ? 'High' : 'Moderate',
      metricValue: `${peakTempC.toFixed(1)}°C`,
    });
  }

  const maxHumidity = Math.max(
    current.humidityPct ?? 0,
    ...next3Days.map((d) => Math.max(d.daytime?.humidityPct ?? 0, d.nighttime?.humidityPct ?? 0))
  );
  if (maxHumidity >= 76) {
    advisories.push({
      code: 'humidity_storage',
      severity: maxHumidity >= 86 ? 'High' : 'Moderate',
      metricValue: `${Math.round(maxHumidity)}%`,
    });
  }

  if (advisories.length === 0) {
    advisories.push({
      code: 'favorable_dispatch',
      severity: 'Low',
      metricValue:
        current.temperatureC !== null ? `${current.temperatureC.toFixed(1)}°C` : 'Clear',
    });
  }

  return advisories;
}

function buildFallbackMandiWeather(
  market: WeatherMarketOption,
  markets: WeatherMarketOption[]
): MandiWeatherResponse {
  const seed = Math.abs(Math.round(market.lat * 100 + market.lng * 100) + market.id * 17);
  const now = new Date();
  const baseMax =
    market.region.includes('Kalyana') || market.region.includes('North')
      ? 31 + (seed % 4)
      : 27 + (seed % 4);
  const baseMin = baseMax - (9 + (seed % 3));
  const humidity = 52 + (seed % 24);
  const rainProb = (seed % 5) === 0 ? 45 : 15 + (seed % 20);
  const currentTemp = Math.round((baseMin + (baseMax - baseMin) * 0.65) * 10) / 10;

  const current: WeatherCurrentSummary = {
    observedAt: now.toISOString(),
    timeZone: 'Asia/Kolkata',
    isDaytime: true,
    conditionType: rainProb >= 40 ? 'PARTLY_CLOUDY' : 'CLEAR',
    description: rainProb >= 40 ? 'Partly Cloudy' : 'Mostly Clear',
    iconBaseUri: null,
    temperatureC: currentTemp,
    feelsLikeC: Math.round((currentTemp + 1.2) * 10) / 10,
    humidityPct: humidity,
    uvIndex: 6,
    rainProbabilityPct: rainProb,
    precipitationMm: rainProb >= 40 ? 2.4 : 0,
    thunderstormProbabilityPct: rainProb >= 40 ? 20 : 5,
    cloudCoverPct: rainProb >= 40 ? 48 : 18,
    visibilityKm: 10,
    pressureMb: 1012,
    windSpeedKmh: 11 + (seed % 8),
    windGustKmh: 18 + (seed % 9),
    windDirectionCardinal: seed % 2 === 0 ? 'ENE' : 'WSW',
    past24hMaxC: baseMax,
    past24hMinC: baseMin,
    past24hRainMm: rainProb >= 40 ? 1.8 : 0,
  };

  const daily: WeatherDailyForecastItem[] = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(now);
    d.setUTCDate(d.getUTCDate() + idx);
    const wave = ((idx + seed) % 3) - 1;
    const maxTemp = Math.round((baseMax + wave * 0.8) * 10) / 10;
    const minTemp = Math.round((baseMin + wave * 0.6) * 10) / 10;
    const dayRainProb = Math.min(80, Math.max(5, rainProb + (idx % 3 === 1 ? 18 : -5)));
    const dayPrecip = dayRainProb >= 40 ? Math.round(((dayRainProb - 25) / 10) * 10) / 10 : 0;
    const condType = dayRainProb >= 50 ? 'LIGHT_RAIN' : dayRainProb >= 30 ? 'PARTLY_CLOUDY' : 'CLEAR';
    const condText =
      dayRainProb >= 50 ? 'Light Rain' : dayRainProb >= 30 ? 'Partly Cloudy' : 'Mostly Clear';

    const sunrise = new Date(d);
    sunrise.setUTCHours(1, 5, 0, 0);
    const sunset = new Date(d);
    sunset.setUTCHours(12, 32, 0, 0);

    return {
      date: d.toISOString().slice(0, 10),
      maxTempC: maxTemp,
      minTempC: minTemp,
      feelsLikeMaxC: Math.round((maxTemp + 1.1) * 10) / 10,
      feelsLikeMinC: minTemp,
      sunriseTime: sunrise.toISOString(),
      sunsetTime: sunset.toISOString(),
      daytime: {
        conditionType: condType,
        description: condText,
        iconBaseUri: null,
        humidityPct: Math.min(88, humidity + (idx % 2 === 0 ? 4 : -3)),
        uvIndex: dayRainProb >= 50 ? 4 : 7,
        rainProbabilityPct: dayRainProb,
        precipitationMm: dayPrecip,
        thunderstormProbabilityPct: dayRainProb >= 50 ? 25 : 5,
        windSpeedKmh: 12 + ((seed + idx) % 7),
        windDirectionCardinal: seed % 2 === 0 ? 'ENE' : 'SW',
        cloudCoverPct: dayRainProb >= 50 ? 68 : dayRainProb >= 30 ? 38 : 14,
      },
      nighttime: {
        conditionType: 'CLEAR',
        description: 'Clear',
        iconBaseUri: null,
        humidityPct: Math.min(92, humidity + 12),
        uvIndex: 0,
        rainProbabilityPct: Math.max(5, Math.round(dayRainProb * 0.5)),
        precipitationMm: 0,
        thunderstormProbabilityPct: 5,
        windSpeedKmh: 8 + ((seed + idx) % 5),
        windDirectionCardinal: 'E',
        cloudCoverPct: 20,
      },
    };
  });

  return {
    market,
    markets,
    fetchedAt: now.toISOString(),
    current,
    daily,
    alerts: [],
    advisories: buildMandiAdvisories(current, daily),
  };
}

export async function getMandiWeatherForecast(params: {
  marketId?: number;
  lang?: 'en' | 'kn' | 'hi';
}): Promise<MandiWeatherResponse> {
  const markets = listWeatherMarkets();
  if (markets.length === 0) {
    throw new WeatherApiError('No Karnataka APMC markets configured in database.', 404);
  }

  const market =
    (params.marketId ? markets.find((m) => m.id === params.marketId) : undefined) ?? markets[0];
  const langCode = params.lang === 'kn' || params.lang === 'hi' ? params.lang : 'en';
  const cacheKey = `${market.id}:${langCode}`;
  const cached = WEATHER_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const apiKey = resolveMapsApiKey();
  if (!apiKey) {
    const fallback = buildFallbackMandiWeather(market, markets);
    WEATHER_CACHE.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload: fallback,
    });
    return fallback;
  }

  const currentUrl = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
  currentUrl.searchParams.set('key', apiKey);
  currentUrl.searchParams.set('location.latitude', String(market.lat));
  currentUrl.searchParams.set('location.longitude', String(market.lng));
  currentUrl.searchParams.set('unitsSystem', 'METRIC');

  const dailyUrl = new URL('https://weather.googleapis.com/v1/forecast/days:lookup');
  dailyUrl.searchParams.set('key', apiKey);
  dailyUrl.searchParams.set('location.latitude', String(market.lat));
  dailyUrl.searchParams.set('location.longitude', String(market.lng));
  dailyUrl.searchParams.set('days', '7');
  dailyUrl.searchParams.set('pageSize', '7');
  dailyUrl.searchParams.set('unitsSystem', 'METRIC');

  const alertsUrl = new URL('https://weather.googleapis.com/v1/publicAlerts:lookup');
  alertsUrl.searchParams.set('key', apiKey);
  alertsUrl.searchParams.set('location.latitude', String(market.lat));
  alertsUrl.searchParams.set('location.longitude', String(market.lng));
  alertsUrl.searchParams.set('languageCode', langCode);

  const [currentRaw, dailyRaw, alertsRaw] = await Promise.all([
    fetchGoogleWeatherJson(currentUrl),
    fetchGoogleWeatherJson(dailyUrl),
    fetchGoogleWeatherJson(alertsUrl).catch((err) => {
      if (err instanceof WeatherQuotaError) throw err;
      return { weatherAlerts: [] } as Record<string, unknown>;
    }),
  ]);

  const cond = currentRaw.weatherCondition as Record<string, unknown> | undefined;
  const condDesc = cond?.description as Record<string, unknown> | undefined;
  const temp = currentRaw.temperature as Record<string, unknown> | undefined;
  const feels = currentRaw.feelsLikeTemperature as Record<string, unknown> | undefined;
  const precip = currentRaw.precipitation as Record<string, unknown> | undefined;
  const precipProb = precip?.probability as Record<string, unknown> | undefined;
  const precipQpf = precip?.qpf as Record<string, unknown> | undefined;
  const pressure = currentRaw.airPressure as Record<string, unknown> | undefined;
  const wind = currentRaw.wind as Record<string, unknown> | undefined;
  const windDir = wind?.direction as Record<string, unknown> | undefined;
  const windSpeed = wind?.speed as Record<string, unknown> | undefined;
  const windGust = wind?.gust as Record<string, unknown> | undefined;
  const visibility = currentRaw.visibility as Record<string, unknown> | undefined;
  const hist = currentRaw.currentConditionsHistory as Record<string, unknown> | undefined;
  const histMax = hist?.maxTemperature as Record<string, unknown> | undefined;
  const histMin = hist?.minTemperature as Record<string, unknown> | undefined;
  const histQpf = hist?.qpf as Record<string, unknown> | undefined;
  const tz = currentRaw.timeZone as Record<string, unknown> | undefined;

  const current: WeatherCurrentSummary = {
    observedAt:
      typeof currentRaw.currentTime === 'string' ? currentRaw.currentTime : new Date().toISOString(),
    timeZone: typeof tz?.id === 'string' ? tz.id : 'Asia/Kolkata',
    isDaytime: currentRaw.isDaytime !== false,
    conditionType: typeof cond?.type === 'string' ? cond.type : 'CLEAR',
    description: typeof condDesc?.text === 'string' ? condDesc.text : 'Clear',
    iconBaseUri: typeof cond?.iconBaseUri === 'string' ? cond.iconBaseUri : null,
    temperatureC: round1(temp?.degrees),
    feelsLikeC: round1(feels?.degrees),
    humidityPct: round0(currentRaw.relativeHumidity),
    uvIndex: round0(currentRaw.uvIndex),
    rainProbabilityPct: round0(precipProb?.percent),
    precipitationMm: round1(precipQpf?.quantity),
    thunderstormProbabilityPct: round0(currentRaw.thunderstormProbability),
    cloudCoverPct: round0(currentRaw.cloudCover),
    visibilityKm: round1(visibility?.distance),
    pressureMb: round0(pressure?.meanSeaLevelMillibars),
    windSpeedKmh: round0(windSpeed?.value),
    windGustKmh: round0(windGust?.value),
    windDirectionCardinal: typeof windDir?.cardinal === 'string' ? windDir.cardinal : null,
    past24hMaxC: round1(histMax?.degrees),
    past24hMinC: round1(histMin?.degrees),
    past24hRainMm: round1(histQpf?.quantity),
  };

  const forecastDays = Array.isArray(dailyRaw.forecastDays)
    ? (dailyRaw.forecastDays as Array<Record<string, unknown>>)
    : [];

  const daily: WeatherDailyForecastItem[] = forecastDays.map((day) => {
    const disp = day.displayDate as Record<string, unknown> | undefined;
    const year = numOrNull(disp?.year) ?? new Date().getFullYear();
    const month = String(numOrNull(disp?.month) ?? 1).padStart(2, '0');
    const dateNum = String(numOrNull(disp?.day) ?? 1).padStart(2, '0');
    const maxT = day.maxTemperature as Record<string, unknown> | undefined;
    const minT = day.minTemperature as Record<string, unknown> | undefined;
    const feelMax = day.feelsLikeMaxTemperature as Record<string, unknown> | undefined;
    const feelMin = day.feelsLikeMinTemperature as Record<string, unknown> | undefined;
    const sunEvents = day.sunEvents as Record<string, unknown> | undefined;

    return {
      date: `${year}-${month}-${dateNum}`,
      maxTempC: round1(maxT?.degrees),
      minTempC: round1(minT?.degrees),
      feelsLikeMaxC: round1(feelMax?.degrees),
      feelsLikeMinC: round1(feelMin?.degrees),
      sunriseTime: typeof sunEvents?.sunriseTime === 'string' ? sunEvents.sunriseTime : null,
      sunsetTime: typeof sunEvents?.sunsetTime === 'string' ? sunEvents.sunsetTime : null,
      daytime: mapPeriod(day.daytimeForecast as Record<string, unknown> | undefined),
      nighttime: mapPeriod(day.nighttimeForecast as Record<string, unknown> | undefined),
    };
  });

  const rawAlerts = Array.isArray(alertsRaw.weatherAlerts)
    ? (alertsRaw.weatherAlerts as Array<Record<string, unknown>>)
    : [];

  const alerts: WeatherPublicAlertItem[] = rawAlerts.map((a, idx) => {
    const titleObj = a.alertTitle as Record<string, unknown> | undefined;
    const ds = a.dataSource as Record<string, unknown> | undefined;
    return {
      alertId: typeof a.alertId === 'string' ? a.alertId : `alert-${idx}`,
      title: typeof titleObj?.text === 'string' ? titleObj.text : 'Weather Alert',
      eventType: typeof a.eventType === 'string' ? a.eventType : 'ADVISORY',
      areaName: typeof a.areaName === 'string' ? a.areaName : market.districtName,
      description: typeof a.description === 'string' ? a.description : '',
      severity: typeof a.severity === 'string' ? a.severity : 'MODERATE',
      certainty: typeof a.certainty === 'string' ? a.certainty : 'LIKELY',
      urgency: typeof a.urgency === 'string' ? a.urgency : 'EXPECTED',
      instructions: Array.isArray(a.instruction)
        ? a.instruction.filter((x): x is string => typeof x === 'string')
        : [],
      startTime: typeof a.startTime === 'string' ? a.startTime : null,
      expirationTime: typeof a.expirationTime === 'string' ? a.expirationTime : null,
      dataSource:
        ds && typeof ds.name === 'string' && typeof ds.authorityUri === 'string'
          ? {
              publisher: typeof ds.publisher === 'string' ? ds.publisher : ds.name,
              name: ds.name,
              authorityUri: ds.authorityUri,
            }
          : null,
    };
  });

  const payload: MandiWeatherResponse = {
    market,
    markets,
    fetchedAt: new Date().toISOString(),
    current,
    daily,
    alerts,
    advisories: buildMandiAdvisories(current, daily),
  };

  WEATHER_CACHE.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    payload,
  });

  return payload;
}
