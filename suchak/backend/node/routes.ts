import { Router } from 'express';
import { db } from './db.ts';
import { generateCropForecast } from './ml.ts';
import { computeSupplyDemandAnalysis, recommendBestMarkets, runWhatIfSimulation } from './analytics.ts';
import { askSuchakAssistant, synthesizeSuchakSpeech } from './gemini.ts';
import { getMandiWeatherForecast, WeatherApiError, WeatherQuotaError } from './weather.ts';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  const counts = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM crops) as crops,
         (SELECT COUNT(*) FROM markets) as markets,
         (SELECT COUNT(*) FROM market_prices) as price_records`
    )
    .get() as { crops: number; markets: number; price_records: number };

  res.json({
    status: 'ok',
    database: 'sqlite',
    counts,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    dataGovConfigured: Boolean(process.env.DATA_GOV_API_KEY),
  });
});

// SECTION 1: DASHBOARD
apiRouter.get('/dashboard', (_req, res) => {
  const totals = db
    .prepare(
      `SELECT
         (SELECT COUNT(DISTINCT crop_id) FROM market_prices) as cropsMonitored,
         (SELECT COUNT(*) FROM crops) as totalCatalogCrops,
         (SELECT COUNT(DISTINCT market_id) FROM market_prices) as marketsMonitored,
         (SELECT MAX(price_date) FROM market_prices) as latestDate,
         (SELECT COUNT(*) FROM market_prices) as totalRecords`
    )
    .get() as {
    cropsMonitored: number;
    totalCatalogCrops: number;
    marketsMonitored: number;
    latestDate: string;
    totalRecords: number;
  };

  const latestByCropMarket = db
    .prepare(
      `SELECT c.id as crop_id, c.slug, c.name as crop_name, c.kannada_name, c.category, c.image_url,
              m.id as market_id, m.name as market_name, d.name as district_name,
              mp.price_date, mp.min_price, mp.max_price, mp.modal_price, mp.arrivals_qtl,
              mp.source_type, mp.source_label
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       JOIN districts d ON m.district_id = d.id
       WHERE mp.price_date = (
         SELECT MAX(mp2.price_date) FROM market_prices mp2
         WHERE mp2.crop_id = mp.crop_id AND mp2.market_id = mp.market_id
       )
       ORDER BY mp.modal_price DESC`
    )
    .all() as Array<{
    crop_id: number;
    slug: string;
    crop_name: string;
    kannada_name: string;
    category: string;
    image_url: string;
    market_id: number;
    market_name: string;
    district_name: string;
    price_date: string;
    min_price: number;
    max_price: number;
    modal_price: number;
    arrivals_qtl: number;
    source_type: string;
    source_label: string;
  }>;

  const avgModalPrice =
    latestByCropMarket.length > 0
      ? Math.round(latestByCropMarket.reduce((s, r) => s + r.modal_price, 0) / latestByCropMarket.length)
      : 0;
  const highest = latestByCropMarket[0] ?? null;
  const lowest = latestByCropMarket[latestByCropMarket.length - 1] ?? null;

  // Crop-level movement (latest vs 7 days earlier)
  const cropMovers = db
    .prepare(
      `SELECT c.slug, c.name, c.category, c.image_url,
              AVG(CASE WHEN mp.price_date >= date((SELECT MAX(price_date) FROM market_prices), '-1 day') THEN mp.modal_price END) as current_avg,
              AVG(CASE WHEN mp.price_date BETWEEN date((SELECT MAX(price_date) FROM market_prices), '-8 days')
                                              AND date((SELECT MAX(price_date) FROM market_prices), '-6 days') THEN mp.modal_price END) as prev_avg,
              SUM(CASE WHEN mp.price_date >= date((SELECT MAX(price_date) FROM market_prices), '-1 day') THEN mp.arrivals_qtl ELSE 0 END) as recent_arrivals
       FROM crops c
       JOIN market_prices mp ON c.id = mp.crop_id
       GROUP BY c.id`
    )
    .all() as Array<{
    slug: string;
    name: string;
    category: string;
    image_url: string;
    current_avg: number | null;
    prev_avg: number | null;
    recent_arrivals: number;
  }>;

  const movements = cropMovers
    .filter((m) => m.current_avg !== null)
    .map((m) => {
      const curr = Math.round(m.current_avg ?? 0);
      const prev = Math.round(m.prev_avg ?? curr);
      const changePct = prev > 0 ? Math.round(((curr - prev) / prev) * 1000) / 10 : 0;
      return {
        slug: m.slug,
        name: m.name,
        category: m.category,
        imageUrl: m.image_url,
        currentModalAvg: curr,
        previousModalAvg: prev,
        changePct,
        recentArrivalsQtl: Math.round(m.recent_arrivals),
      };
    })
    .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));

  // 30-day market average index trend for dashboard chart (Vegetables vs Cereals)
  const trendSeries = db
    .prepare(
      `SELECT mp.price_date as date,
              ROUND(AVG(CASE WHEN c.slug = 'tomato' THEN mp.modal_price END)) as tomato,
              ROUND(AVG(CASE WHEN c.slug = 'onion' THEN mp.modal_price END)) as onion,
              ROUND(AVG(CASE WHEN c.slug = 'potato' THEN mp.modal_price END)) as potato,
              ROUND(AVG(CASE WHEN c.slug = 'maize' THEN mp.modal_price END)) as maize,
              ROUND(AVG(CASE WHEN c.slug = 'paddy' THEN mp.modal_price END)) as paddy,
              ROUND(SUM(mp.arrivals_qtl)) as total_arrivals
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       WHERE mp.price_date >= date((SELECT MAX(price_date) FROM market_prices), '-30 days')
       GROUP BY mp.price_date
       ORDER BY mp.price_date ASC`
    )
    .all();

  const { alerts } = computeSupplyDemandAnalysis();
  const priorityAlerts = alerts.filter((a) => a.riskLevel !== 'Low').slice(0, 5);

  const recentActivity = db
    .prepare(
      `SELECT mp.price_date, c.name as crop_name, c.slug as crop_slug, m.name as market_name,
              d.name as district_name, mp.modal_price, mp.min_price, mp.max_price, mp.arrivals_qtl, mp.source_type
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       JOIN districts d ON m.district_id = d.id
       ORDER BY mp.price_date DESC, mp.arrivals_qtl DESC
       LIMIT 10`
    )
    .all();

  const ingestionLogs = db
    .prepare('SELECT source_name, records_processed, records_inserted, status, notes, created_at FROM ingestion_logs ORDER BY id DESC LIMIT 3')
    .all();

  // Side-by-side modal price comparison across major APMC districts for each active crop
  const districtPriceRows = db
    .prepare(
      `SELECT c.slug as crop_slug, c.name as crop_name, c.category,
              d.id as district_id, d.name as district_name, d.region,
              m.id as market_id, m.name as market_name, m.apmc_code,
              mp.price_date, mp.min_price, mp.max_price, mp.modal_price, mp.arrivals_qtl,
              (
                SELECT mp_prev.modal_price
                FROM market_prices mp_prev
                WHERE mp_prev.crop_id = mp.crop_id
                  AND mp_prev.market_id = mp.market_id
                  AND mp_prev.price_date <= date(mp.price_date, '-7 days')
                ORDER BY mp_prev.price_date DESC
                LIMIT 1
              ) as prev_modal_price
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       JOIN districts d ON m.district_id = d.id
       WHERE mp.price_date = (
         SELECT MAX(mp2.price_date) FROM market_prices mp2
         WHERE mp2.crop_id = mp.crop_id AND mp2.market_id = mp.market_id
       )
       ORDER BY c.name ASC, mp.modal_price DESC`
    )
    .all() as Array<{
    crop_slug: string;
    crop_name: string;
    category: string;
    district_id: number;
    district_name: string;
    region: string;
    market_id: number;
    market_name: string;
    apmc_code: string;
    price_date: string;
    min_price: number;
    max_price: number;
    modal_price: number;
    arrivals_qtl: number;
    prev_modal_price: number | null;
  }>;

  const groupedByCrop = new Map<
    string,
    {
      cropSlug: string;
      cropName: string;
      category: string;
      rows: typeof districtPriceRows;
    }
  >();

  for (const row of districtPriceRows) {
    let entry = groupedByCrop.get(row.crop_slug);
    if (!entry) {
      entry = {
        cropSlug: row.crop_slug,
        cropName: row.crop_name,
        category: row.category,
        rows: [],
      };
      groupedByCrop.set(row.crop_slug, entry);
    }
    entry.rows.push(row);
  }

  const districtComparison = Array.from(groupedByCrop.values())
    .map((group) => {
      const modals = group.rows.map((r) => r.modal_price);
      const stateAvgModal =
        modals.length > 0 ? Math.round(modals.reduce((s, v) => s + v, 0) / modals.length) : 0;
      const maxModal = modals.length > 0 ? Math.max(...modals) : 0;
      const minModal = modals.length > 0 ? Math.min(...modals) : 0;
      const spreadAmount = Math.round(maxModal - minModal);
      const spreadPct = minModal > 0 ? Math.round((spreadAmount / minModal) * 1000) / 10 : 0;

      const districts = group.rows
        .map((r) => {
          const prev = r.prev_modal_price ?? r.modal_price;
          const change7dPct =
            prev > 0 ? Math.round(((r.modal_price - prev) / prev) * 1000) / 10 : 0;
          const deltaFromAvgAmount = Math.round(r.modal_price - stateAvgModal);
          const deltaFromAvgPct =
            stateAvgModal > 0
              ? Math.round(((r.modal_price - stateAvgModal) / stateAvgModal) * 1000) / 10
              : 0;
          return {
            districtId: r.district_id,
            districtName: r.district_name,
            region: r.region,
            marketId: r.market_id,
            marketName: r.market_name,
            apmcCode: r.apmc_code,
            latestDate: r.price_date,
            minPrice: Math.round(r.min_price),
            maxPrice: Math.round(r.max_price),
            modalPrice: Math.round(r.modal_price),
            prevModalPrice: Math.round(prev),
            change7dPct,
            deltaFromAvgAmount,
            deltaFromAvgPct,
            arrivalsQtl: Math.round(r.arrivals_qtl),
          };
        })
        .sort((a, b) => b.modalPrice - a.modalPrice);

      return {
        cropSlug: group.cropSlug,
        cropName: group.cropName,
        category: group.category,
        stateAvgModal,
        minModal: Math.round(minModal),
        maxModal: Math.round(maxModal),
        spreadAmount,
        spreadPct,
        districts,
      };
    })
    .sort((a, b) => b.districts.length - a.districts.length || b.spreadPct - a.spreadPct);

  res.json({
    kpis: {
      cropsMonitored: totals.cropsMonitored,
      totalCatalogCrops: totals.totalCatalogCrops,
      marketsMonitored: totals.marketsMonitored,
      totalRecords: totals.totalRecords,
      latestDate: totals.latestDate,
      avgModalPrice,
      highestCrop: highest
        ? { cropName: highest.crop_name, marketName: highest.market_name, modalPrice: highest.modal_price }
        : null,
      lowestCrop: lowest
        ? { cropName: lowest.crop_name, marketName: lowest.market_name, modalPrice: lowest.modal_price }
        : null,
    },
    movements,
    trendSeries,
    alerts: priorityAlerts,
    recentActivity,
    districtComparison,
    ingestionLogs,
    dataDisclaimer:
      'Default series use the Karnataka APMC Reference Benchmark dataset (tagged reference_benchmark). Import an Agmarknet CSV or configure DATA_GOV_API_KEY to ingest live records.',
  });
});

// SECTION 2: CROP SELECTION & MARKET EXPLORER
apiRouter.get('/crops', (_req, res) => {
  const crops = db
    .prepare(
      `SELECT c.*, COUNT(mp.id) as record_count,
              COUNT(DISTINCT mp.market_id) as active_markets,
              MAX(mp.price_date) as latest_date,
              ROUND(AVG(CASE WHEN mp.price_date = (SELECT MAX(mp2.price_date) FROM market_prices mp2 WHERE mp2.crop_id = c.id) THEN mp.modal_price END)) as latest_avg_modal
       FROM crops c
       LEFT JOIN market_prices mp ON c.id = mp.crop_id
       GROUP BY c.id
       ORDER BY record_count DESC, c.name ASC`
    )
    .all();

  const districts = db.prepare('SELECT * FROM districts ORDER BY name ASC').all();
  const markets = db
    .prepare(
      `SELECT m.*, d.name as district_name, d.region
       FROM markets m
       JOIN districts d ON m.district_id = d.id
       ORDER BY d.name ASC, m.name ASC`
    )
    .all();

  res.json({ crops, districts, markets });
});

apiRouter.get('/crops/:slug', (req, res) => {
  const { slug } = req.params;
  const districtId = req.query.districtId ? Number(req.query.districtId) : undefined;
  const marketId = req.query.marketId ? Number(req.query.marketId) : undefined;

  const crop = db.prepare('SELECT * FROM crops WHERE slug = ?').get(slug) as
    | { id: number; slug: string; name: string; kannada_name: string; category: string; unit: string; image_url: string; description: string }
    | undefined;

  if (!crop) {
    res.status(404).json({ error: 'Crop not found' });
    return;
  }

  // Latest prices across all markets for comparison
  let marketComparisonSql = `
    SELECT m.id as market_id, m.name as market_name, m.apmc_code, d.id as district_id, d.name as district_name,
           mp.price_date, mp.min_price, mp.max_price, mp.modal_price, mp.arrivals_qtl, mp.source_type, mp.source_label
    FROM market_prices mp
    JOIN markets m ON mp.market_id = m.id
    JOIN districts d ON m.district_id = d.id
    WHERE mp.crop_id = ?
      AND mp.price_date = (
        SELECT MAX(mp2.price_date) FROM market_prices mp2
        WHERE mp2.crop_id = mp.crop_id AND mp2.market_id = mp.market_id
      )
  `;
  const params: Array<string | number> = [crop.id];
  if (districtId) {
    marketComparisonSql += ' AND d.id = ?';
    params.push(districtId);
  }
  marketComparisonSql += ' ORDER BY mp.modal_price DESC';

  const marketComparison = db.prepare(marketComparisonSql).all(...params) as Array<{
    market_id: number;
    market_name: string;
    district_id: number;
    district_name: string;
    price_date: string;
    min_price: number;
    max_price: number;
    modal_price: number;
    arrivals_qtl: number;
    source_type: string;
    source_label: string;
  }>;

  const selectedMarketId = marketId || marketComparison[0]?.market_id;

  const history = selectedMarketId
    ? db
        .prepare(
          `SELECT price_date, min_price, max_price, modal_price, arrivals_qtl, source_type, source_label
           FROM market_prices
           WHERE crop_id = ? AND market_id = ?
           ORDER BY price_date ASC`
        )
        .all(crop.id, selectedMarketId)
    : [];

  res.json({
    crop,
    hasRecords: marketComparison.length > 0,
    selectedMarketId: selectedMarketId ?? null,
    marketComparison,
    history,
  });
});

// SECTION 3: PRICE FORECAST
apiRouter.get('/forecasts', (req, res) => {
  const crop = String(req.query.crop || 'tomato');
  const marketId = req.query.marketId ? Number(req.query.marketId) : undefined;
  const granularityRaw = String(req.query.granularity || 'daily');
  const granularity =
    granularityRaw === 'weekly' || granularityRaw === 'monthly' ? granularityRaw : 'daily';
  const horizon = Math.min(60, Math.max(7, Number(req.query.horizon) || 14));

  const result = generateCropForecast(crop, marketId, granularity, horizon, false);
  if (!result) {
    res.status(404).json({ error: `Unknown crop slug: ${crop}` });
    return;
  }
  res.json(result);
});

apiRouter.post('/forecasts/retrain', (req, res) => {
  const crop = String(req.body?.crop || 'tomato');
  const marketId = req.body?.marketId ? Number(req.body.marketId) : undefined;
  const granularity =
    req.body?.granularity === 'weekly' || req.body?.granularity === 'monthly'
      ? req.body.granularity
      : 'daily';
  const horizon = Math.min(60, Math.max(7, Number(req.body?.horizon) || 14));

  const result = generateCropForecast(crop, marketId, granularity, horizon, true);
  if (!result) {
    res.status(404).json({ error: `Unknown crop slug: ${crop}` });
    return;
  }
  res.json({ ...result, retrained: true });
});

apiRouter.get('/forecasts/export', (req, res) => {
  const crop = String(req.query.crop || 'tomato');
  const marketId = req.query.marketId ? Number(req.query.marketId) : undefined;
  const granularity =
    req.query.granularity === 'weekly' || req.query.granularity === 'monthly'
      ? req.query.granularity
      : 'daily';
  const horizon = Math.min(60, Math.max(7, Number(req.query.horizon) || 14));

  const result = generateCropForecast(crop, marketId, granularity, horizon, false);
  if (!result) {
    res.status(404).json({ error: 'Forecast not found' });
    return;
  }

  const header = 'date,split,actual_price_inr_qtl,predicted_price_inr_qtl,expected_min_inr_qtl,expected_max_inr_qtl,model,is_experimental\n';
  const rows = result.points
    .map(
      (p) =>
        `${p.date},${p.split},${p.actualPrice ?? ''},${p.predictedPrice ?? ''},${p.expectedMin ?? ''},${p.expectedMax ?? ''},"${result.selectedModel}",${result.isExperimental}`
    )
    .join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="suchak_forecast_${crop}_${granularity}.csv"`);
  res.send(header + rows);
});

// SECTION 4: SUPPLY-DEMAND ANALYSIS
apiRouter.get('/supply-demand', (req, res) => {
  const crop = req.query.crop ? String(req.query.crop) : 'all';
  const risk = req.query.risk ? String(req.query.risk) : 'all';
  const result = computeSupplyDemandAnalysis(crop, risk);

  // Also return 30-day arrival trends by market for selected crop (or tomato default)
  const chartSlug = crop !== 'all' ? crop : 'tomato';
  const arrivalTrend = db
    .prepare(
      `SELECT mp.price_date as date, m.name as market_name, mp.arrivals_qtl, mp.modal_price
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       WHERE c.slug = ?
         AND mp.price_date >= date((SELECT MAX(price_date) FROM market_prices), '-21 days')
       ORDER BY mp.price_date ASC`
    )
    .all(chartSlug);

  res.json({
    ...result,
    chartCropSlug: chartSlug,
    arrivalTrend,
  });
});

// SECTION 5: MARKET RECOMMENDATION
apiRouter.get('/recommendations', (req, res) => {
  const cropSlug = String(req.query.crop || 'tomato');
  const originDistrictId = req.query.originDistrictId ? Number(req.query.originDistrictId) : undefined;
  const quantityQtl = req.query.qty ? Number(req.query.qty) : 15;
  const transportRatePerKmQtl = req.query.transportRate ? Number(req.query.transportRate) : 3.5;
  const otherCostPerQtl = req.query.otherCost ? Number(req.query.otherCost) : 35;

  const result = recommendBestMarkets({
    cropSlug,
    originDistrictId,
    quantityQtl,
    transportRatePerKmQtl,
    otherCostPerQtl,
  });

  if (!result) {
    res.status(404).json({ error: 'Crop or origin district not found' });
    return;
  }
  res.json(result);
});

// SECTION 6: WHAT-IF SIMULATION
apiRouter.post('/simulate', (req, res) => {
  const cropSlug = String(req.body?.crop || 'tomato');
  const marketId = Number(req.body?.marketId);
  const arrivalDeltaPct = Number(req.body?.arrivalDeltaPct ?? 0);
  const demandDeltaPct = Number(req.body?.demandDeltaPct ?? 0);
  const periodDays = Number(req.body?.periodDays ?? 14);
  const quantityQtl = Number(req.body?.quantityQtl ?? 15);

  if (!marketId || Number.isNaN(marketId)) {
    res.status(400).json({ error: 'Valid marketId is required for simulation.' });
    return;
  }

  const result = runWhatIfSimulation({
    cropSlug,
    marketId,
    arrivalDeltaPct,
    demandDeltaPct,
    periodDays,
    quantityQtl,
  });

  if (!result) {
    res.status(404).json({ error: 'No historical baseline records exist for this crop and market combination.' });
    return;
  }
  res.json(result);
});

apiRouter.get('/simulations/recent', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*, c.name as crop_name, c.slug as crop_slug, m.name as market_name
       FROM simulation_scenarios s
       JOIN crops c ON s.crop_id = c.id
       JOIN markets m ON s.market_id = m.id
       ORDER BY s.id DESC
       LIMIT 8`
    )
    .all();
  res.json({ scenarios: rows });
});

// DATA INGESTION (CSV Upload & optional data.gov.in sync)
apiRouter.post('/data/import-csv', (req, res) => {
  const rows = req.body?.records;
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'Provide a non-empty array of records with cropSlug, marketCode, date, minPrice, maxPrice, modalPrice, arrivalsQtl.' });
    return;
  }

  const cropStmt = db.prepare('SELECT id FROM crops WHERE slug = ? OR LOWER(name) = LOWER(?)');
  const marketStmt = db.prepare('SELECT id FROM markets WHERE apmc_code = ? OR LOWER(name) = LOWER(?)');
  const upsertStmt = db.prepare(`
    INSERT INTO market_prices (crop_id, market_id, price_date, min_price, max_price, modal_price, arrivals_qtl, unit, source_type, source_label)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'INR/Quintal', 'csv_upload', 'User Uploaded Agmarknet / APMC CSV')
    ON CONFLICT(crop_id, market_id, price_date) DO UPDATE SET
      min_price = excluded.min_price,
      max_price = excluded.max_price,
      modal_price = excluded.modal_price,
      arrivals_qtl = excluded.arrivals_qtl,
      source_type = 'csv_upload',
      source_label = 'User Uploaded Agmarknet / APMC CSV'
  `);

  let inserted = 0;
  let skipped = 0;

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      const crop = cropStmt.get(String(r.cropSlug || r.crop || ''), String(r.crop || r.cropSlug || '')) as { id: number } | undefined;
      const market = marketStmt.get(String(r.marketCode || r.market || ''), String(r.market || r.marketCode || '')) as { id: number } | undefined;
      const dateStr = String(r.date || '').slice(0, 10);
      const modal = Number(r.modalPrice);
      const minP = Number(r.minPrice || modal);
      const maxP = Number(r.maxPrice || modal);
      const arrivals = Number(r.arrivalsQtl || 0);

      if (!crop || !market || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || Number.isNaN(modal) || modal <= 0) {
        skipped++;
        continue;
      }

      upsertStmt.run(crop.id, market.id, dateStr, minP, maxP, modal, Math.max(0, arrivals));
      inserted++;
    }

    db.prepare(
      'INSERT INTO ingestion_logs (source_name, records_processed, records_inserted, status, notes) VALUES (?, ?, ?, ?, ?)'
    ).run('Manual CSV Import', rows.length, inserted, 'completed', `Skipped ${skipped} unmatched rows`);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to import CSV rows' });
    return;
  }

  res.json({ processed: rows.length, inserted, skipped });
});

// SECTION 10: GEMINI AI CHATBOT
apiRouter.post('/chat', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  const language = req.body?.language === 'kn' || req.body?.language === 'hi' ? req.body.language : 'en';
  const history = Array.isArray(req.body?.history) ? req.body.history : [];

  if (!message) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  try {
    const result = await askSuchakAssistant({ message, language, history });
    res.json(result);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Gemini assistant failed.';
    res.status(502).json({ error: errMsg });
  }
});

apiRouter.post('/tts', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  const language = req.body?.language === 'kn' || req.body?.language === 'hi' ? req.body.language : 'en';

  if (!text) {
    res.status(400).json({ error: 'Text cannot be empty for speech synthesis.' });
    return;
  }

  try {
    const audio = await synthesizeSuchakSpeech({ text, language });
    res.json(audio);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Voice output synthesis failed.';
    res.status(502).json({ error: errMsg });
  }
});

// AUTHENTICATION & WORKSPACE SESSION
apiRouter.post('/auth/login', async (req, res) => {
  const { randomBytes } = await import('node:crypto');
  const identifier = String(req.body?.identifier || '').trim();
  const role = req.body?.role === 'analyst' ? 'analyst' : 'fpo';
  const authMethod = req.body?.authMethod === 'otp' ? 'otp' : 'password';
  const password = String(req.body?.password || '');
  const otp = String(req.body?.otp || '');
  const preferredLang =
    req.body?.language === 'kn' || req.body?.language === 'hi' ? req.body.language : 'en';

  if (!identifier) {
    res.status(400).json({ error: 'Please enter your email address or mobile number.' });
    return;
  }
  if (authMethod === 'password' && password.length < 4) {
    res.status(400).json({ error: 'Please enter a valid password (minimum 4 characters).' });
    return;
  }
  if (authMethod === 'otp' && !/^\d{6}$/.test(otp)) {
    res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
    return;
  }

  const displayName =
    role === 'analyst'
      ? identifier.includes('ananya')
        ? 'Ananya Rao'
        : identifier.split('@')[0] || 'Market Analyst'
      : identifier.includes('raghavendra')
      ? 'Raghavendra K'
      : identifier.split('@')[0] || 'Kalaburagi FPO';

  const organization = role === 'analyst' ? 'SUCHAK Market Analytics' : 'Kalaburagi Farmers FPO';
  const token = randomBytes(24).toString('hex');

  db.prepare(
    `INSERT INTO user_sessions (token, identifier, display_name, role, organization, preferred_lang)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(token, identifier, displayName, role, organization, preferredLang);

  res.json({
    token,
    user: {
      identifier,
      displayName,
      role,
      organization,
      preferredLang,
    },
  });
});

apiRouter.get('/auth/me', (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  const session = db
    .prepare(
      `SELECT identifier, display_name as displayName, role, organization, preferred_lang as preferredLang
       FROM user_sessions WHERE token = ?`
    )
    .get(token);

  if (!session) {
    res.status(401).json({ error: 'Session expired' });
    return;
  }
  res.json({ user: session });
});

apiRouter.get('/data/records', (req, res) => {
  const crop = req.query.crop ? String(req.query.crop) : 'all';
  const marketId = req.query.marketId ? Number(req.query.marketId) : undefined;
  const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 25));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (crop && crop !== 'all') {
    conditions.push('c.slug = ?');
    params.push(crop);
  }
  if (marketId && !Number.isNaN(marketId)) {
    conditions.push('m.id = ?');
    params.push(marketId);
  }
  if (search) {
    conditions.push(
      '(LOWER(c.name) LIKE ? OR LOWER(m.name) LIKE ? OR LOWER(d.name) LIKE ? OR LOWER(mp.source_type) LIKE ?)'
    );
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const records = db
    .prepare(
      `SELECT mp.id, mp.price_date, c.slug as crop_slug, c.name as crop_name, c.category,
              m.id as market_id, m.name as market_name, m.apmc_code, d.name as district_name,
              mp.min_price, mp.max_price, mp.modal_price, mp.arrivals_qtl, mp.unit,
              mp.source_type, mp.source_label
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       JOIN districts d ON m.district_id = d.id
       ${whereClause}
       ORDER BY mp.price_date DESC, mp.arrivals_qtl DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const countRow = db
    .prepare(
      `SELECT COUNT(*) as filteredCount
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       JOIN districts d ON m.district_id = d.id
       ${whereClause}`
    )
    .get(...params) as { filteredCount: number };

  const summary = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM market_prices) as totalRecords,
         (SELECT COUNT(DISTINCT m.district_id) FROM market_prices mp JOIN markets m ON mp.market_id = m.id) as activeDistricts,
         (SELECT COUNT(*) FROM districts) as totalDistricts,
         (SELECT MIN(price_date) FROM market_prices) as minDate,
         (SELECT MAX(price_date) FROM market_prices) as maxDate`
    )
    .get() as {
    totalRecords: number;
    activeDistricts: number;
    totalDistricts: number;
    minDate: string | null;
    maxDate: string | null;
  };

  res.json({
    records,
    filteredCount: countRow.filteredCount,
    summary,
  });
});

apiRouter.get('/data/export', (req, res) => {
  const crop = req.query.crop ? String(req.query.crop) : 'all';
  const marketId = req.query.marketId ? Number(req.query.marketId) : undefined;
  const conditions: string[] = [];
  const params: Array<string | number> = [];
  if (crop && crop !== 'all') {
    conditions.push('c.slug = ?');
    params.push(crop);
  }
  if (marketId && !Number.isNaN(marketId)) {
    conditions.push('m.id = ?');
    params.push(marketId);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT mp.price_date, d.name as district_name, m.name as market_name, m.apmc_code,
              c.name as crop_name, c.category, mp.min_price, mp.max_price, mp.modal_price,
              mp.arrivals_qtl, mp.unit, mp.source_type
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       JOIN districts d ON m.district_id = d.id
       ${whereClause}
       ORDER BY mp.price_date DESC, c.name ASC
       LIMIT 1000`
    )
    .all(...params) as Array<{
    price_date: string;
    district_name: string;
    market_name: string;
    apmc_code: string;
    crop_name: string;
    category: string;
    min_price: number;
    max_price: number;
    modal_price: number;
    arrivals_qtl: number;
    unit: string;
    source_type: string;
  }>;

  const header = 'date,district,market,apmc_code,crop,category,min_price,max_price,modal_price,arrivals_qtl,unit,source_type\n';
  const body = rows
    .map(
      (r) =>
        `${r.price_date},"${r.district_name}","${r.market_name}",${r.apmc_code},"${r.crop_name}","${r.category}",${r.min_price},${r.max_price},${r.modal_price},${r.arrivals_qtl},${r.unit},${r.source_type}`
    )
    .join('\n');

  const csvContent = header + body;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="suchak_apmc_records_${crop}.csv"`);
  res.send(csvContent);
});

apiRouter.get('/models/overview', (_req, res) => {
  const slugs = ['tomato', 'onion', 'potato', 'maize', 'paddy', 'chilli', 'ragi'];
  const benchmarks = slugs
    .map((slug) => generateCropForecast(slug, undefined, 'daily', 14, false))
    .filter((f): f is NonNullable<typeof f> => Boolean(f && f.modelComparison.length > 0))
    .map((f) => {
      const winner = f.modelComparison.find((m) => m.selected) ?? f.modelComparison[0];
      return {
        cropSlug: f.cropSlug,
        cropName: f.cropName,
        marketId: f.marketId,
        marketName: f.marketName,
        districtName: f.districtName,
        totalObservations: f.totalObservations,
        isExperimental: f.isExperimental,
        selectedModel: f.selectedModel,
        mae: winner.mae,
        rmse: winner.rmse,
        mape: winner.mape,
        accuracyPct: winner.accuracyPct,
        directionalAccuracyPct: winner.directionalAccuracyPct,
        within5PctAccuracy: winner.within5PctAccuracy,
        r2: winner.r2,
        trainSize: winner.trainSize,
        testSize: winner.testSize,
      };
    });

  const recentLogs = db
    .prepare(
      `SELECT me.id, c.name as crop_name, m.name as market_name, me.model_name,
              me.train_size, me.test_size, me.mae, me.rmse, me.mape, me.evaluated_at
       FROM model_evaluations me
       JOIN crops c ON me.crop_id = c.id
       JOIN markets m ON me.market_id = m.id
       ORDER BY me.id DESC
       LIMIT 12`
    )
    .all();

  const totalRows = (
    db.prepare('SELECT COUNT(*) as cnt FROM market_prices').get() as { cnt: number }
  ).cnt;

  res.json({
    totalObservations: totalRows,
    benchmarks,
    recentLogs,
  });
});

apiRouter.post('/auth/logout', (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token) {
    db.prepare('DELETE FROM user_sessions WHERE token = ?').run(token);
  }
  res.json({ ok: true });
});

interface TrustProfileRow {
  identifier: string;
  display_name: string;
  role: string;
  organization: string;
  apmc_kyc_score: number;
  reporting_score: number;
  reliability_score: number;
  community_score: number;
  endorsements_count: number;
  verified_batches: number;
  on_time_rate_pct: number;
  public_handle: string;
  updated_at: string;
}

function getUserFromAuthOrFallback(req: { headers: Record<string, unknown>; query?: Record<string, unknown> }) {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token) {
    const session = db
      .prepare(
        `SELECT identifier, display_name as displayName, role, organization
         FROM user_sessions WHERE token = ?`
      )
      .get(token) as
      | { identifier: string; displayName: string; role: 'fpo' | 'analyst'; organization: string }
      | undefined;
    if (session) return session;
  }
  const fallbackId = String(req.query?.identifier || '').trim() || 'raghavendra.k@kalaburagi-fpo.in';
  const isAnalyst = fallbackId.includes('ananya') || fallbackId.includes('analyst');
  return {
    identifier: fallbackId,
    displayName: isAnalyst ? 'Ananya Rao' : 'Raghavendra K',
    role: (isAnalyst ? 'analyst' : 'fpo') as 'fpo' | 'analyst',
    organization: isAnalyst ? 'SUCHAK Market Analytics' : 'Kalaburagi Farmers FPO',
  };
}

function ensureTrustProfile(user: {
  identifier: string;
  displayName: string;
  role: 'fpo' | 'analyst';
  organization: string;
}): TrustProfileRow {
  const existing = db
    .prepare('SELECT * FROM user_trust_profiles WHERE identifier = ?')
    .get(user.identifier) as unknown as TrustProfileRow | undefined;

  if (existing) {
    return existing;
  }

  const isAnalyst = user.role === 'analyst';
  const seedHash = [...user.identifier].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const kyc = user.identifier.includes('ananya')
    ? 96
    : user.identifier.includes('raghavendra')
    ? 94
    : 84 + (seedHash % 10);
  const reporting = user.identifier.includes('ananya')
    ? 95
    : user.identifier.includes('raghavendra')
    ? 89
    : 80 + (seedHash % 12);
  const reliability = user.identifier.includes('ananya')
    ? 93
    : user.identifier.includes('raghavendra')
    ? 92
    : 82 + ((seedHash >> 1) % 11);
  const community = user.identifier.includes('ananya')
    ? 90
    : user.identifier.includes('raghavendra')
    ? 88
    : 78 + ((seedHash >> 2) % 12);
  const endorsements = user.identifier.includes('ananya')
    ? 24
    : user.identifier.includes('raghavendra')
    ? 19
    : 8 + (seedHash % 11);
  const batches = user.identifier.includes('ananya')
    ? 61
    : user.identifier.includes('raghavendra')
    ? 42
    : 14 + (seedHash % 20);
  const onTime = isAnalyst ? 98.1 : 96.8;
  const cleanHandle =
    '@' +
    user.identifier
      .split('@')[0]
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);

  db.prepare(
    `INSERT INTO user_trust_profiles (
       identifier, display_name, role, organization,
       apmc_kyc_score, reporting_score, reliability_score, community_score,
       endorsements_count, verified_batches, on_time_rate_pct, public_handle
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    user.identifier,
    user.displayName,
    user.role,
    user.organization,
    kyc,
    reporting,
    reliability,
    community,
    endorsements,
    batches,
    onTime,
    cleanHandle || '@suchak-partner'
  );

  return db
    .prepare('SELECT * FROM user_trust_profiles WHERE identifier = ?')
    .get(user.identifier) as unknown as TrustProfileRow;
}

function buildTrustResponse(row: TrustProfileRow) {
  const csvUploads = (
    db
      .prepare("SELECT COUNT(*) as cnt FROM ingestion_logs WHERE source_name LIKE '%CSV%'")
      .get() as { cnt: number }
  ).cnt;
  const simulations = (
    db.prepare('SELECT COUNT(*) as cnt FROM simulation_scenarios').get() as { cnt: number }
  ).cnt;

  const activityBonus = Math.min(4, Math.floor((csvUploads + simulations) / 2));
  const reportingScore = Math.min(99, row.reporting_score + Math.min(3, csvUploads));
  const reliabilityScore = Math.min(99, row.reliability_score);
  const overallScore = Math.min(
    99,
    Math.round(
      row.apmc_kyc_score * 0.28 +
        reportingScore * 0.27 +
        reliabilityScore * 0.25 +
        row.community_score * 0.2 +
        activityBonus * 0.5
    )
  );

  const tierKey =
    overallScore >= 90 ? 'gold' : overallScore >= 80 ? 'trusted' : 'verified';
  const percentile =
    overallScore >= 93 ? 5 : overallScore >= 90 ? 8 : overallScore >= 85 ? 14 : 24;

  return {
    identifier: row.identifier,
    displayName: row.display_name,
    role: row.role as 'fpo' | 'analyst',
    organization: row.organization,
    publicHandle: row.public_handle,
    overallScore,
    tierKey,
    percentile,
    endorsementsCount: row.endorsements_count,
    verifiedBatches: row.verified_batches + csvUploads,
    onTimeRatePct: row.on_time_rate_pct,
    updatedAt: row.updated_at,
    pillars: [
      { key: 'kyc', score: row.apmc_kyc_score, weightPct: 28 },
      { key: 'reporting', score: reportingScore, weightPct: 27 },
      { key: 'reliability', score: reliabilityScore, weightPct: 25 },
      { key: 'community', score: row.community_score, weightPct: 20 },
    ],
  };
}

apiRouter.get('/trust-score', (req, res) => {
  const user = getUserFromAuthOrFallback(req as { headers: Record<string, unknown>; query?: Record<string, unknown> });
  const row = ensureTrustProfile(user);
  res.json(buildTrustResponse(row));
});

apiRouter.post('/trust-score/endorse', (req, res) => {
  const user = getUserFromAuthOrFallback(req as { headers: Record<string, unknown>; query?: Record<string, unknown> });
  const beforeRow = ensureTrustProfile(user);
  const beforeScore = buildTrustResponse(beforeRow).overallScore;

  const nextCommunity = Math.min(99, beforeRow.community_score + 2);
  const nextReliability = Math.min(99, beforeRow.reliability_score + 1);
  const nextEndorsements = beforeRow.endorsements_count + 1;

  db.prepare(
    `UPDATE user_trust_profiles
     SET community_score = ?, reliability_score = ?, endorsements_count = ?, updated_at = datetime('now')
     WHERE identifier = ?`
  ).run(nextCommunity, nextReliability, nextEndorsements, beforeRow.identifier);

  const updatedRow = db
    .prepare('SELECT * FROM user_trust_profiles WHERE identifier = ?')
    .get(beforeRow.identifier) as unknown as TrustProfileRow;
  const payload = buildTrustResponse(updatedRow);
  const delta = Math.max(0, payload.overallScore - beforeScore);

  res.json({ ...payload, delta });
});

apiRouter.get('/weather', async (req, res) => {
  const rawMarketId = req.query.marketId ? Number(req.query.marketId) : undefined;
  const marketId =
    rawMarketId !== undefined && Number.isFinite(rawMarketId) && rawMarketId > 0
      ? rawMarketId
      : undefined;
  const rawLang = String(req.query.lang || 'en').toLowerCase();
  const lang = rawLang === 'kn' || rawLang === 'hi' ? rawLang : 'en';

  try {
    const weather = await getMandiWeatherForecast({ marketId, lang });
    res.json(weather);
  } catch (err) {
    if (err instanceof WeatherQuotaError) {
      res.status(429).json({
        error: err.message,
        status: 'RESOURCE_EXHAUSTED',
        quotaExceeded: true,
      });
      return;
    }
    if (err instanceof WeatherApiError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to load APMC weather forecast.',
    });
  }
});
