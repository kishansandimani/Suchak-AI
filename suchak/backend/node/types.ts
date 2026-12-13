export interface CropRow {
  id: number;
  slug: string;
  name: string;
  kannada_name: string;
  category: string;
  unit: string;
  image_url: string;
  description: string;
}

export interface DistrictRow {
  id: number;
  name: string;
  region: string;
  lat: number;
  lng: number;
}

export interface MarketRow {
  id: number;
  name: string;
  apmc_code: string;
  district_id: number;
  district_name?: string;
  region?: string;
  lat: number;
  lng: number;
  mandi_fee_pct: number;
  handling_cost_per_qtl: number;
}

export interface MarketPriceRow {
  id: number;
  crop_id: number;
  market_id: number;
  price_date: string;
  min_price: number;
  max_price: number;
  modal_price: number;
  arrivals_qtl: number;
  unit: string;
  source_type: string;
  source_label: string;
  created_at: string;
}

export interface ForecastPoint {
  date: string;
  actualPrice: number | null;
  predictedPrice: number | null;
  expectedMin: number | null;
  expectedMax: number | null;
  split: 'train' | 'test' | 'forecast';
}

export interface ModelMetric {
  modelName: string;
  trainSize: number;
  testSize: number;
  mae: number;
  rmse: number;
  mape: number;
  accuracyPct: number;
  directionalAccuracyPct: number;
  within5PctAccuracy: number;
  r2: number;
  selected: boolean;
}

export interface ForecastResult {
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
  modelAccuracyPct: number;
  directionalAccuracyPct: number;
  within5PctAccuracy: number;
  modelR2: number;
  modelComparison: ModelMetric[];
  uncertaintyPct: number;
  latestActualDate: string | null;
  latestActualPrice: number | null;
  nextPeriodExpectedPrice: number | null;
  nextPeriodMin: number | null;
  nextPeriodMax: number | null;
  explanation: string;
  dataProvenance: string;
  points: ForecastPoint[];
}

export interface SupplyDemandAlert {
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

export interface MarketRecommendationItem {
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
}
