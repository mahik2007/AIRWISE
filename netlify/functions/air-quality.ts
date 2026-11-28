import axios from 'axios';
import { AirQualityPayload, HourlyForecastPoint, DailyForecastPoint } from './types/airQuality.js';
import { getUsAqiCategory, getEuropeanAqiCategory, getCpcbAqiCategory } from './utils/aqiCalculators.js';

interface HandlerEvent {
  httpMethod: string;
  queryStringParameters?: Record<string, string | undefined>;
  headers?: Record<string, string | undefined>;
}

interface HandlerResponse {
  statusCode: number;
  headers?: Record<string, string>;
  body: string;
}

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

async function fetchCPCBStationData(latitude: number, longitude: number, cityName: string) {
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
    
    if (response.data && response.data.records && response.data.records.length > 0) {
      interface CpcbRecord {
        aqi?: string | number;
        AQI?: string | number;
        station?: string;
        station_name?: string;
        last_update?: string;
      }
      // Find a record with an explicit, valid non-zero AQI number. Never use pollutant_avg as AQI.
      const validRecord = response.data.records.find((r: CpcbRecord) => {
        const rawAqi = r.aqi ?? r.AQI;
        const num = Number(rawAqi);
        return !isNaN(num) && num > 0;
      });

      if (validRecord) {
        const observedAqi = Number(validRecord.aqi ?? validRecord.AQI);
        return {
          available: true,
          stationName: validRecord.station || validRecord.station_name,
          observedAqi,
          lastUpdated: validRecord.last_update,
          sourceNote: 'Official Central Pollution Control Board (CPCB) continuous monitoring station reading.',
        };
      }
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn('CPCB data adapter query failed, falling back to atmospheric model:', errorMsg);
  }

  return {
    available: false,
    sourceNote: 'No verified real-time CPCB station match found. Displaying high-resolution atmospheric model data.',
  };
}

export async function handler(event: HandlerEvent): Promise<HandlerResponse> {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: '',
    };
  }

  if (event.httpMethod !== 'GET') {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
  }

  const params = event.queryStringParameters || {};
  const latStr = params.lat;
  const lonStr = params.lon;
  const name = params.name || 'Selected Location';
  const country = params.country || '';
  const admin1 = params.admin1;

  if (!latStr || !lonStr) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Missing required lat or lon coordinates' }),
    };
  }

  const lat = parseFloat(latStr);
  const lon = parseFloat(lonStr);

  if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Invalid latitude or longitude coordinates' }),
    };
  }

  try {
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&hourly=us_aqi,pm10,pm2_5,nitrogen_dioxide,ozone&timezone=auto&forecast_days=5`;

    const response = await axios.get(url, { timeout: 8000 });
    const data = response.data;

    const currentData = data.current || {};
    const hourlyData = data.hourly || { time: [], us_aqi: [], pm2_5: [], pm10: [], ozone: [], nitrogen_dioxide: [] };

    const cpcbInfo = await fetchCPCBStationData(lat, lon, name);

    const usAqi = currentData.us_aqi != null ? Math.round(currentData.us_aqi) : null;
    const usAqiMeta = usAqi !== null ? getUsAqiCategory(usAqi) : null;

    const eurAqi = currentData.european_aqi != null ? Math.round(currentData.european_aqi) : undefined;
    const eurAqiCategory = eurAqi !== undefined ? getEuropeanAqiCategory(eurAqi) : undefined;

    const hourlyPoints: HourlyForecastPoint[] = [];
    const maxPoints = Math.min(hourlyData.time.length, 36);

    for (let i = 0; i < maxPoints; i++) {
      hourlyPoints.push({
        time: hourlyData.time[i],
        usAqi: hourlyData.us_aqi[i] != null ? Math.round(hourlyData.us_aqi[i]) : null,
        pm2_5: hourlyData.pm2_5[i] != null ? Math.round(hourlyData.pm2_5[i] * 10) / 10 : null,
        pm10: hourlyData.pm10[i] != null ? Math.round(hourlyData.pm10[i] * 10) / 10 : null,
        ozone: hourlyData.ozone[i] != null ? Math.round(hourlyData.ozone[i] * 10) / 10 : null,
        nitrogenDioxide: hourlyData.nitrogen_dioxide[i] != null ? Math.round(hourlyData.nitrogen_dioxide[i] * 10) / 10 : null,
      });
    }

    const dailyMap: Record<string, {
      aqiMax: number | null;
      pm25Sum: number; pm25Count: number;
      pm10Sum: number; pm10Count: number;
      o3Sum: number; o3Count: number;
      no2Sum: number; no2Count: number;
    }> = {};
    for (let i = 0; i < hourlyData.time.length; i++) {
      const dateStr = hourlyData.time[i].split('T')[0];
      if (!dailyMap[dateStr]) {
        dailyMap[dateStr] = {
          aqiMax: null,
          pm25Sum: 0, pm25Count: 0,
          pm10Sum: 0, pm10Count: 0,
          o3Sum: 0, o3Count: 0,
          no2Sum: 0, no2Count: 0,
        };
      }
      const aqiVal = hourlyData.us_aqi[i];
      if (aqiVal != null) {
        dailyMap[dateStr].aqiMax = dailyMap[dateStr].aqiMax !== null ? Math.max(dailyMap[dateStr].aqiMax, aqiVal) : aqiVal;
      }
      if (hourlyData.pm2_5[i] != null) {
        dailyMap[dateStr].pm25Sum += hourlyData.pm2_5[i];
        dailyMap[dateStr].pm25Count += 1;
      }
      if (hourlyData.pm10[i] != null) {
        dailyMap[dateStr].pm10Sum += hourlyData.pm10[i];
        dailyMap[dateStr].pm10Count += 1;
      }
      if (hourlyData.ozone[i] != null) {
        dailyMap[dateStr].o3Sum += hourlyData.ozone[i];
        dailyMap[dateStr].o3Count += 1;
      }
      if (hourlyData.nitrogen_dioxide[i] != null) {
        dailyMap[dateStr].no2Sum += hourlyData.nitrogen_dioxide[i];
        dailyMap[dateStr].no2Count += 1;
      }
    }

    const dailyForecast: DailyForecastPoint[] = Object.keys(dailyMap).slice(0, 5).map(dateStr => {
      const item = dailyMap[dateStr];
      const avgPm = item.pm25Count > 0 ? Math.round((item.pm25Sum / item.pm25Count) * 10) / 10 : null;
      const avgPm10 = item.pm10Count > 0 ? item.pm10Sum / item.pm10Count : null;
      const avgO3 = item.o3Count > 0 ? item.o3Sum / item.o3Count : null;
      const avgNo2 = item.no2Count > 0 ? item.no2Sum / item.no2Count : null;

      // Determine dominant pollutant by highest ratio against WHO 2021 reference (PM2.5: 15, PM10: 45, O3: 100, NO2: 25)
      const ratios: Array<{ name: string; ratio: number }> = [];
      if (avgPm !== null) ratios.push({ name: 'PM2.5', ratio: avgPm / 15 });
      if (avgPm10 !== null) ratios.push({ name: 'PM10', ratio: avgPm10 / 45 });
      if (avgO3 !== null) ratios.push({ name: 'O₃', ratio: avgO3 / 100 });
      if (avgNo2 !== null) ratios.push({ name: 'NO₂', ratio: avgNo2 / 25 });
      ratios.sort((a, b) => b.ratio - a.ratio);
      const dominantPollutant = ratios.length > 0 ? ratios[0].name : 'Unknown';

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

    const cpcbAqi = cpcbInfo.available && cpcbInfo.observedAqi ? cpcbInfo.observedAqi : undefined;
    const cpcbAqiCategory = cpcbAqi !== undefined ? getCpcbAqiCategory(cpcbAqi) : undefined;

    const payload: AirQualityPayload = {
      location: {
        name,
        latitude: lat,
        longitude: lon,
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
        pm2_5: {
          value: Math.round((currentData.pm2_5 ?? 0) * 10) / 10,
          unit: 'µg/m³',
        },
        pm10: {
          value: Math.round((currentData.pm10 ?? 0) * 10) / 10,
          unit: 'µg/m³',
        },
        nitrogenDioxide: {
          value: Math.round((currentData.nitrogen_dioxide ?? 0) * 10) / 10,
          unit: 'µg/m³',
        },
        sulphurDioxide: {
          value: Math.round((currentData.sulphur_dioxide ?? 0) * 10) / 10,
          unit: 'µg/m³',
        },
        ozone: {
          value: Math.round((currentData.ozone ?? 0) * 10) / 10,
          unit: 'µg/m³',
        },
        carbonMonoxide: {
          value: Math.round((currentData.carbon_monoxide ?? 0) * 10) / 10,
          unit: 'µg/m³',
        },
        timestamp: currentData.time || new Date().toISOString(),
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

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify(payload),
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error('Error fetching air quality in Netlify function:', errorMsg);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Failed to retrieve air quality data. Please try again.' }),
    };
  }
}

