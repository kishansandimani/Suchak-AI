const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface DashboardResponse {
  kpis: {
    cropsMonitored: number;
    totalCatalogCrops: number;
    marketsMonitored: number;
    totalRecords: number;
    latestDate: string;
    avgModalPrice: number;
    highestCrop: { cropName: string; marketName: string; modalPrice: number } | null;
    lowestCrop: { cropName: string; marketName: string; modalPrice: number } | null;
  };
  movements: Array<{
    slug: string;
    name: string;
    category: string;
    imageUrl: string;
    currentModalAvg: number;
    previousModalAvg: number;
    changePct: number;
    recentArrivalsQtl: number;
  }>;
  trendSeries: Array<{
    date: string;
    tomato: number | null;
    onion: number | null;
    potato: number | null;
    maize: number | null;
    paddy: number | null;
    total_arrivals: number;
  }>;
  alerts: SupplyDemandAlertItem[];
  recentActivity: Array<{
    price_date: string;
    crop_name: string;
    crop_slug: string;
    market_name: string;
    district_name: string;
    modal_price: number;
    min_price: number;
    max_price: number;
    arrivals_qtl: number;
    source_type: string;
  }>;
  districtComparison: Array<{
    cropSlug: string;
    cropName: string;
    category: string;
    stateAvgModal: number;
    minModal: number;
    maxModal: number;
    spreadAmount: number;
    spreadPct: number;
    districts: Array<{
      districtId: number;
      districtName: string;
      region: string;
      marketId: number;
      marketName: string;
      apmcCode: string;
      latestDate: string;
      minPrice: number;
      maxPrice: number;
      modalPrice: number;
      prevModalPrice: number;
      change7dPct: number;
      deltaFromAvgAmount: number;
      deltaFromAvgPct: number;
      arrivalsQtl: number;
    }>;
  }>;
  ingestionLogs: Array<{
    source_name: string;
    records_processed: number;
    records_inserted: number;
    status: string;
    notes: string;
    created_at: string;
  }>;
  dataDisclaimer: string;
}

export interface CropCatalogItem {
  id: number;
  slug: string;
  name: string;
  kannada_name: string;
  category: string;
  unit: string;
  image_url: string;
  description: string;
  record_count: number;
  active_markets: number;
  latest_date: string | null;
  latest_avg_modal: number | null;
}

export interface DistrictItem {
  id: number;
  name: string;
  region: string;
  lat: number;
  lng: number;
}

export interface MarketItem {
  id: number;
  name: string;
  apmc_code: string;
  district_id: number;
  district_name: string;
  region: string;
  mandi_fee_pct: number;
  handling_cost_per_qtl: number;
}

export interface CropDetailResponse {
  crop: CropCatalogItem;
  hasRecords: boolean;
  selectedMarketId: number | null;
  marketComparison: Array<{
    market_id: number;
    market_name: string;
    apmc_code: string;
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
  history: Array<{
    price_date: string;
    min_price: number;
    max_price: number;
    modal_price: number;
    arrivals_qtl: number;
    source_type: string;
    source_label: string;
  }>;
}

export interface ForecastResponse {
  cropSlug: string;
  cropName: string;
  marketId: number;
  marketName: string;
  districtName: string;
  granularity: 'daily' | 'weekly' | 'monthly';
  horizon: number;
  totalObservations: number;
  isExperimental: boolean;
  experimentalReason: string | null;
  selectedModel: string;
  modelComparison: Array<{
    modelName: string;
    trainSize: number;
    testSize: number;
    mae: number;
    rmse: number;
    mape: number;
    selected: boolean;
  }>;
  uncertaintyPct: number;
  latestActualDate: string | null;
  latestActualPrice: number | null;
  nextPeriodExpectedPrice: number | null;
  nextPeriodMin: number | null;
  nextPeriodMax: number | null;
  explanation: string;
  dataProvenance: string;
  retrained?: boolean;
  points: Array<{
    date: string;
    actualPrice: number | null;
    predictedPrice: number | null;
    expectedMin: number | null;
    expectedMax: number | null;
    split: 'train' | 'test' | 'forecast';
  }>;
}

export interface SupplyDemandAlertItem {
  id: number;
  cropId: number;
  cropSlug: string;
  cropName: string;
  marketId: number;
  marketName: string;
  districtName: string;
  indicatorDate: string;
  arrivalQtl: number;
  baselineArrivalQtl: number;
  arrivalChangePct: number;
  arrivalZScore: number;
  estimatedDemandIndex: number;
  supplyDemandRatio: number;
  priceChange7dPct: number;
  latestModalPrice: number;
  imbalanceStatus: 'Potential Oversupply' | 'Potential Shortage' | 'Unusual Arrival Spike' | 'Balanced';
  riskLevel: 'High' | 'Moderate' | 'Low';
  isDemandEstimated: boolean;
  explanation: string;
  sourceType: string;
}

export interface SupplyDemandResponse {
  alerts: SupplyDemandAlertItem[];
  methodologyNote: string;
  chartCropSlug: string;
  arrivalTrend: Array<{
    date: string;
    market_name: string;
    arrivals_qtl: number;
    modal_price: number;
  }>;
}

export interface RecommendationsResponse {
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
  recommendations: Array<{
    marketId: number;
    marketName: string;
    districtName: string;
    apmcCode: string;
    latestDate: string;
    modalPrice: number;
    expectedSellingPrice: number;
    grossRevenue: number;
    distanceKm: number;
    transportCost: number;
    mandiFeeCost: number;
    handlingCost: number;
    otherCosts: number;
    totalCosts: number;
    expectedNetReturn: number;
    netReturnPerQtl: number;
    isRecommended: boolean;
    sourceType: string;
    dataFreshnessDays: number;
  }>;
  recommendationReason: string;
}

export interface SimulationResponse {
  isSimulated: boolean;
  cropName: string;
  cropSlug: string;
  marketName: string;
  districtName: string;
  periodDays: number;
  quantityQtl: number;
  arrivalDeltaPct: number;
  demandDeltaPct: number;
  baselinePrice: number;
  simulatedPrice: number;
  priceChangePct: number;
  baselineArrival: number;
  simulatedArrival: number;
  baselineNetReturn: number;
  simulatedNetReturn: number;
  netReturnDelta: number;
  imbalanceOutlook: string;
  elasticityUsed: {
    supplyElasticity: number;
    demandElasticity: number;
    note: string;
  };
  explanation: string;
  series: Array<{
    day: string;
    baselinePrice: number;
    simulatedPrice: number;
    baselineArrival: number;
    simulatedArrival: number;
  }>;
}

export const api = {
  fetchDashboard: () => requestJson<DashboardResponse>('/api/dashboard'),
  fetchCropsCatalog: () =>
    requestJson<{ crops: CropCatalogItem[]; districts: DistrictItem[]; markets: MarketItem[] }>('/api/crops'),
  fetchCropDetail: (slug: string, districtId?: number, marketId?: number) => {
    const qs = new URLSearchParams();
    if (districtId) qs.set('districtId', String(districtId));
    if (marketId) qs.set('marketId', String(marketId));
    const q = qs.toString();
    return requestJson<CropDetailResponse>(`/api/crops/${slug}${q ? `?${q}` : ''}`);
  },
  fetchForecast: (crop: string, marketId: number | undefined, granularity: string, horizon: number) => {
    const qs = new URLSearchParams({ crop, granularity, horizon: String(horizon) });
    if (marketId) qs.set('marketId', String(marketId));
    return requestJson<ForecastResponse>(`/api/forecasts?${qs.toString()}`);
  },
  retrainForecast: (crop: string, marketId: number | undefined, granularity: string, horizon: number) =>
    requestJson<ForecastResponse>('/api/forecasts/retrain', {
      method: 'POST',
      body: JSON.stringify({ crop, marketId, granularity, horizon }),
    }),
  getForecastExportUrl: (crop: string, marketId: number | undefined, granularity: string, horizon: number) => {
    const qs = new URLSearchParams({ crop, granularity, horizon: String(horizon) });
    if (marketId) qs.set('marketId', String(marketId));
    return `${API_BASE}/api/forecasts/export?${qs.toString()}`;
  },
  fetchSupplyDemand: (crop: string, risk: string) => {
    const qs = new URLSearchParams({ crop, risk });
    return requestJson<SupplyDemandResponse>(`/api/supply-demand?${qs.toString()}`);
  },
  fetchRecommendations: (params: {
    crop: string;
    originDistrictId: number;
    qty: number;
    transportRate: number;
    otherCost: number;
  }) => {
    const qs = new URLSearchParams({
      crop: params.crop,
      originDistrictId: String(params.originDistrictId),
      qty: String(params.qty),
      transportRate: String(params.transportRate),
      otherCost: String(params.otherCost),
    });
    return requestJson<RecommendationsResponse>(`/api/recommendations?${qs.toString()}`);
  },
  runSimulation: (payload: {
    crop: string;
    marketId: number;
    arrivalDeltaPct: number;
    demandDeltaPct: number;
    periodDays: number;
    quantityQtl: number;
  }) =>
    requestJson<SimulationResponse>('/api/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  fetchRecentSimulations: () =>
    requestJson<{
      scenarios: Array<{
        id: number;
        crop_name: string;
        crop_slug: string;
        market_name: string;
        arrival_delta_pct: number;
        demand_delta_pct: number;
        period_days: number;
        baseline_price: number;
        simulated_price: number;
        price_change_pct: number;
        created_at: string;
      }>;
    }>('/api/simulations/recent'),
  importCsvRecords: (
    records: Array<{
      crop: string;
      market: string;
      date: string;
      minPrice: number;
      maxPrice: number;
      modalPrice: number;
      arrivalsQtl: number;
    }>
  ) =>
    requestJson<{ processed: number; inserted: number; skipped: number }>('/api/data/import-csv', {
      method: 'POST',
      body: JSON.stringify({ records }),
    }),
  sendChatMessage: (payload: {
    message: string;
    language: 'en' | 'kn' | 'hi';
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
  }) =>
    requestJson<{ reply: string; model: string }>('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  synthesizeSpeech: (payload: { text: string; language: 'en' | 'kn' | 'hi' }) =>
    requestJson<{ audioBase64: string; mimeType: string; model: string }>('/api/tts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: {
    identifier: string;
    role: 'fpo' | 'analyst';
    authMethod: 'password' | 'otp';
    password?: string;
    otp?: string;
    language: 'en' | 'kn' | 'hi';
  }) =>
    requestJson<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSession: (token: string) =>
    requestJson<{ user: AuthSession['user'] }>('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    }),
  logout: (token: string) =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),
  fetchDataRecords: (params: {
    crop?: string;
    marketId?: number;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.crop) qs.set('crop', params.crop);
    if (params.marketId) qs.set('marketId', String(params.marketId));
    if (params.search) qs.set('search', params.search);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset !== undefined) qs.set('offset', String(params.offset));
    return requestJson<DataRecordsResponse>(`/api/data/records?${qs.toString()}`);
  },
  getDataExportUrl: (crop = 'all', marketId?: number) => {
    const qs = new URLSearchParams({ crop });
    if (marketId) qs.set('marketId', String(marketId));
    return `${API_BASE}/api/data/export?${qs.toString()}`;
  },
  fetchModelOverview: () => requestJson<ModelOverviewResponse>('/api/models/overview'),
};

export interface DataRecordsResponse {
  records: Array<{
    id: number;
    price_date: string;
    crop_slug: string;
    crop_name: string;
    category: string;
    market_id: number;
    market_name: string;
    apmc_code: string;
    district_name: string;
    min_price: number;
    max_price: number;
    modal_price: number;
    arrivals_qtl: number;
    unit: string;
    source_type: string;
    source_label: string;
  }>;
  filteredCount: number;
  summary: {
    totalRecords: number;
    activeDistricts: number;
    totalDistricts: number;
    minDate: string | null;
    maxDate: string | null;
  };
}

export interface ModelOverviewResponse {
  totalObservations: number;
  benchmarks: Array<{
    cropSlug: string;
    cropName: string;
    marketId: number;
    marketName: string;
    districtName: string;
    totalObservations: number;
    isExperimental: boolean;
    selectedModel: string;
    mae: number;
    rmse: number;
    mape: number;
    trainSize: number;
    testSize: number;
  }>;
  recentLogs: Array<{
    id: number;
    crop_name: string;
    market_name: string;
    model_name: string;
    train_size: number;
    test_size: number;
    mae: number;
    rmse: number;
    mape: number;
    evaluated_at: string;
  }>;
}

export interface AuthSession {
  token: string;
  user: {
    identifier: string;
    displayName: string;
    role: 'fpo' | 'analyst';
    organization: string;
    preferredLang: 'en' | 'kn' | 'hi';
  };
}
