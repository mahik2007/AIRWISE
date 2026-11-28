import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  Calendar, Sun, Briefcase, Sunset, Moon, ShieldAlert, 
  CheckCircle, ArrowRight, Clock, UserCheck, AlertTriangle 
} from 'lucide-react';
import { AirQualityPayload } from '../../types';

interface DailyPlannerProps {
  airQualityData?: AirQualityPayload;
  onLogImpact?: (title: string, category: 'commute' | 'indoor' | 'energy' | 'waste', co2Grams: number | null, pmGrams: number | null, isQuantified?: boolean) => void;
}

type PersonaType = 'student' | 'working_professional' | 'homemaker' | 'caregiver';

export const DailyPlanner: React.FC<DailyPlannerProps> = ({ airQualityData, onLogImpact }) => {
  const { t, i18n } = useTranslation();
  const [selectedPersona, setSelectedPersona] = useState<PersonaType>('working_professional');
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({});

  const currentAqi = airQualityData?.current?.usAqi;
  const isAqiAvailable = typeof currentAqi === 'number' && !isNaN(currentAqi);
  const isHighPollution = isAqiAvailable && currentAqi > 150;
  const cityName = airQualityData?.location?.name || (i18n.language === 'hi' ? 'आपका शहर' : 'your city');

  const toggleStep = (stepId: string, title: string) => {
    const isNowDone = !completedSteps[stepId];
    setCompletedSteps((prev) => ({ ...prev, [stepId]: isNowDone }));
    if (isNowDone && onLogImpact) {
      onLogImpact(title, 'indoor', null, null, false);
    }
  };

  // Find comparatively lower-AQI window from actual hourly forecast (never labelled completely safe)
  const validHourly = (airQualityData?.hourly || []).filter(
    (h): h is typeof h & { usAqi: number } => h.usAqi !== null && Number.isFinite(h.usAqi)
  );
  const lowestForecastPoint = validHourly.length > 0
    ? validHourly.reduce((min, cur) => (cur.usAqi < min.usAqi ? cur : min), validHourly[0])
    : null;

  const personas = [
    { id: 'student', title: t('planner.student'), desc: t('planner.studentDesc') },
    { id: 'working_professional', title: t('planner.working_professional'), desc: t('planner.working_professionalDesc') },
    { id: 'homemaker', title: t('planner.homemaker'), desc: t('planner.homemakerDesc') },
    { id: 'caregiver', title: t('planner.caregiver'), desc: t('planner.caregiverDesc') },
  ];

  // Persona routines grounded in pollution condition
  const getRoutineForPersona = (persona: PersonaType) => {
    const times: Record<PersonaType, [string, string, string, string]> = {
      student: ['06:30 AM - 08:00 AM', '11:00 AM - 01:00 PM', '04:30 PM - 06:00 PM', '08:00 PM - 10:00 PM'],
      working_professional: ['07:30 AM - 09:30 AM', '12:30 PM - 02:00 PM', '06:00 PM - 08:00 PM', '09:00 PM - 11:00 PM'],
      homemaker: ['07:00 AM - 09:00 AM', '12:00 PM - 03:00 PM', '05:00 PM - 07:00 PM', '08:30 PM - 10:30 PM'],
      caregiver: ['06:00 AM - 08:30 AM', '11:00 AM - 01:30 PM', '04:00 PM - 06:00 PM', '08:00 PM - 10:00 PM'],
    };
    const savingsMap: Record<PersonaType, Array<{ co2: number; pm: number }>> = {
      student: [{ co2: 300, pm: 0.05 }, { co2: 50, pm: 0.01 }, { co2: 100, pm: 0.02 }, { co2: 0, pm: 0.01 }],
      working_professional: [{ co2: 850, pm: 0.12 }, { co2: 200, pm: 0.03 }, { co2: 400, pm: 0.06 }, { co2: 150, pm: 0.01 }],
      homemaker: [{ co2: 50, pm: 0.02 }, { co2: 120, pm: 0.04 }, { co2: 80, pm: 0.02 }, { co2: 50, pm: 0.01 }],
      caregiver: [{ co2: 50, pm: 0.02 }, { co2: 0, pm: 0.01 }, { co2: 100, pm: 0.03 }, { co2: 60, pm: 0.03 }],
    };
    const icons = [Sun, Briefcase, Sunset, Moon];
    const prefixMap: Record<PersonaType, string> = {
      student: 'st',
      working_professional: 'wp',
      homemaker: 'hm',
      caregiver: 'cg',
    };

    return [1, 2, 3, 4].map((stepNum, idx) => {
      const stepKey = `step${stepNum}`;
      const base = `planner.routines.${persona}.${stepKey}`;
      const recKey = isHighPollution ? `${base}.recommendation_high` : `${base}.recommendation_normal`;
      return {
        id: `${prefixMap[persona]}-${stepNum}`,
        time: times[persona][idx],
        title: t(`${base}.title`),
        icon: icons[idx],
        recommendation: t(recKey, { defaultValue: t(`${base}.recommendation`) }),
        practicalStep: t(`${base}.practicalStep`),
        savings: savingsMap[persona][idx],
      };
    });
  };

  const routine = getRoutineForPersona(selectedPersona);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="p-6 rounded-3xl bg-[#0f1d16] border border-[#1e3828] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Calendar className="w-5 h-5 text-emerald-400" />
            <h2 className="text-xl font-bold text-slate-100">{t('planner.title')}</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {isAqiAvailable ? (
              <>
                {t('planner.dynamicSchedule')} <strong className="text-emerald-300">{cityName}</strong>{' '}
                (Current US AQI: <span className="font-bold text-slate-200">{currentAqi}</span>)
              </>
            ) : (
              <>
                {t('planner.baselineSchedule')} <strong className="text-emerald-300">{cityName}</strong>{' '}
                <span className="text-amber-400/90 font-medium">({t('planner.liveUnavailable')})</span>
              </>
            )}
          </p>
        </div>

        {isHighPollution && (
          <div className="flex items-center space-x-2 px-3.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-medium">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{t('planner.highSmogActive')}</span>
          </div>
        )}

        {!isAqiAvailable && (
          <div className="flex items-center space-x-2 px-3.5 py-1.5 rounded-xl bg-slate-800/60 border border-slate-700/50 text-slate-300 text-xs font-medium">
            <ShieldAlert className="w-4 h-4 flex-shrink-0 text-amber-400" />
            <span>{t('planner.liveUnavailable')}</span>
          </div>
        )}
      </div>

      {/* Persona Selection Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {personas.map((p) => {
          const isSelected = selectedPersona === p.id;
          return (
            <button
              key={p.id}
              onClick={() => setSelectedPersona(p.id as PersonaType)}
              className={`p-3.5 rounded-2xl border text-left transition-all ${
                isSelected
                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300 shadow-md shadow-emerald-950/40'
                  : 'bg-[#101e16] border-[#1e3828] text-slate-400 hover:text-slate-200 hover:bg-[#14261c]'
              }`}
            >
              <div className="font-bold text-sm text-slate-100">{p.title}</div>
              <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{p.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Timeline Routine */}
      <div className="space-y-4">
        {routine.map((item, index) => {
          const Icon = item.icon;
          const isDone = !!completedSteps[item.id];

          return (
            <div
              key={item.id}
              className={`p-5 rounded-3xl border transition-all ${
                isDone
                  ? 'bg-[#0a1610] border-emerald-500/30 opacity-90'
                  : 'bg-[#0f1d16] border-[#1e3828] hover:border-emerald-500/30'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                <div className="flex items-center space-x-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[11px] font-mono text-emerald-400/90 font-semibold">{item.time}</span>
                    <h3 className="text-sm font-bold text-slate-100">{item.title}</h3>
                  </div>
                </div>

                <button
                  onClick={() => toggleStep(item.id, item.title)}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    isDone
                      ? 'bg-emerald-500 text-slate-950 shadow-sm'
                      : 'bg-[#162a1f] text-slate-300 hover:bg-emerald-500/20 hover:text-emerald-300 border border-[#234331]'
                  }`}
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>{isDone ? t('planner.completedLogged') : t('planner.markDone')}</span>
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#14261c] border border-[#203c2a] space-y-2 text-xs">
                <p className="text-slate-200 leading-relaxed font-medium">
                  {item.recommendation}
                </p>
                <div className="text-[11px] text-slate-400 flex items-start space-x-1.5">
                  <strong className="text-emerald-400">{t('planner.action')}</strong>
                  <span>{item.practicalStep}</span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 px-1">
                <span>{lowestForecastPoint ? `${t('planner.lowestForecastWindow', 'Lowest forecast AQI window')}: ${new Date(lowestForecastPoint.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (US AQI ~${lowestForecastPoint.usAqi} — ${t('planner.modelEstimate', 'model estimate')})` : t('planner.forecastWindowUnavailable', 'Hourly forecast window unavailable')}</span>
                <span className="text-slate-400 font-mono">{t('planner.exposureAction', 'Exposure reduction')}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

