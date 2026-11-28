# AIRWISE — Urban Air Quality Intelligence Platform

**Hack2Skill PromptWars Virtual — Main Challenge 06: Urban Air Quality Assistant**

AIRWISE is a bilingual (English & Hindi), scientifically grounded urban air quality intelligence and decision-support platform. It translates real-time atmospheric dispersion data and optional ground-station telemetry into actionable daily routines, indoor protection guidance, low-emission commute comparisons, and grounded AI recommendations.

---

## Problem Statement

Urban air pollution in Indian cities creates a daily decision gap: citizens often lack clear, localized, and scientifically accurate guidance on when it is safe to go outdoors, what respiratory protection is appropriate, how to manage indoor air, and how their commute choices affect emissions. Raw AQI numbers alone do not tell a student, working professional, homemaker, or caregiver what to do next.

---

## Core Features

1. **Environmental Intelligence Dashboard**: Displays US EPA AQI, European AQI, and (when configured) Indian CPCB NAQI with explicit data-provenance badges (Observed Ground Station vs. Atmospheric Dispersion Model). Includes a 6-pollutant WHO 2021 guideline comparison matrix with averaging-period compatibility checks, a 24–36 hour diurnal forecast chart (US AQI and PM2.5 modes), and a 5-day synoptic outlook.
2. **AI Air-Quality Assistant (AIRWISE AI)**: Powered by OpenRouter (`google/gemini-3.8-flash` default) with strict grounding rules (never fabricates readings, never diagnoses medical conditions, discloses missing telemetry) and a deterministic rule-based fallback engine across 5 intent categories in both English and Hindi.
3. **Personalised Daily Planner**: Dynamic, AQI-conditional daily schedules tailored for 4 personas (Student, Working Professional, Homemaker, Caregiver) with localized English and Hindi routines.
4. **Indoor Air Guardian**: Room-specific protection guidance (ventilation timing, kitchen source control, dust reduction) and an interactive Room-Volume CADR Calculator (`Room Area × 2.8m × 4.5 ACH`). Explicitly discloses that indoor air is unmonitored by sensors.
5. **Green Choice Engine**: Transparent transport emissions comparison (Electric Metro, Public Bus, Carpool, Two-Wheeler, Solo Car, Cycle/Walk, WFH) using documented ARAI/DEFRA/CPCB factors, plus a full bilingual trade-off matrix.
6. **My Impact Tracker**: Persistent `localStorage` activity log tracking completed actions and estimated CO₂/PM2.5 avoided.
7. **Bilingual Interface (English & Hindi)**: Full English and Hindi (Devanagari) localisation across all modules, charts, and AI fallback responses.

---

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Frontend: React 19 + TypeScript + Vite 8 + Tailwind CSS   │
│  i18n: react-i18next (EN / HI) | Charts: Recharts          │
└──────────────────────────┬──────────────────────────────────┘
                           │ /api/*
┌──────────────────────────▼──────────────────────────────────┐
│  Serverless API: Netlify Functions (TypeScript + Zod 4.6.7) │
│  • air-quality.ts   • chat.ts   • geocode.ts                │
│  • calculator-transport.ts                                  │
│  (Optional Express backend in backend/ for local dev)       │
└──────┬───────────────────┬───────────────────────┬──────────┘
       │                   │                       │
       ▼                   ▼                       ▼
┌──────────────┐   ┌──────────────┐       ┌──────────────────┐
│ Open-Meteo   │   │ OpenRouter AI│       │ CPCB data.gov.in │
│ CAMS Model   │   │ 2.5 Flash    │       │ (Optional API Key)│
└──────────────┘   └──────────────┘       └──────────────────┘
```

---

## Data Sources & Scientific Methodology

- **Open-Meteo / CAMS**: Uses the Copernicus Atmosphere Monitoring Service (ECMWF) atmospheric chemical transport model for hourly and current `us_aqi`, `european_aqi`, `pm2_5`, `pm10`, `carbon_monoxide`, `nitrogen_dioxide`, `sulphur_dioxide`, and `ozone`. Clearly labelled as **Atmospheric Dispersion Model**, never as ground-station observations.
- **CPCB Integration**: Optional adapter (`DATA_GOV_IN_API_KEY`) queries `api.data.gov.in` for official CPCB station readings. Only displays "Ground Station Observation" when a valid station name and non-zero AQI are returned.
- **WHO 2021 Guidelines**: Compares pollutants against WHO 2021 thresholds (PM2.5: 15 µg/m³ 24-h, PM10: 45 µg/m³ 24-h, NO₂: 25 µg/m³ 24-h, O₃: 100 µg/m³ 8-h max, SO₂: 40 µg/m³ 24-h, CO: 4 mg/m³ 24-h). When 1-hour model readings cannot be directly compared to 24-hour/8-hour guidelines, AIRWISE displays **Reference Only** instead of misleading exceedance ratios.
- **Missing-Data Integrity**: Missing AQI or hourly values are represented as `null` rather than coerced to `0`, preventing unavailable data from being labelled "Good".
- **Emission Factors**: Transport comparisons use typical urban factors sourced from ARAI, UK DEFRA, and CPCB (e.g., Solo Car ~180 g CO₂/km, Metro ~15 g CO₂/km).

---

## Security & Privacy

- **Input Validation**: All API endpoints validate payloads with **Zod 4.6.7** (0 known vulnerabilities across root, backend, and frontend).
- **API Key Isolation**: `OPENROUTER_API_KEY` and `DATA_GOV_IN_API_KEY` are accessed strictly server-side.
- **Rate Limiting**: IP-based sliding window (30 requests/minute per container) on `/api/chat`.
- **Privacy**: No user accounts, no server-side personal data storage, and no tracking.

---

## Local Development & Testing

```bash
# 1. Install dependencies
npm ci
cd backend && npm ci
cd ../frontend && npm ci

# 2. Run tests (87 tests total: 44 backend + 43 frontend)
cd backend && npm test
cd ../frontend && npx vitest run

# 3. Typecheck, lint, and production build
cd frontend && npx tsc --noEmit && npm run lint && npm run build
```

Environment variables (`.env` / Netlify Dashboard):
- `OPENROUTER_API_KEY` — OpenRouter API key (server-side only; optional, with deterministic fallback if absent)
- `OPENROUTER_MODEL` — OpenRouter model ID (defaults to `google/gemini-3.8-flash`)
- `DATA_GOV_IN_API_KEY` — Optional CPCB station API key

---

## Limitations

- Open-Meteo/CAMS provides modelled atmospheric data, not physical ground-station measurements.
- Official CPCB station readings require a `DATA_GOV_IN_API_KEY` (not bundled).
- Serverless rate limiting is per-container rather than globally distributed.
- Indoor air quality is not measured by connected sensors; outdoor AQI is used as contextual reference.
- Transport emission factors represent typical urban averages, not per-vehicle telemetry.
