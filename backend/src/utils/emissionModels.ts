/**
 * Defensible emission factors based on standardized transport GHG research:
 * Sources:
 * - UK DEFRA / BEIS Greenhouse gas reporting: conversion factors
 * - Central Pollution Control Board (CPCB) vehicular emission profiles
 * - ARAI (Automotive Research Association of India) emission metrics
 * 
 * Approximate typical urban travel factors:
 * - Petrol/Diesel Private Car (solo): ~180 g CO2/km, ~0.03 g PM2.5/km
 * - Two-wheeler (Motorbike/Scooter solo): ~75 g CO2/km, ~0.015 g PM2.5/km
 * - Shared Cab / Carpool (2-3 people): ~65 g CO2/km per person, ~0.01 g PM2.5/km
 * - Public Bus (average occupancy): ~35 g CO2/km per person, ~0.005 g PM2.5/km
 * - Metro / Electric Rail: ~15 g CO2/km per person, ~0.001 g PM2.5/km
 * - Cycling / Walking / Active mobility: 0 g CO2/km, 0 g PM2.5/km
 */

export interface TransportComparison {
  distanceKm: number;
  modeA: string;
  modeB: string;
  co2SavedGrams: number;
  pm25SavedGrams: number;
  explanation: string;
  assumptions: string;
}

const EMISSION_FACTORS: Record<string, { co2PerKm: number; pm25PerKm: number; label: string }> = {
  car_solo: { co2PerKm: 180, pm25PerKm: 0.030, label: 'Solo Private Car' },
  carpool: { co2PerKm: 65, pm25PerKm: 0.010, label: 'Carpool (3 people)' },
  two_wheeler: { co2PerKm: 75, pm25PerKm: 0.015, label: 'Motorbike / Scooter' },
  bus: { co2PerKm: 35, pm25PerKm: 0.005, label: 'City Bus Transit' },
  metro: { co2PerKm: 15, pm25PerKm: 0.001, label: 'Electric Metro Rail' },
  cycle_walk: { co2PerKm: 0, pm25PerKm: 0.000, label: 'Cycle / Walking' },
  wfh: { co2PerKm: 0, pm25PerKm: 0.000, label: 'Remote / WFH (Zero commute)' },
};

export function calculateTripSavings(
  baselineMode: string,
  alternativeMode: string,
  distanceKm: number
): TransportComparison {
  const base = EMISSION_FACTORS[baselineMode];
  const alt = EMISSION_FACTORS[alternativeMode];
  if (!base) {
    throw new Error(`Unsupported baseline transport mode: ${baselineMode}`);
  }
  if (!alt) {
    throw new Error(`Unsupported alternative transport mode: ${alternativeMode}`);
  }
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 500) {
    throw new Error(`Invalid trip distance: ${distanceKm} km (must be between 0 and 500 km)`);
  }

  const co2Base = base.co2PerKm * distanceKm;
  const co2Alt = alt.co2PerKm * distanceKm;
  const co2Saved = Math.max(0, co2Base - co2Alt);

  const pm25Base = base.pm25PerKm * distanceKm;
  const pm25Alt = alt.pm25PerKm * distanceKm;
  const pm25Saved = Math.max(0, pm25Base - pm25Alt);

  return {
    distanceKm,
    modeA: base.label,
    modeB: alt.label,
    co2SavedGrams: Math.round(co2Saved * 10) / 10,
    pm25SavedGrams: Math.round(pm25Saved * 1000) / 1000,
    explanation: `Switching a one-way ${distanceKm} km trip from ${base.label} to ${alt.label} avoids estimated tailpipe emissions of approx ${(co2Saved / 1000).toFixed(2)} kg CO2e.`,
    assumptions: 'One-way trip estimate (g CO2e/passenger-km, tailpipe/tank-to-wheel). Sources: UK DEFRA 2023/2024 Conversion Factors (gov.uk/government/collections/government-conversion-factors-for-company-reporting) & ARAI/CPCB India urban fleet averages (1 pax car, 3 pax carpool, avg city bus/metro occupancy).',
  };
}

