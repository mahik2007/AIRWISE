export interface PollutantMeasurement {
  value: number | null;
  unit: string;
  subIndex?: number;
  status?: 'good' | 'moderate' | 'unhealthy_sensitive' | 'unhealthy' | 'very_unhealthy' | 'hazardous';
}

export interface AirQualityCurrent {
  usAqi: number | null;
  usAqiCategory: string | null;
  europeanAqi?: number;
  europeanAqiCategory?: string;
  cpcbAqi?: number;
  cpcbAqiCategory?: string;
  cpcbLastUpdated?: string;
  cpcbIsStale?: boolean;
  pm2_5: PollutantMeasurement;
  pm10: PollutantMeasurement;
  nitrogenDioxide: PollutantMeasurement;
  sulphurDioxide: PollutantMeasurement;
  ozone: PollutantMeasurement;
  carbonMonoxide: PollutantMeasurement;
  timestamp: string | null;
  dataSource: string;
  isObservedStation: boolean;
  stationName?: string;
}

export interface HourlyForecastPoint {
  time: string;
  usAqi: number | null;
  pm2_5: number | null;
  pm10: number | null;
  ozone: number | null;
  nitrogenDioxide: number | null;
}

export interface DailyForecastPoint {
  date: string;
  maxUsAqi: number | null;
  avgPm2_5: number | null;
  dominantPollutant: string;
  conditionSummary: string;
}

export interface AirQualityPayload {
  location: {
    name: string;
    latitude: number;
    longitude: number;
    country: string;
    admin1?: string;
  };
  current: AirQualityCurrent;
  hourly: HourlyForecastPoint[];
  dailyForecast: DailyForecastPoint[];
  attribution: {
    dataProvider: string;
    modelInfo: string;
    license: string;
    cpcbStatus: string;
  };
}

export interface GeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country: string;
  countryCode?: string;
  admin1?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatRecommendationResponse {
  recommendation: string;
  whyItMatters: string;
  practicalSteps: string[];
  expectedBenefit: string;
  relevantLimitations: string;
}

