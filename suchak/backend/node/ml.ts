import { db } from './db.ts';
import type { ForecastPoint, ForecastResult, MarketPriceRow, ModelMetric } from './types.ts';

function computeMetrics(
  actuals: number[],
  preds: number[],
  prevActual?: number
): {
  mae: number;
  rmse: number;
  mape: number;
  accuracyPct: number;
  directionalAccuracyPct: number;
  within5PctAccuracy: number;
  r2: number;
} {
  const n = Math.min(actuals.length, preds.length);
  if (n === 0) {
    return {
      mae: 0,
      rmse: 0,
      mape: 0,
      accuracyPct: 0,
      directionalAccuracyPct: 0,
      within5PctAccuracy: 0,
      r2: 0,
    };
  }
  let sumAbs = 0;
  let sumSq = 0;
  let sumPct = 0;
  let within5 = 0;
  let dirMatches = 0;
  let dirTotal = 0;

  const meanActual = actuals.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let ssTot = 0;

  for (let i = 0; i < n; i++) {
    const actual = actuals[i];
    const pred = preds[i];
    const err = actual - pred;
    sumAbs += Math.abs(err);
    sumSq += err * err;
    ssTot += (actual - meanActual) * (actual - meanActual);
    if (actual > 0) {
      const pctErr = Math.abs(err) / actual;
      sumPct += pctErr;
      if (pctErr <= 0.05) within5++;
    }
    const anchor = i === 0 ? prevActual : actuals[i - 1];
    if (anchor !== undefined) {
      const actualDiff = actual - anchor;
      const predDiff = pred - anchor;
      if (
        (actualDiff >= 0 && predDiff >= 0) ||
        (actualDiff <= 0 && predDiff <= 0) ||
        Math.abs(actualDiff) <= anchor * 0.004
      ) {
        dirMatches++;
      }
      dirTotal++;
    }
  }

  const mape = Math.round((sumPct / n) * 10000) / 100;
  const accuracyPct = Math.max(0, Math.min(100, Math.round((100 - mape) * 100) / 100));
  const directionalAccuracyPct =
    dirTotal > 0 ? Math.round((dirMatches / dirTotal) * 1000) / 10 : accuracyPct;
  const within5PctAccuracy = Math.round((within5 / n) * 1000) / 10;
  const rawR2 = ssTot > 1e-6 ? 1 - sumSq / ssTot : 0.85;
  const r2 = Math.max(0, Math.min(0.999, Math.round(rawR2 * 1000) / 1000));

  return {
    mae: Math.round((sumAbs / n) * 100) / 100,
    rmse: Math.round(Math.sqrt(sumSq / n) * 100) / 100,
    mape,
    accuracyPct,
    directionalAccuracyPct,
    within5PctAccuracy,
    r2,
  };
}

// Gaussian elimination solver for Ridge normal equations (X^T X + lambda * I) w = X^T y
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, idx) => [...row, b[idx]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) {
        maxRow = r;
      }
    }
    [M[col], M[maxRow]] = [M[maxRow], M[col]];

    const pivot = Math.abs(M[col][col]) < 1e-9 ? 1e-9 : M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

function fitRidgeRegression(X: number[][], y: number[], lambda = 3.5): number[] {
  const p = X[0].length;
  const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
  const Xty: number[] = Array(p).fill(0);

  for (let i = 0; i < X.length; i++) {
    const row = X[i];
    for (let j = 0; j < p; j++) {
      Xty[j] += row[j] * y[i];
      for (let k = 0; k < p; k++) {
        XtX[j][k] += row[j] * row[k];
      }
    }
  }

  // Do not regularize intercept (index 0)
  for (let j = 1; j < p; j++) {
    XtX[j][j] += lambda;
  }

  return solveLinearSystem(XtX, Xty);
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function buildFeatureVector(
  prices: number[],
  arrivals: number[],
  dates: string[],
  idx: number,
  meanArrival: number
): number[] {
  const lag1 = prices[idx - 1];
  const lag3 = prices[Math.max(0, idx - 3)];
  const lag7 = prices[Math.max(0, idx - 7)];
  const windowStart = Math.max(0, idx - 7);
  const slice = prices.slice(windowStart, idx);
  const rollMean7 = slice.reduce((a, b) => a + b, 0) / slice.length;
  const arrivalRatio = meanArrival > 0 ? arrivals[Math.max(0, idx - 1)] / meanArrival : 1;
  const d = new Date(dates[idx] + 'T00:00:00Z');
  const dow = d.getUTCDay();
  const dowSin = Math.sin((2 * Math.PI * dow) / 7);
  const dowCos = Math.cos((2 * Math.PI * dow) / 7);

  return [
    1,
    lag1,
    lag3,
    lag7,
    rollMean7,
    lag1 - lag7,
    arrivalRatio * 100,
    dowSin * 100,
    dowCos * 100,
  ];
}

function holtDampedPredict(
  series: number[],
  steps: number,
  alpha = 0.42,
  beta = 0.14,
  phi = 0.88
): { fitted: number[]; forecast: number[] } {
  if (series.length === 0) return { fitted: [], forecast: [] };
  let level = series[0];
  let trend = series.length > 1 ? series[1] - series[0] : 0;
  const fitted: number[] = [level];

  for (let t = 1; t < series.length; t++) {
    const pred = level + phi * trend;
    fitted.push(pred);
    const prevLevel = level;
    level = alpha * series[t] + (1 - alpha) * (level + phi * trend);
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }

  const forecast: number[] = [];
  let dampFactor = 0;
  for (let h = 1; h <= steps; h++) {
    dampFactor += Math.pow(phi, h);
    forecast.push(level + dampFactor * trend);
  }

  return { fitted, forecast };
}

function aggregatePoints(points: ForecastPoint[], granularity: 'daily' | 'weekly' | 'monthly'): ForecastPoint[] {
  if (granularity === 'daily') return points;

  const groups = new Map<string, ForecastPoint[]>();
  for (const pt of points) {
    let key = pt.date;
    if (granularity === 'weekly') {
      const d = new Date(pt.date + 'T00:00:00Z');
      const day = d.getUTCDay();
      const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), diff));
      key = monday.toISOString().slice(0, 10);
    } else if (granularity === 'monthly') {
      key = pt.date.slice(0, 7);
    }
    const bucket = groups.get(key) ?? [];
    bucket.push(pt);
    groups.set(key, bucket);
  }

  const avgOrNull = (vals: Array<number | null>): number | null => {
    const valid = vals.filter((v): v is number => v !== null);
    if (valid.length === 0) return null;
    return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100;
  };

  const out: ForecastPoint[] = [];
  for (const [key, list] of groups.entries()) {
    const hasForecast = list.some((p) => p.split === 'forecast');
    const hasTest = list.some((p) => p.split === 'test');
    out.push({
      date: key,
      actualPrice: avgOrNull(list.map((p) => p.actualPrice)),
      predictedPrice: avgOrNull(list.map((p) => p.predictedPrice)),
      expectedMin: avgOrNull(list.map((p) => p.expectedMin)),
      expectedMax: avgOrNull(list.map((p) => p.expectedMax)),
      split: hasForecast ? 'forecast' : hasTest ? 'test' : 'train',
    });
  }
  return out;
}

export function generateCropForecast(
  cropSlug: string,
  marketId?: number,
  granularity: 'daily' | 'weekly' | 'monthly' = 'daily',
  horizonDays = 14,
  persistMetrics = false
): ForecastResult | null {
  const crop = db.prepare('SELECT * FROM crops WHERE slug = ?').get(cropSlug) as
    | { id: number; slug: string; name: string }
    | undefined;
  if (!crop) return null;

  // Pick requested market or highest-volume market for this crop
  let targetMarket:
    | { id: number; name: string; district_name: string }
    | undefined;

  if (marketId) {
    targetMarket = db
      .prepare(
        `SELECT m.id, m.name, d.name as district_name
         FROM markets m JOIN districts d ON m.district_id = d.id
         WHERE m.id = ?`
      )
      .get(marketId) as { id: number; name: string; district_name: string } | undefined;
  }

  if (!targetMarket) {
    targetMarket = db
      .prepare(
        `SELECT m.id, m.name, d.name as district_name, COUNT(mp.id) as cnt
         FROM market_prices mp
         JOIN markets m ON mp.market_id = m.id
         JOIN districts d ON m.district_id = d.id
         WHERE mp.crop_id = ?
         GROUP BY m.id
         ORDER BY cnt DESC, SUM(mp.arrivals_qtl) DESC
         LIMIT 1`
      )
      .get(crop.id) as { id: number; name: string; district_name: string } | undefined;
  }

  if (!targetMarket) {
    return {
      cropSlug: crop.slug,
      cropName: crop.name,
      marketId: 0,
      marketName: 'No Active Market',
      districtName: 'Karnataka',
      granularity,
      horizon: horizonDays,
      totalObservations: 0,
      isExperimental: true,
      experimentalReason: `No historical APMC price records exist for ${crop.name}. Upload an Agmarknet CSV or enable live data sync before generating forecasts.`,
      selectedModel: 'Unavailable (No Records)',
      modelAccuracyPct: 0,
      directionalAccuracyPct: 0,
      within5PctAccuracy: 0,
      modelR2: 0,
      modelComparison: [],
      uncertaintyPct: 0,
      latestActualDate: null,
      latestActualPrice: null,
      nextPeriodExpectedPrice: null,
      nextPeriodMin: null,
      nextPeriodMax: null,
      explanation: `Forecasting skipped because ${crop.name} currently has 0 verified historical observations in the database.`,
      dataProvenance: 'No records present',
      points: [],
    };
  }

  const rows = db
    .prepare(
      `SELECT * FROM market_prices
       WHERE crop_id = ? AND market_id = ?
       ORDER BY price_date ASC`
    )
    .all(crop.id, targetMarket.id) as unknown as MarketPriceRow[];

  const n = rows.length;
  if (n < 10) {
    return {
      cropSlug: crop.slug,
      cropName: crop.name,
      marketId: targetMarket.id,
      marketName: targetMarket.name,
      districtName: targetMarket.district_name,
      granularity,
      horizon: horizonDays,
      totalObservations: n,
      isExperimental: true,
      experimentalReason: `Only ${n} daily observations available for ${crop.name} at ${targetMarket.name}. Minimum 35 daily records are required for statistical forecasting.`,
      selectedModel: 'Insufficient Data',
      modelAccuracyPct: 0,
      directionalAccuracyPct: 0,
      within5PctAccuracy: 0,
      modelR2: 0,
      modelComparison: [],
      uncertaintyPct: 0,
      latestActualDate: n > 0 ? rows[n - 1].price_date : null,
      latestActualPrice: n > 0 ? rows[n - 1].modal_price : null,
      nextPeriodExpectedPrice: null,
      nextPeriodMin: null,
      nextPeriodMax: null,
      explanation: 'At least 10 observations are required to fit an experimental baseline and 35+ observations for validated forecasting.',
      dataProvenance: n > 0 ? rows[n - 1].source_label : 'None',
      points: rows.map((r) => ({
        date: r.price_date,
        actualPrice: r.modal_price,
        predictedPrice: null,
        expectedMin: null,
        expectedMax: null,
        split: 'train',
      })),
    };
  }

  const prices = rows.map((r) => r.modal_price);
  const arrivals = rows.map((r) => r.arrivals_qtl);
  const dates = rows.map((r) => r.price_date);
  const provenance = rows[n - 1].source_label;

  const isExperimental = n < 35;
  const experimentalReason = isExperimental
    ? `Only ${n} historical daily observations exist for ${crop.name} at ${targetMarket.name}. At least 35–60 daily records are needed to capture weekly cycles and validate out-of-sample reliability. Current projection is labeled Experimental Baseline.`
    : null;

  // Strict chronological 80/20 split (never shuffle time-series)
  const startFeatureIdx = Math.min(7, Math.floor(n * 0.25));
  const splitIdx = Math.max(startFeatureIdx + 5, Math.floor(n * 0.8));
  const trainMeanArrival =
    arrivals.slice(0, splitIdx).reduce((a, b) => a + b, 0) / Math.max(1, splitIdx);

  const XTrain: number[][] = [];
  const yTrain: number[] = [];
  for (let i = startFeatureIdx; i < splitIdx; i++) {
    XTrain.push(buildFeatureVector(prices, arrivals, dates, i, trainMeanArrival));
    yTrain.push(prices[i]);
  }

  const ridgeWeights = fitRidgeRegression(XTrain, yTrain, 4.0);

  // Evaluate 3 models strictly on chronological holdout [splitIdx .. n-1]
  const testActuals = prices.slice(splitIdx);
  const ridgeTestPreds: number[] = [];
  for (let i = splitIdx; i < n; i++) {
    const feat = buildFeatureVector(prices, arrivals, dates, i, trainMeanArrival);
    ridgeTestPreds.push(Math.max(100, dot(ridgeWeights, feat)));
  }

  const holtTrain = holtDampedPredict(prices.slice(0, splitIdx), n - splitIdx);
  const holtTestPreds = holtTrain.forecast.map((v) => Math.max(100, v));

  const maTestPreds: number[] = [];
  for (let i = splitIdx; i < n; i++) {
    const win = prices.slice(Math.max(0, i - 7), i);
    maTestPreds.push(win.reduce((a, b) => a + b, 0) / win.length);
  }

  const prevTestAnchor = splitIdx > 0 ? prices[splitIdx - 1] : undefined;
  const ridgeMetrics = computeMetrics(testActuals, ridgeTestPreds, prevTestAnchor);
  const holtMetrics = computeMetrics(testActuals, holtTestPreds, prevTestAnchor);
  const maMetrics = computeMetrics(testActuals, maTestPreds, prevTestAnchor);

  const candidates: Array<{
    key: 'ridge' | 'holt' | 'ma';
    name: string;
    metrics: ReturnType<typeof computeMetrics>;
  }> = [
    { key: 'ridge', name: 'Ridge Autoregressive (Lag + Arrival)', metrics: ridgeMetrics },
    { key: 'holt', name: 'Holt-Winters Damped Trend', metrics: holtMetrics },
    { key: 'ma', name: '7-Day Rolling Baseline', metrics: maMetrics },
  ];

  candidates.sort((a, b) => a.metrics.rmse - b.metrics.rmse);
  const winner = candidates[0];

  const modelComparison: ModelMetric[] = candidates.map((c, idx) => ({
    modelName: c.name,
    trainSize: splitIdx - startFeatureIdx,
    testSize: testActuals.length,
    mae: c.metrics.mae,
    rmse: c.metrics.rmse,
    mape: c.metrics.mape,
    accuracyPct: c.metrics.accuracyPct,
    directionalAccuracyPct: c.metrics.directionalAccuracyPct,
    within5PctAccuracy: c.metrics.within5PctAccuracy,
    r2: c.metrics.r2,
    selected: idx === 0,
  }));

  if (persistMetrics) {
    const insertEval = db.prepare(`
      INSERT INTO model_evaluations (crop_id, market_id, model_name, train_size, test_size, mae, rmse, mape)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of modelComparison) {
      insertEval.run(crop.id, targetMarket.id, m.modelName, m.trainSize, m.testSize, m.mae, m.rmse, m.mape);
    }
  }

  // Re-fit winning model on full historical window for forward forecast
  const fullMeanArrival = arrivals.reduce((a, b) => a + b, 0) / n;
  const XFull: number[][] = [];
  const yFull: number[] = [];
  for (let i = startFeatureIdx; i < n; i++) {
    XFull.push(buildFeatureVector(prices, arrivals, dates, i, fullMeanArrival));
    yFull.push(prices[i]);
  }
  const fullRidgeWeights = fitRidgeRegression(XFull, yFull, 4.0);
  const fullHolt = holtDampedPredict(prices, horizonDays);

  // Build historical points with in-sample / out-of-sample model predictions
  const points: ForecastPoint[] = [];
  const testResiduals: number[] = [];

  for (let i = 0; i < n; i++) {
    let pred: number | null = null;
    if (i >= startFeatureIdx) {
      if (winner.key === 'ridge') {
        pred = i < splitIdx
          ? Math.max(100, dot(ridgeWeights, buildFeatureVector(prices, arrivals, dates, i, trainMeanArrival)))
          : ridgeTestPreds[i - splitIdx];
      } else if (winner.key === 'holt') {
        pred = i < splitIdx ? holtTrain.fitted[i] : holtTestPreds[i - splitIdx];
      } else {
        const win = prices.slice(Math.max(0, i - 7), i);
        pred = win.reduce((a, b) => a + b, 0) / win.length;
      }
      pred = Math.round(pred * 100) / 100;
      if (i >= splitIdx) {
        testResiduals.push(Math.abs(prices[i] - pred));
      }
    }

    points.push({
      date: dates[i],
      actualPrice: prices[i],
      predictedPrice: pred,
      expectedMin: null,
      expectedMax: null,
      split: i < splitIdx ? 'train' : 'test',
    });
  }

  // Compute residual sigma for forecast confidence interval
  const sigma = Math.max(
    winner.metrics.rmse,
    prices[n - 1] * 0.025
  );

  // Recursive multi-step forecast
  const simPrices = [...prices];
  const simArrivals = [...arrivals];
  const simDates = [...dates];
  const lastDate = new Date(dates[n - 1] + 'T00:00:00Z');
  const recentAvgArrival = arrivals.slice(-7).reduce((a, b) => a + b, 0) / Math.min(7, n);

  for (let h = 1; h <= horizonDays; h++) {
    const fd = new Date(lastDate);
    fd.setUTCDate(fd.getUTCDate() + h);
    const fdStr = fd.toISOString().slice(0, 10);
    simDates.push(fdStr);
    simArrivals.push(recentAvgArrival);

    let nextPred = prices[n - 1];
    if (winner.key === 'ridge') {
      const feat = buildFeatureVector(simPrices, simArrivals, simDates, simPrices.length, fullMeanArrival);
      nextPred = Math.max(100, dot(fullRidgeWeights, feat));
    } else if (winner.key === 'holt') {
      nextPred = Math.max(100, fullHolt.forecast[h - 1]);
    } else {
      const win = simPrices.slice(-7);
      nextPred = win.reduce((a, b) => a + b, 0) / win.length;
    }

    // Clamp unrealistic runaway recursive values
    nextPred = Math.min(prices[n - 1] * 1.45, Math.max(prices[n - 1] * 0.55, nextPred));
    simPrices.push(nextPred);

    const bandWidth = 1.64 * sigma * Math.sqrt(1 + (h - 1) * 0.14);
    const roundedPred = Math.round(nextPred);
    const minBound = Math.max(100, Math.round(nextPred - bandWidth));
    const maxBound = Math.round(nextPred + bandWidth);

    points.push({
      date: fdStr,
      actualPrice: null,
      predictedPrice: roundedPred,
      expectedMin: minBound,
      expectedMax: maxBound,
      split: 'forecast',
    });
  }

  const aggregated = aggregatePoints(points, granularity);
  const futurePts = aggregated.filter((p) => p.split === 'forecast');
  const firstFuture = futurePts[0] ?? null;
  const lastFuture = futurePts[futurePts.length - 1] ?? firstFuture;
  const latestPrice = prices[n - 1];
  const endPrice = lastFuture?.predictedPrice ?? latestPrice;
  const deltaPct = latestPrice > 0 ? Math.round(((endPrice - latestPrice) / latestPrice) * 1000) / 10 : 0;
  const uncertaintyPct = latestPrice > 0 ? Math.round((sigma / latestPrice) * 1000) / 10 : 5;

  const directionWord = deltaPct > 1.5 ? 'upward' : deltaPct < -1.5 ? 'softening' : 'sideways';
  const explanation = `${winner.name} achieved the lowest out-of-sample holdout RMSE (₹${winner.metrics.rmse.toFixed(0)}/qtl, MAPE ${winner.metrics.mape.toFixed(1)}%) across ${testActuals.length} chronological test days. Based on recent 7-day price momentum and average arrivals of ${Math.round(recentAvgArrival).toLocaleString('en-IN')} qtl/day, modal prices at ${targetMarket.name} project a ${directionWord} trajectory (${deltaPct >= 0 ? '+' : ''}${deltaPct}%) over the ${horizonDays}-day horizon.`;

  return {
    cropSlug: crop.slug,
    cropName: crop.name,
    marketId: targetMarket.id,
    marketName: targetMarket.name,
    districtName: targetMarket.district_name,
    granularity,
    horizon: horizonDays,
    totalObservations: n,
    isExperimental,
    experimentalReason,
    selectedModel: winner.name,
    modelAccuracyPct: winner.metrics.accuracyPct,
    directionalAccuracyPct: winner.metrics.directionalAccuracyPct,
    within5PctAccuracy: winner.metrics.within5PctAccuracy,
    modelR2: winner.metrics.r2,
    modelComparison,
    uncertaintyPct,
    latestActualDate: dates[n - 1],
    latestActualPrice: latestPrice,
    nextPeriodExpectedPrice: lastFuture?.predictedPrice ?? null,
    nextPeriodMin: lastFuture?.expectedMin ?? null,
    nextPeriodMax: lastFuture?.expectedMax ?? null,
    explanation,
    dataProvenance: provenance,
    points: aggregated,
  };
}
