import axios from 'axios';
import { AirQualityPayload, HourlyForecastPoint, DailyForecastPoint } from '../types/airQuality.js';
import { getUsAqiCategory, getEuropeanAqiCategory, getCpcbAqiCategory } from '../utils/aqiCalculators.js';

function safeNum(val: unknown, decimals = 1): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function safeUsAqi(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 500) return null;
  return Math.round(val);
}

const CPCB_STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 hours
const FUTURE_TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes

export interface CPCBStationData {
  available: boolean;
  stationName?: string;
  observedAqi?: number;
  lastUpdated?: string;
  isStale?: boolean;
  sourceNote: string;
}

export async function fetchCPCBStationData(
  _latitude: number,
  _longitude: number,
  cityName: string
): Promise<CPCBStationData> {
  const apiKey = process.env.DATA_GOV_IN_API_KEY;

  if (!apiKey) {
    return {
      available: false,
      sourceNote: 'No official CPCB data.gov.in API key configured. Utilizing Open-Meteo atmospheric dispersion model.',
    };
  }

  try {
    const endpoint = `https://api.data.gov.in/resource/3b0139f6-17cb-4774-aaf0-1875f34873ce?api-key=${apiKey}&format=json&filters[city]=${encodeURIComponent(cityName)}`;
    const response = await axios.get(endpoint, { timeout: 4000 });
    
    if (response.data && Array.isArray(response.data.records) && response.data.records.length > 0) {
      interface CpcbRecord {
        aqi?: string | number;
        AQI?: string | number;
        station?: string;
        station_name?: string;
        last_update?: string;
      }

      const validRecords = (response.data.records as CpcbRecord[])
        .map((r) => {
          const rawAqi = r.aqi ?? r.AQI;
          const num = rawAqi !== undefined && rawAqi !== null && rawAqi !== '' ? Number(rawAqi) : NaN;
          const stationName = (r.station || r.station_name || '').trim();
          const parsedTime = r.last_update ? Date.parse(r.last_update) : NaN;
          return { r, num, stationName, parsedTime };
        })
        .filter((item) =>
          Number.isFinite(item.num) &&
          item.num >= 0 &&
          item.num <= 500 &&
          item.stationName.length > 0 &&
          !Number.isNaN(item.parsedTime) &&
          item.parsedTime <= Date.now() + FUTURE_TIMESTAMP_TOLERANCE_MS
        )
        .sort((a, b) => b.parsedTime - a.parsedTime);

      if (validRecords.length > 0) {
        const best = validRecords[0];
        const isStale = Date.now() - best.parsedTime > CPCB_STALE_THRESHOLD_MS;
        return {
          available: !isStale,
          stationName: best.stationName,
          observedAqi: Math.round(best.num),
          lastUpdated: best.r.last_update,
          isStale,
          sourceNote: isStale
            ? 'Historical CPCB city-level station reading is stale (>24h old) and not used as current telemetry. Displaying atmospheric model data.'
            : 'Official Central Pollution Control Board (CPCB) city-level monitoring station reading.',
        };
      }
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn('CPCB data adapter query failed, falling back to atmospheric model:', errorMsg);
  }

  return {
    available: false,
    sourceNote: 'No verified real-time CPCB station match found (missing station identity, timestamp, or valid AQI). Displaying high-resolution atmospheric model data.',
  };
}

export async function fetchAirQuality(
  latitude: number,
  longitude: number,
  locationName: string,
  country: string = 'India',
  admin1?: string
): Promise<AirQualityPayload> {
  try {
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&current=us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&hourly=us_aqi,us_aqi_pm2_5,us_aqi_pm10,us_aqi_nitrogen_dioxide,us_aqi_ozone,us_aqi_sulphur_dioxide,us_aqi_carbon_monoxide,pm10,pm2_5,nitrogen_dioxide,ozone&timezone=auto&forecast_days=5`;

    const response = await axios.get(url, { timeout: 8000 });
    const data = response.data;

    const currentData = data.current || {};
    const hourlyData = data.hourly || { time: [], us_aqi: [], pm2_5: [], pm10: [], ozone: [], nitrogen_dioxide: [] };

    // Check optional CPCB station adapter
    const cpcbInfo = await fetchCPCBStationData(latitude, longitude, locationName);

    const usAqi = safeUsAqi(currentData.us_aqi);
    const usAqiMeta = usAqi !== null ? getUsAqiCategory(usAqi) : null;

    const eurAqi = currentData.european_aqi != null ? Math.round(currentData.european_aqi) : undefined;
    const eurAqiCategory = eurAqi !== undefined ? getEuropeanAqiCategory(eurAqi) : undefined;

    // Process hourly points (limit next 24-48 hours for performance & precision)
    const hourlyPoints: HourlyForecastPoint[] = [];
    const maxPoints = Math.min(hourlyData.time.length, 36);

    for (let i = 0; i < maxPoints; i++) {
      hourlyPoints.push({
        time: hourlyData.time[i],
        usAqi: safeUsAqi(hourlyData.us_aqi?.[i]),
        pm2_5: hourlyData.pm2_5[i] != null ? Math.round(hourlyData.pm2_5[i] * 10) / 10 : null,
        pm10: hourlyData.pm10[i] != null ? Math.round(hourlyData.pm10[i] * 10) / 10 : null,
        ozone: hourlyData.ozone[i] != null ? Math.round(hourlyData.ozone[i] * 10) / 10 : null,
        nitrogenDioxide: hourlyData.nitrogen_dioxide[i] != null ? Math.round(hourlyData.nitrogen_dioxide[i] * 10) / 10 : null,
      });
    }

    // Synthesize 5-day forecast aggregates from hourly points
    const dailyMap: Record<string, {
      aqiMax: number | null;
      maxAqiIndex: number | null;
      pm25Sum: number; pm25Count: number;
    }> = {};
    for (let i = 0; i < hourlyData.time.length; i++) {
      const dateStr = hourlyData.time[i].split('T')[0];
      if (!dailyMap[dateStr]) {
        dailyMap[dateStr] = {
          aqiMax: null,
          maxAqiIndex: null,
          pm25Sum: 0, pm25Count: 0,
        };
      }
      const aqi = hourlyData.us_aqi?.[i];
      if (typeof aqi === 'number' && Number.isFinite(aqi) && aqi >= 0) {
        if (dailyMap[dateStr].aqiMax === null || aqi > dailyMap[dateStr].aqiMax) {
          dailyMap[dateStr].aqiMax = aqi;
          dailyMap[dateStr].maxAqiIndex = i;
        }
      }
      const pmVal = hourlyData.pm2_5?.[i];
      if (typeof pmVal === 'number' && Number.isFinite(pmVal) && pmVal >= 0) {
        dailyMap[dateStr].pm25Sum += pmVal;
        dailyMap[dateStr].pm25Count += 1;
      }
    }

    const dailyForecast: DailyForecastPoint[] = Object.keys(dailyMap).slice(0, 5).map(dateStr => {
      const item = dailyMap[dateStr];
      const avgPm = item.pm25Count > 0 ? Math.round((item.pm25Sum / item.pm25Count) * 10) / 10 : null;

      let dominantPollutant = 'Unavailable';
      if (item.maxAqiIndex !== null) {
        const idx = item.maxAqiIndex;
        const subIndices: Array<{ name: string; val: number | null }> = [
          { name: 'PM2.5', val: safeNum(hourlyData.us_aqi_pm2_5?.[idx], 0) },
          { name: 'PM10', val: safeNum(hourlyData.us_aqi_pm10?.[idx], 0) },
          { name: 'NO₂', val: safeNum(hourlyData.us_aqi_nitrogen_dioxide?.[idx], 0) },
          { name: 'O₃', val: safeNum(hourlyData.us_aqi_ozone?.[idx], 0) },
          { name: 'SO₂', val: safeNum(hourlyData.us_aqi_sulphur_dioxide?.[idx], 0) },
          { name: 'CO', val: safeNum(hourlyData.us_aqi_carbon_monoxide?.[idx], 0) },
        ].filter((s): s is { name: string; val: number } => s.val !== null);

        if (subIndices.length > 0) {
          subIndices.sort((a, b) => (b.val ?? 0) - (a.val ?? 0));
          dominantPollutant = subIndices[0].name;
        }
      }

      const maxAqi = item.aqiMax !== null ? Math.round(item.aqiMax) : null;
      const aqiCat = maxAqi !== null ? getUsAqiCategory(maxAqi).category : 'Data Unavailable';
      return {
        date: dateStr,
        maxUsAqi: maxAqi,
        avgPm2_5: avgPm,
        dominantPollutant,
        conditionSummary: aqiCat,
      };
    });

    const cpcbAqi = cpcbInfo.observedAqi !== undefined ? cpcbInfo.observedAqi : undefined;
    const cpcbAqiCategory = cpcbAqi !== undefined ? getCpcbAqiCategory(cpcbAqi) : undefined;

    return {
      location: {
        name: locationName,
        latitude,
        longitude,
        country,
        admin1,
      },
      current: {
        usAqi,
        usAqiCategory: usAqiMeta ? usAqiMeta.category : null,
        europeanAqi: eurAqi,
        europeanAqiCategory: eurAqiCategory,
        cpcbAqi,
        cpcbAqiCategory,
        cpcbLastUpdated: cpcbInfo.lastUpdated,
        cpcbIsStale: cpcbInfo.isStale,
        pm2_5: {
          value: safeNum(currentData.pm2_5),
          unit: 'µg/m³',
        },
        pm10: {
          value: safeNum(currentData.pm10),
          unit: 'µg/m³',
        },
        nitrogenDioxide: {
          value: safeNum(currentData.nitrogen_dioxide),
          unit: 'µg/m³',
        },
        sulphurDioxide: {
          value: safeNum(currentData.sulphur_dioxide),
          unit: 'µg/m³',
        },
        ozone: {
          value: safeNum(currentData.ozone),
          unit: 'µg/m³',
        },
        carbonMonoxide: {
          value: safeNum(currentData.carbon_monoxide),
          unit: 'µg/m³',
        },
        timestamp: typeof currentData.time === 'string' && currentData.time.length > 0 ? currentData.time : null,
        dataSource: cpcbInfo.available ? 'CPCB Observed Station + Open-Meteo' : 'Open-Meteo European/US Atmospheric Model',
        isObservedStation: cpcbInfo.available,
        stationName: cpcbInfo.stationName,
      },
      hourly: hourlyPoints,
      dailyForecast,
      attribution: {
        dataProvider: 'Open-Meteo Air Quality & Copernicus Atmosphere Monitoring Service (CAMS)',
        modelInfo: 'High-resolution atmospheric chemical transport model (CAMS / ECMWF)',
        license: 'Attribution-NonCommercial 4.0 International / Copernicus Open Data',
        cpcbStatus: cpcbInfo.sourceNote,
      },
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error('Error fetching air quality data:', errorMsg);
    throw new Error('Unable to retrieve air quality data for the selected coordinates. Please try again.');
  }
}

