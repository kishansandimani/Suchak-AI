import { db } from './db.ts';
import type { MarketRecommendationItem, SupplyDemandAlert } from './types.ts';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // Multiply straight-line distance by 1.28 Karnataka highway road winding factor
  return Math.round(R * c * 1.28);
}

export function computeSupplyDemandAnalysis(cropSlugFilter?: string, riskFilter?: string): {
  alerts: SupplyDemandAlert[];
  methodologyNote: string;
} {
  const pairs = db
    .prepare(
      `SELECT DISTINCT mp.crop_id, mp.market_id, c.slug as crop_slug, c.name as crop_name,
              m.name as market_name, d.name as district_name
       FROM market_prices mp
       JOIN crops c ON mp.crop_id = c.id
       JOIN markets m ON mp.market_id = m.id
       JOIN districts d ON m.district_id = d.id
       ${cropSlugFilter && cropSlugFilter !== 'all' ? 'WHERE c.slug = ?' : ''}
       ORDER BY c.name, m.name`
    )
    .all(...(cropSlugFilter && cropSlugFilter !== 'all' ? [cropSlugFilter] : [])) as Array<{
    crop_id: number;
    market_id: number;
    crop_slug: string;
    crop_name: string;
    market_name: string;
    district_name: string;
  }>;

  const alerts: SupplyDemandAlert[] = [];
  let idx = 1;

  for (const pair of pairs) {
    const history = db
      .prepare(
        `SELECT price_date, modal_price, arrivals_qtl, source_type
         FROM market_prices
         WHERE crop_id = ? AND market_id = ?
         ORDER BY price_date DESC
         LIMIT 35`
      )
      .all(pair.crop_id, pair.market_id) as Array<{
      price_date: string;
      modal_price: number;
      arrivals_qtl: number;
      source_type: string;
    }>;

    if (history.length < 7) continue;

    const latest = history[0];
    const recent3 = history.slice(0, 3);
    const baselineSlice = history.slice(3, 33);
    if (baselineSlice.length < 4) continue;

    const recentArrivalAvg = recent3.reduce((s, r) => s + r.arrivals_qtl, 0) / recent3.length;
    const baseArrivals = baselineSlice.map((r) => r.arrivals_qtl);
    const baselineArrival = baseArrivals.reduce((s, v) => s + v, 0) / baseArrivals.length;
    const variance =
      baseArrivals.reduce((s, v) => s + Math.pow(v - baselineArrival, 2), 0) / baseArrivals.length;
    const stdArrival = Math.max(50, Math.sqrt(variance));

    const arrivalZScore = Math.round(((recentArrivalAvg - baselineArrival) / stdArrival) * 100) / 100;
    const arrivalChangePct =
      baselineArrival > 0
        ? Math.round(((recentArrivalAvg - baselineArrival) / baselineArrival) * 1000) / 10
        : 0;

    const prev7Price = history[Math.min(history.length - 1, 6)].modal_price;
    const priceChange7dPct =
      prev7Price > 0 ? Math.round(((latest.modal_price - prev7Price) / prev7Price) * 1000) / 10 : 0;

    // Transparent estimated demand proxy:
    // Because APMC mandi records measure arrivals (supply) rather than consumer offtake,
    // estimated demand is anchored at 100 and adjusted by price resilience (+price momentum implies stronger buyer absorption).
    const estimatedDemandIndex = Math.max(
      65,
      Math.min(135, Math.round((100 + priceChange7dPct * 1.15) * 10) / 10)
    );
    const supplyIndex = baselineArrival > 0 ? (recentArrivalAvg / baselineArrival) * 100 : 100;
    const supplyDemandRatio = Math.round((supplyIndex / estimatedDemandIndex) * 100) / 100;

    let imbalanceStatus: SupplyDemandAlert['imbalanceStatus'] = 'Balanced';
    let riskLevel: SupplyDemandAlert['riskLevel'] = 'Low';
    let explanation = '';

    if (arrivalChangePct >= 22 && priceChange7dPct <= -4) {
      imbalanceStatus = 'Potential Oversupply';
      riskLevel = arrivalChangePct >= 35 || priceChange7dPct <= -10 ? 'High' : 'Moderate';
      explanation = `3-day average arrivals (${Math.round(recentArrivalAvg).toLocaleString('en-IN')} qtl) rose +${arrivalChangePct}% above the 30-day baseline while modal prices softened ${priceChange7dPct}% over 7 days, signaling mandi absorption pressure.`;
    } else if (arrivalChangePct <= -20 && priceChange7dPct >= 4) {
      imbalanceStatus = 'Potential Shortage';
      riskLevel = arrivalChangePct <= -30 || priceChange7dPct >= 10 ? 'High' : 'Moderate';
      explanation = `3-day average arrivals (${Math.round(recentArrivalAvg).toLocaleString('en-IN')} qtl) contracted ${arrivalChangePct}% below the 30-day baseline alongside a +${priceChange7dPct}% 7-day price rally, indicating tight mandi availability.`;
    } else if (Math.abs(arrivalZScore) >= 1.65) {
      imbalanceStatus = 'Unusual Arrival Spike';
      riskLevel = 'Moderate';
      explanation = `Recent arrival volume deviates by ${arrivalZScore}σ from the 30-day rolling mean without a severe price dislocation yet; monitor for lagged price adjustment.`;
    } else {
      imbalanceStatus = 'Balanced';
      riskLevel = 'Low';
      explanation = `Arrivals (${arrivalChangePct >= 0 ? '+' : ''}${arrivalChangePct}% vs 30d mean) and 7-day modal price movement (${priceChange7dPct >= 0 ? '+' : ''}${priceChange7dPct}%) remain within normal seasonal bands.`;
    }

    if (riskFilter && riskFilter !== 'all' && riskLevel.toLowerCase() !== riskFilter.toLowerCase()) {
      continue;
    }

    alerts.push({
      id: idx++,
      cropId: pair.crop_id,
      cropSlug: pair.crop_slug,
      cropName: pair.crop_name,
      marketId: pair.market_id,
      marketName: pair.market_name,
      districtName: pair.district_name,
      indicatorDate: latest.price_date,
      arrivalQtl: Math.round(recentArrivalAvg),
      baselineArrivalQtl: Math.round(baselineArrival),
      arrivalChangePct,
      arrivalZScore,
      estimatedDemandIndex,
      supplyDemandRatio,
      priceChange7dPct,
      latestModalPrice: latest.modal_price,
      imbalanceStatus,
      riskLevel,
      isDemandEstimated: true,
      explanation,
      sourceType: latest.source_type,
    });
  }

  const riskOrder: Record<string, number> = { High: 0, Moderate: 1, Low: 2 };
  alerts.sort((a, b) => {
    const rDiff = riskOrder[a.riskLevel] - riskOrder[b.riskLevel];
    if (rDiff !== 0) return rDiff;
    return Math.abs(b.arrivalZScore) - Math.abs(a.arrivalZScore);
  });

  return {
    alerts,
    methodologyNote:
      'Important: APMC mandi arrival logs measure physical supply entering yards, not direct consumer demand. Estimated Demand Index (baseline = 100) is transparently inferred from short-term price absorption elasticity relative to arrival shifts.',
  };
}

export function recommendBestMarkets(params: {
  cropSlug: string;
  originDistrictId?: number;
  quantityQtl?: number;
  transportRatePerKmQtl?: number;
  otherCostPerQtl?: number;
}): {
  cropName: string;
  cropSlug: string;
  originDistrictName: string;
  quantityQtl: number;
  assumptions: {
    transportRatePerKmQtl: number;
    otherCostPerQtl: number;
    roadFactor: number;
    mandiFeeNote: string;
  };
  recommendations: MarketRecommendationItem[];
  recommendationReason: string;
} | null {
  const crop = db.prepare('SELECT id, slug, name FROM crops WHERE slug = ?').get(params.cropSlug) as
    | { id: number; slug: string; name: string }
    | undefined;
  if (!crop) return null;

  const originDistrict = (
    params.originDistrictId
      ? db.prepare('SELECT * FROM districts WHERE id = ?').get(params.originDistrictId)
      : db.prepare('SELECT * FROM districts ORDER BY name LIMIT 1').get()
  ) as { id: number; name: string; lat: number; lng: number } | undefined;

  if (!originDistrict) return null;

  const qty = Math.max(1, params.quantityQtl ?? 15);
  const transportRate = Math.max(0.5, params.transportRatePerKmQtl ?? 3.5);
  const otherCostPerQtl = Math.max(0, params.otherCostPerQtl ?? 35);

  const marketRows = db
    .prepare(
      `SELECT m.id as market_id, m.name as market_name, m.apmc_code, m.lat, m.lng,
              m.mandi_fee_pct, m.handling_cost_per_qtl, d.name as district_name,
              mp.price_date, mp.modal_price, mp.source_type
       FROM markets m
       JOIN districts d ON m.district_id = d.id
       JOIN market_prices mp ON mp.market_id = m.id
       WHERE mp.crop_id = ?
         AND mp.price_date = (
           SELECT MAX(mp2.price_date) FROM market_prices mp2
           WHERE mp2.crop_id = mp.crop_id AND mp2.market_id = mp.market_id
         )`
    )
    .all(crop.id) as Array<{
    market_id: number;
    market_name: string;
    apmc_code: string;
    lat: number;
    lng: number;
    mandi_fee_pct: number;
    handling_cost_per_qtl: number;
    district_name: string;
    price_date: string;
    modal_price: number;
    source_type: string;
  }>;

  if (marketRows.length === 0) {
    return {
      cropName: crop.name,
      cropSlug: crop.slug,
      originDistrictName: originDistrict.name,
      quantityQtl: qty,
      assumptions: {
        transportRatePerKmQtl: transportRate,
        otherCostPerQtl,
        roadFactor: 1.28,
        mandiFeeNote: 'APMC market fee (1.5% of gross revenue) + yard loading/unloading handling',
      },
      recommendations: [],
      recommendationReason: `No verified market price records exist for ${crop.name} to evaluate net returns.`,
    };
  }

  const refDate = new Date('2026-12-12T00:00:00Z').getTime();

  const items: MarketRecommendationItem[] = marketRows.map((m) => {
    const distanceKm = Math.max(12, haversineKm(originDistrict.lat, originDistrict.lng, m.lat, m.lng));
    const expectedSellingPrice = m.modal_price;
    const grossRevenue = Math.round(expectedSellingPrice * qty);
    const transportCost = Math.round(distanceKm * transportRate * qty);
    const mandiFeeCost = Math.round(grossRevenue * (m.mandi_fee_pct / 100));
    const handlingCost = Math.round(m.handling_cost_per_qtl * qty);
    const otherCosts = Math.round(otherCostPerQtl * qty + mandiFeeCost + handlingCost);
    const totalCosts = transportCost + otherCosts;
    const expectedNetReturn = grossRevenue - totalCosts;
    const netReturnPerQtl = Math.round(expectedNetReturn / qty);
    const recTime = new Date(m.price_date + 'T00:00:00Z').getTime();
    const freshness = Math.max(0, Math.round((refDate - recTime) / (1000 * 60 * 60 * 24)));

    return {
      marketId: m.market_id,
      marketName: m.market_name,
      districtName: m.district_name,
      apmcCode: m.apmc_code,
      latestDate: m.price_date,
      modalPrice: m.modal_price,
      expectedSellingPrice,
      grossRevenue,
      distanceKm,
      transportCost,
      mandiFeeCost,
      handlingCost,
      otherCosts,
      totalCosts,
      expectedNetReturn,
      netReturnPerQtl,
      isRecommended: false,
      sourceType: m.source_type,
      dataFreshnessDays: freshness,
    };
  });

  items.sort((a, b) => b.expectedNetReturn - a.expectedNetReturn);
  items[0].isRecommended = true;

  const best = items[0];
  const highestGross = [...items].sort((a, b) => b.modalPrice - a.modalPrice)[0];
  let reason = `${best.marketName} (${best.districtName}) ranks #1 for ${qty} qtl dispatched from ${originDistrict.name} with an expected net return of ₹${best.expectedNetReturn.toLocaleString('en-IN')} (₹${best.netReturnPerQtl.toLocaleString('en-IN')}/qtl) after ₹${best.transportCost.toLocaleString('en-IN')} transport (${best.distanceKm} km) and ₹${best.otherCosts.toLocaleString('en-IN')} mandi/handling fees.`;

  if (highestGross && highestGross.marketId !== best.marketId) {
    const netDiff = best.expectedNetReturn - highestGross.expectedNetReturn;
    reason += ` Although ${highestGross.marketName} offers a higher gross modal price (₹${highestGross.modalPrice.toLocaleString('en-IN')}/qtl vs ₹${best.modalPrice.toLocaleString('en-IN')}/qtl), its ${highestGross.distanceKm} km haul adds ₹${(highestGross.transportCost - best.transportCost).toLocaleString('en-IN')} in extra freight, leaving ${best.marketName} ahead by ₹${netDiff.toLocaleString('en-IN')} net.`;
  }

  return {
    cropName: crop.name,
    cropSlug: crop.slug,
    originDistrictName: originDistrict.name,
    quantityQtl: qty,
    assumptions: {
      transportRatePerKmQtl: transportRate,
      otherCostPerQtl,
      roadFactor: 1.28,
      mandiFeeNote: '1.5% APMC mandi fee + per-market yard handling + user-configured miscellaneous costs',
    },
    recommendations: items,
    recommendationReason: reason,
  };
}

export function runWhatIfSimulation(input: {
  cropSlug: string;
  marketId: number;
  arrivalDeltaPct: number;
  demandDeltaPct: number;
  periodDays: number;
  quantityQtl?: number;
}) {
  const crop = db.prepare('SELECT id, slug, name FROM crops WHERE slug = ?').get(input.cropSlug) as
    | { id: number; slug: string; name: string }
    | undefined;
  const market = db
    .prepare(
      `SELECT m.id, m.name, m.mandi_fee_pct, m.handling_cost_per_qtl, d.name as district_name
       FROM markets m JOIN districts d ON m.district_id = d.id WHERE m.id = ?`
    )
    .get(input.marketId) as
    | { id: number; name: string; mandi_fee_pct: number; handling_cost_per_qtl: number; district_name: string }
    | undefined;

  if (!crop || !market) return null;

  const recent = db
    .prepare(
      `SELECT price_date, modal_price, arrivals_qtl
       FROM market_prices
       WHERE crop_id = ? AND market_id = ?
       ORDER BY price_date DESC
       LIMIT 14`
    )
    .all(crop.id, market.id) as Array<{ price_date: string; modal_price: number; arrivals_qtl: number }>;

  if (recent.length === 0) return null;

  const baselinePrice = recent[0].modal_price;
  const baselineArrival = recent.reduce((s, r) => s + r.arrivals_qtl, 0) / recent.length;
  const qty = Math.max(1, input.quantityQtl ?? 15);
  const periodDays = Math.max(3, Math.min(60, input.periodDays));

  // Agricultural price elasticity parameters:
  // Perishables (tomato, onion, potato) respond more strongly to arrival shocks (-0.52) than storable grains (-0.28)
  const isPerishable = ['tomato', 'onion', 'potato'].includes(crop.slug);
  const supplyElasticity = isPerishable ? -0.52 : -0.3;
  const demandElasticity = isPerishable ? 0.44 : 0.34;

  const netShockPct =
    supplyElasticity * input.arrivalDeltaPct + demandElasticity * input.demandDeltaPct;
  const clampedShockPct = Math.max(-45, Math.min(55, Math.round(netShockPct * 10) / 10));

  const simulatedEndPrice = Math.round(baselinePrice * (1 + clampedShockPct / 100));
  const simulatedArrival = Math.round(baselineArrival * (1 + input.arrivalDeltaPct / 100));

  const baselineGross = baselinePrice * qty;
  const simulatedGross = simulatedEndPrice * qty;
  const baselineFees = Math.round(baselineGross * (market.mandi_fee_pct / 100) + market.handling_cost_per_qtl * qty);
  const simulatedFees = Math.round(simulatedGross * (market.mandi_fee_pct / 100) + market.handling_cost_per_qtl * qty);

  const baselineNet = baselineGross - baselineFees;
  const simulatedNet = simulatedGross - simulatedFees;

  const series: Array<{ day: string; baselinePrice: number; simulatedPrice: number; baselineArrival: number; simulatedArrival: number }> = [];
  const start = new Date(recent[0].price_date + 'T00:00:00Z');
  for (let d = 1; d <= periodDays; d++) {
    const dt = new Date(start);
    dt.setUTCDate(dt.getUTCDate() + d);
    const progress = 1 - Math.exp(-3 * (d / periodDays));
    const simP = Math.round(baselinePrice + (simulatedEndPrice - baselinePrice) * progress);
    const simA = Math.round(baselineArrival + (simulatedArrival - baselineArrival) * progress);
    series.push({
      day: dt.toISOString().slice(0, 10),
      baselinePrice,
      simulatedPrice: simP,
      baselineArrival: Math.round(baselineArrival),
      simulatedArrival: simA,
    });
  }

  db.prepare(`
    INSERT INTO simulation_scenarios (
      crop_id, market_id, arrival_delta_pct, demand_delta_pct, period_days,
      quantity_qtl, baseline_price, simulated_price, price_change_pct, net_return_total
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crop.id,
    market.id,
    input.arrivalDeltaPct,
    input.demandDeltaPct,
    periodDays,
    qty,
    baselinePrice,
    simulatedEndPrice,
    clampedShockPct,
    simulatedNet
  );

  const supplyDemandDelta = input.demandDeltaPct - input.arrivalDeltaPct;
  const imbalanceOutlook =
    supplyDemandDelta <= -15
      ? 'Surplus Pressure (Bearish)'
      : supplyDemandDelta >= 15
      ? 'Tight Supply (Bullish)'
      : 'Near Equilibrium';

  return {
    isSimulated: true,
    cropName: crop.name,
    cropSlug: crop.slug,
    marketName: market.name,
    districtName: market.district_name,
    periodDays,
    quantityQtl: qty,
    arrivalDeltaPct: input.arrivalDeltaPct,
    demandDeltaPct: input.demandDeltaPct,
    baselinePrice,
    simulatedPrice: simulatedEndPrice,
    priceChangePct: clampedShockPct,
    baselineArrival: Math.round(baselineArrival),
    simulatedArrival,
    baselineNetReturn: baselineNet,
    simulatedNetReturn: simulatedNet,
    netReturnDelta: simulatedNet - baselineNet,
    imbalanceOutlook,
    elasticityUsed: {
      supplyElasticity,
      demandElasticity,
      note: 'All outcomes are simulated scenario estimates based on historical crop elasticity parameters, not guaranteed mandi prices.',
    },
    explanation: `Simulated estimate: Adjusting ${crop.name} arrivals by ${input.arrivalDeltaPct >= 0 ? '+' : ''}${input.arrivalDeltaPct}% and estimated demand by ${input.demandDeltaPct >= 0 ? '+' : ''}${input.demandDeltaPct}% at ${market.name} shifts the modal price from ₹${baselinePrice.toLocaleString('en-IN')}/qtl to ~₹${simulatedEndPrice.toLocaleString('en-IN')}/qtl (${clampedShockPct >= 0 ? '+' : ''}${clampedShockPct}%) over ${periodDays} days (${imbalanceOutlook}).`,
    series,
  };
}
