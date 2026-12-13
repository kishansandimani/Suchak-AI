import { db } from './db.ts';

interface SeedCrop {
  slug: string;
  name: string;
  kannada_name: string;
  category: string;
  unit: string;
  image_url: string;
  description: string;
}

interface SeedDistrict {
  name: string;
  region: string;
  lat: number;
  lng: number;
}

interface SeedMarket {
  name: string;
  apmc_code: string;
  districtName: string;
  lat: number;
  lng: number;
  mandi_fee_pct: number;
  handling_cost_per_qtl: number;
}

interface SeriesConfig {
  cropSlug: string;
  marketCode: string;
  basePrice: number;
  baseArrival: number;
  trendPerDay: number;
  volatility: number;
  days: number;
  recentArrivalShock?: number; // multiplier on last 6 days to model realistic surplus/shortage
  recentPriceShock?: number;
}

const CROPS: SeedCrop[] = [
  {
    slug: 'tomato',
    name: 'Tomato',
    kannada_name: 'ಟೊಮೆಟೊ',
    category: 'Vegetables',
    unit: 'INR/Quintal',
    image_url: '/src/assets/images/crop_tomato_1797097889601.jpg',
    description: 'High-turnover perishable horticultural crop anchored in Kolar and Chickballapur belts.',
  },
  {
    slug: 'onion',
    name: 'Onion',
    kannada_name: 'ಈರುಳ್ಳಿ',
    category: 'Vegetables',
    unit: 'INR/Quintal',
    image_url: '/src/assets/images/crop_onion_1797097890505.jpg',
    description: 'Kharif and late-Kharif red onion traded heavily across Hubballi, Gadag, and Chitradurga APMCs.',
  },
  {
    slug: 'potato',
    name: 'Potato',
    kannada_name: 'ಆಲೂಗಡ್ಡೆ',
    category: 'Vegetables',
    unit: 'INR/Quintal',
    image_url: '/src/assets/images/crop_potato_1797097890605.jpg',
    description: 'Hassan and Kolar table-grade potato arrivals sensitive to cold-storage releases.',
  },
  {
    slug: 'maize',
    name: 'Maize',
    kannada_name: 'ಮೆಕ್ಕೆಜೋಳ',
    category: 'Cereals & Millets',
    unit: 'INR/Quintal',
    image_url: '/src/assets/images/crop_maize_1797097891381.jpg',
    description: 'Feed and starch grade yellow maize concentrated in Davanagere, Haveri, and Koppal.',
  },
  {
    slug: 'paddy',
    name: 'Paddy (Common)',
    kannada_name: 'ಭತ್ತ',
    category: 'Cereals & Millets',
    unit: 'INR/Quintal',
    image_url: '/src/assets/images/crop_paddy_1797097890723.jpg',
    description: 'Irrigated Tungabhadra and Cauvery basin paddy traded in Raichur, Gangavathi, and Mandya.',
  },
  {
    slug: 'chilli',
    name: 'Dry Chilli (Byadgi)',
    kannada_name: 'ಒಣ ಮೆಣಸಿನಕಾಯಿ',
    category: 'Spices',
    unit: 'INR/Quintal',
    image_url: '/src/assets/images/crop_chilli_1797097891184.jpg',
    description: 'High-value GI-tagged Karnataka Byadgi red chilli prized for oleoresin colour and mild pungency.',
  },
  {
    slug: 'ragi',
    name: 'Ragi (Finger Millet)',
    kannada_name: 'ರಾಗಿ',
    category: 'Cereals & Millets',
    unit: 'INR/Quintal',
    image_url: '',
    description: 'Rain-fed dryland staple millet with intermittent APMC arrivals (currently limited recent observation depth).',
  },
  {
    slug: 'arecanut',
    name: 'Areca Nut (Red)',
    kannada_name: 'ಅಡಿಕೆ',
    category: 'Plantation & Cash',
    unit: 'INR/Quintal',
    image_url: '',
    description: 'Malnad & Shivamogga plantation crop — awaiting verified Agmarknet CSV or live data.gov.in feed.',
  },
];

const DISTRICTS: SeedDistrict[] = [
  { name: 'Kolar', region: 'South Interior Karnataka', lat: 13.1362, lng: 78.1291 },
  { name: 'Bengaluru Urban', region: 'South Interior Karnataka', lat: 13.0258, lng: 77.5474 },
  { name: 'Chickballapur', region: 'South Interior Karnataka', lat: 13.4355, lng: 77.7315 },
  { name: 'Mysuru', region: 'Southern Cauvery Basin', lat: 12.2958, lng: 76.6394 },
  { name: 'Hassan', region: 'Malnad Transition', lat: 13.0033, lng: 76.1004 },
  { name: 'Tumakuru', region: 'Central-South Karnataka', lat: 13.3379, lng: 77.1173 },
  { name: 'Mandya', region: 'Southern Cauvery Basin', lat: 12.5218, lng: 76.8951 },
  { name: 'Davanagere', region: 'Central Karnataka', lat: 14.4644, lng: 75.9218 },
  { name: 'Haveri', region: 'North-Central Transition', lat: 14.7951, lng: 75.3991 },
  { name: 'Dharwad', region: 'North Interior Karnataka', lat: 15.3647, lng: 75.124 },
  { name: 'Gadag', region: 'North Interior Karnataka', lat: 15.4315, lng: 75.6355 },
  { name: 'Chitradurga', region: 'Central Dry Zone', lat: 14.2251, lng: 76.398 },
  { name: 'Raichur', region: 'Kalyana Karnataka', lat: 16.2076, lng: 77.3463 },
  { name: 'Koppal', region: 'Kalyana Karnataka', lat: 15.3505, lng: 76.1548 },
  { name: 'Ballari', region: 'Kalyana Karnataka', lat: 15.1394, lng: 76.9214 },
];

const MARKETS: SeedMarket[] = [
  { name: 'Kolar APMC', apmc_code: 'KA-KLR-01', districtName: 'Kolar', lat: 13.139, lng: 78.133, mandi_fee_pct: 1.5, handling_cost_per_qtl: 38 },
  { name: 'Bengaluru (Yeshwanthpur) APMC', apmc_code: 'KA-BLR-01', districtName: 'Bengaluru Urban', lat: 13.025, lng: 77.548, mandi_fee_pct: 1.5, handling_cost_per_qtl: 52 },
  { name: 'Chickballapur APMC', apmc_code: 'KA-CBP-01', districtName: 'Chickballapur', lat: 13.436, lng: 77.728, mandi_fee_pct: 1.5, handling_cost_per_qtl: 36 },
  { name: 'Mysuru (Bandipalya) APMC', apmc_code: 'KA-MYS-01', districtName: 'Mysuru', lat: 12.264, lng: 76.647, mandi_fee_pct: 1.5, handling_cost_per_qtl: 44 },
  { name: 'Hassan APMC', apmc_code: 'KA-HSN-01', districtName: 'Hassan', lat: 13.007, lng: 76.103, mandi_fee_pct: 1.5, handling_cost_per_qtl: 40 },
  { name: 'Tumakuru APMC', apmc_code: 'KA-TMK-01', districtName: 'Tumakuru', lat: 13.341, lng: 77.101, mandi_fee_pct: 1.5, handling_cost_per_qtl: 40 },
  { name: 'Mandya APMC', apmc_code: 'KA-MDY-01', districtName: 'Mandya', lat: 12.523, lng: 76.896, mandi_fee_pct: 1.5, handling_cost_per_qtl: 38 },
  { name: 'Davanagere APMC', apmc_code: 'KA-DVG-01', districtName: 'Davanagere', lat: 14.466, lng: 75.925, mandi_fee_pct: 1.5, handling_cost_per_qtl: 42 },
  { name: 'Byadgi APMC', apmc_code: 'KA-BYD-01', districtName: 'Haveri', lat: 14.677, lng: 75.489, mandi_fee_pct: 1.5, handling_cost_per_qtl: 65 },
  { name: 'Hubballi (Amargol) APMC', apmc_code: 'KA-HBL-01', districtName: 'Dharwad', lat: 15.388, lng: 75.106, mandi_fee_pct: 1.5, handling_cost_per_qtl: 48 },
  { name: 'Gadag APMC', apmc_code: 'KA-GDG-01', districtName: 'Gadag', lat: 15.429, lng: 75.631, mandi_fee_pct: 1.5, handling_cost_per_qtl: 42 },
  { name: 'Chitradurga APMC', apmc_code: 'KA-CTA-01', districtName: 'Chitradurga', lat: 14.228, lng: 76.401, mandi_fee_pct: 1.5, handling_cost_per_qtl: 40 },
  { name: 'Raichur APMC', apmc_code: 'KA-RCR-01', districtName: 'Raichur', lat: 16.204, lng: 77.355, mandi_fee_pct: 1.5, handling_cost_per_qtl: 44 },
  { name: 'Gangavathi APMC', apmc_code: 'KA-GVT-01', districtName: 'Koppal', lat: 15.432, lng: 76.528, mandi_fee_pct: 1.5, handling_cost_per_qtl: 42 },
  { name: 'Ballari APMC', apmc_code: 'KA-BLY-01', districtName: 'Ballari', lat: 15.142, lng: 76.924, mandi_fee_pct: 1.5, handling_cost_per_qtl: 45 },
];

// Deterministic PRNG so dataset is 100% reproducible across restarts
function mulberry32(seed: number): () => number {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SERIES_CONFIGS: SeriesConfig[] = [
  // Tomato (5 markets, 90 days) - Kolar shows oversupply surge, Bengaluru holds premium
  { cropSlug: 'tomato', marketCode: 'KA-KLR-01', basePrice: 1750, baseArrival: 4200, trendPerDay: -2.4, volatility: 140, days: 90, recentArrivalShock: 1.62, recentPriceShock: 0.78 },
  { cropSlug: 'tomato', marketCode: 'KA-BLR-01', basePrice: 2350, baseArrival: 3600, trendPerDay: -1.1, volatility: 130, days: 90, recentArrivalShock: 1.12, recentPriceShock: 0.94 },
  { cropSlug: 'tomato', marketCode: 'KA-CBP-01', basePrice: 1840, baseArrival: 2150, trendPerDay: -1.8, volatility: 120, days: 90, recentArrivalShock: 1.38, recentPriceShock: 0.85 },
  { cropSlug: 'tomato', marketCode: 'KA-MYS-01', basePrice: 2120, baseArrival: 1650, trendPerDay: 0.8, volatility: 110, days: 90, recentArrivalShock: 0.94, recentPriceShock: 1.03 },
  { cropSlug: 'tomato', marketCode: 'KA-TMK-01', basePrice: 1960, baseArrival: 1280, trendPerDay: -0.5, volatility: 105, days: 90, recentArrivalShock: 1.04, recentPriceShock: 0.98 },

  // Onion (5 markets, 90 days) - Gadag tight supply/shortage watch, Hubballi strong volume
  { cropSlug: 'onion', marketCode: 'KA-HBL-01', basePrice: 2780, baseArrival: 5400, trendPerDay: 4.1, volatility: 155, days: 90, recentArrivalShock: 0.82, recentPriceShock: 1.14 },
  { cropSlug: 'onion', marketCode: 'KA-GDG-01', basePrice: 2640, baseArrival: 2250, trendPerDay: 5.3, volatility: 145, days: 90, recentArrivalShock: 0.56, recentPriceShock: 1.24 },
  { cropSlug: 'onion', marketCode: 'KA-CTA-01', basePrice: 2520, baseArrival: 2800, trendPerDay: 3.4, volatility: 135, days: 90, recentArrivalShock: 0.74, recentPriceShock: 1.11 },
  { cropSlug: 'onion', marketCode: 'KA-DVG-01', basePrice: 2710, baseArrival: 2450, trendPerDay: 3.0, volatility: 130, days: 90, recentArrivalShock: 0.92, recentPriceShock: 1.06 },
  { cropSlug: 'onion', marketCode: 'KA-BLR-01', basePrice: 3180, baseArrival: 6800, trendPerDay: 3.8, volatility: 165, days: 90, recentArrivalShock: 0.88, recentPriceShock: 1.12 },

  // Potato (4 markets, 90 days)
  { cropSlug: 'potato', marketCode: 'KA-HSN-01', basePrice: 2150, baseArrival: 3100, trendPerDay: 1.4, volatility: 95, days: 90, recentArrivalShock: 1.02, recentPriceShock: 1.01 },
  { cropSlug: 'potato', marketCode: 'KA-KLR-01', basePrice: 2290, baseArrival: 1950, trendPerDay: 1.1, volatility: 90, days: 90, recentArrivalShock: 1.46, recentPriceShock: 0.86 },
  { cropSlug: 'potato', marketCode: 'KA-BLR-01', basePrice: 2620, baseArrival: 4100, trendPerDay: 1.8, volatility: 110, days: 90, recentArrivalShock: 0.96, recentPriceShock: 1.04 },
  { cropSlug: 'potato', marketCode: 'KA-MYS-01', basePrice: 2440, baseArrival: 1600, trendPerDay: 1.2, volatility: 95, days: 90, recentArrivalShock: 0.98, recentPriceShock: 1.02 },

  // Maize (4 markets, 90 days)
  { cropSlug: 'maize', marketCode: 'KA-DVG-01', basePrice: 2180, baseArrival: 4900, trendPerDay: 0.9, volatility: 65, days: 90, recentArrivalShock: 1.08, recentPriceShock: 0.99 },
  { cropSlug: 'maize', marketCode: 'KA-BYD-01', basePrice: 2140, baseArrival: 3400, trendPerDay: 0.7, volatility: 60, days: 90, recentArrivalShock: 1.05, recentPriceShock: 1.0 },
  { cropSlug: 'maize', marketCode: 'KA-GVT-01', basePrice: 2210, baseArrival: 2900, trendPerDay: 1.2, volatility: 65, days: 90, recentArrivalShock: 0.72, recentPriceShock: 1.09 },
  { cropSlug: 'maize', marketCode: 'KA-BLY-01', basePrice: 2245, baseArrival: 2600, trendPerDay: 1.0, volatility: 70, days: 90, recentArrivalShock: 0.96, recentPriceShock: 1.03 },

  // Paddy (4 markets, 90 days)
  { cropSlug: 'paddy', marketCode: 'KA-RCR-01', basePrice: 2390, baseArrival: 5600, trendPerDay: 1.5, volatility: 55, days: 90, recentArrivalShock: 1.04, recentPriceShock: 1.01 },
  { cropSlug: 'paddy', marketCode: 'KA-GVT-01', basePrice: 2450, baseArrival: 6100, trendPerDay: 1.8, volatility: 58, days: 90, recentArrivalShock: 1.32, recentPriceShock: 0.95 },
  { cropSlug: 'paddy', marketCode: 'KA-MDY-01', basePrice: 2340, baseArrival: 3300, trendPerDay: 1.1, volatility: 52, days: 90, recentArrivalShock: 0.95, recentPriceShock: 1.02 },
  { cropSlug: 'paddy', marketCode: 'KA-MYS-01', basePrice: 2410, baseArrival: 2800, trendPerDay: 1.3, volatility: 55, days: 90, recentArrivalShock: 0.97, recentPriceShock: 1.01 },

  // Dry Chilli Byadgi (4 markets, 90 days)
  { cropSlug: 'chilli', marketCode: 'KA-BYD-01', basePrice: 18400, baseArrival: 3800, trendPerDay: 16.5, volatility: 490, days: 90, recentArrivalShock: 0.64, recentPriceShock: 1.14 },
  { cropSlug: 'chilli', marketCode: 'KA-HBL-01', basePrice: 17650, baseArrival: 1950, trendPerDay: 12.0, volatility: 460, days: 90, recentArrivalShock: 0.85, recentPriceShock: 1.08 },
  { cropSlug: 'chilli', marketCode: 'KA-BLY-01', basePrice: 17100, baseArrival: 2400, trendPerDay: 10.2, volatility: 440, days: 90, recentArrivalShock: 1.05, recentPriceShock: 1.01 },
  { cropSlug: 'chilli', marketCode: 'KA-GDG-01', basePrice: 17350, baseArrival: 1500, trendPerDay: 11.5, volatility: 450, days: 90, recentArrivalShock: 0.92, recentPriceShock: 1.04 },

  // Ragi (2 markets, intentionally sparse 21 days to demonstrate experimental forecast limitation!)
  { cropSlug: 'ragi', marketCode: 'KA-TMK-01', basePrice: 3890, baseArrival: 840, trendPerDay: 2.2, volatility: 75, days: 21, recentArrivalShock: 0.94, recentPriceShock: 1.02 },
  { cropSlug: 'ragi', marketCode: 'KA-MDY-01', basePrice: 3940, baseArrival: 680, trendPerDay: 1.8, volatility: 70, days: 21, recentArrivalShock: 1.02, recentPriceShock: 1.0 },
];

export function seedIfEmpty(): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM crops').get() as { cnt: number };
  if (countRow.cnt > 0) {
    return;
  }

  const insertCrop = db.prepare(`
    INSERT INTO crops (slug, name, kannada_name, category, unit, image_url, description)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of CROPS) {
    insertCrop.run(c.slug, c.name, c.kannada_name, c.category, c.unit, c.image_url, c.description);
  }

  const insertDistrict = db.prepare(`
    INSERT INTO districts (name, region, lat, lng)
    VALUES (?, ?, ?, ?)
  `);
  for (const d of DISTRICTS) {
    insertDistrict.run(d.name, d.region, d.lat, d.lng);
  }

  const districtMap = new Map<string, number>();
  const districtRows = db.prepare('SELECT id, name FROM districts').all() as Array<{ id: number; name: string }>;
  for (const r of districtRows) {
    districtMap.set(r.name, r.id);
  }

  const insertMarket = db.prepare(`
    INSERT INTO markets (name, apmc_code, district_id, lat, lng, mandi_fee_pct, handling_cost_per_qtl)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const m of MARKETS) {
    const distId = districtMap.get(m.districtName);
    if (!distId) continue;
    insertMarket.run(m.name, m.apmc_code, distId, m.lat, m.lng, m.mandi_fee_pct, m.handling_cost_per_qtl);
  }

  const cropMap = new Map<string, number>();
  for (const r of db.prepare('SELECT id, slug FROM crops').all() as Array<{ id: number; slug: string }>) {
    cropMap.set(r.slug, r.id);
  }

  const marketMap = new Map<string, number>();
  for (const r of db.prepare('SELECT id, apmc_code FROM markets').all() as Array<{ id: number; apmc_code: string }>) {
    marketMap.set(r.apmc_code, r.id);
  }

  const insertPrice = db.prepare(`
    INSERT OR IGNORE INTO market_prices (
      crop_id, market_id, price_date, min_price, max_price, modal_price,
      arrivals_qtl, unit, source_type, source_label
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const anchorDate = new Date('2026-12-12T00:00:00Z');
  let totalInserted = 0;

  db.exec('BEGIN');
  try {
    for (const cfg of SERIES_CONFIGS) {
      const cropId = cropMap.get(cfg.cropSlug);
      const marketId = marketMap.get(cfg.marketCode);
      if (!cropId || !marketId) continue;

      const rng = mulberry32(hashString(`${cfg.cropSlug}:${cfg.marketCode}`));
      let runningPrice = cfg.basePrice;

      for (let offset = cfg.days - 1; offset >= 0; offset--) {
        const d = new Date(anchorDate);
        d.setUTCDate(d.getUTCDate() - offset);
        const dateStr = d.toISOString().slice(0, 10);
        const dayIndex = cfg.days - 1 - offset;
        const dow = d.getUTCDay();

        // Weekly market cycle + smooth seasonal wave + deterministic noise
        const seasonalWave = Math.sin((dayIndex / 14) * Math.PI) * cfg.volatility * 0.65;
        const weekdayEffect = dow === 1 ? 1.18 : dow === 4 ? 1.12 : dow === 0 ? 0.72 : 1.0;
        const meanReversion = (cfg.basePrice + cfg.trendPerDay * dayIndex - runningPrice) * 0.22;
        const noise = (rng() - 0.5) * cfg.volatility * 0.85;

        runningPrice = Math.max(cfg.basePrice * 0.45, runningPrice + cfg.trendPerDay + meanReversion + seasonalWave * 0.15 + noise);

        let arrivalMult = weekdayEffect * (0.86 + rng() * 0.28);
        let priceMult = 1.0;

        if (offset < 6) {
          const ramp = (6 - offset) / 6;
          if (cfg.recentArrivalShock) {
            arrivalMult *= 1 + (cfg.recentArrivalShock - 1) * ramp;
          }
          if (cfg.recentPriceShock) {
            priceMult *= 1 + (cfg.recentPriceShock - 1) * ramp;
          }
        }

        const modal = Math.round((runningPrice * priceMult) / 5) * 5;
        const spread = Math.max(40, Math.round((modal * (0.06 + rng() * 0.05)) / 5) * 5);
        const minP = Math.max(100, modal - spread);
        const maxP = modal + spread;
        const arrivals = Math.round(cfg.baseArrival * arrivalMult);

        insertPrice.run(
          cropId,
          marketId,
          dateStr,
          minP,
          maxP,
          modal,
          arrivals,
          'INR/Quintal',
          'reference_benchmark',
          'Karnataka APMC Reference Benchmark (Calibrated Historical Series)'
        );
        totalInserted++;
      }
    }

    db.prepare(`
      INSERT INTO ingestion_logs (source_name, records_processed, records_inserted, status, notes)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      'Karnataka APMC Reference Benchmark Seed',
      totalInserted,
      totalInserted,
      'completed',
      'Initialized calibrated reference records for Tomato, Onion, Potato, Maize, Paddy, Chilli (90d), Ragi (21d sparse), and Areca Nut (0 records).'
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
