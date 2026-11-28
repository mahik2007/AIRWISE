import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  Bot, Send, User, Sparkles, AlertCircle, CheckCircle2, 
  HelpCircle, ShieldAlert, CornerDownRight, Loader2 
} from 'lucide-react';
import { sendChatMessage } from '../../services/api';
import { AirQualityPayload, ChatMessage, ChatRecommendationResponse } from '../../types';

interface AIAssistantProps {
  airQualityData?: AirQualityPayload;
  defaultPrompt?: string;
}

export const AIAssistant: React.FC<AIAssistantProps> = ({ airQualityData, defaultPrompt }) => {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language?.startsWith('hi') ? 'hi' : 'en';

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'init-1',
      role: 'assistant',
      recommendation: {
        recommendation: t('assistant.defaultWelcome', { location: airQualityData?.location.name || 'your area' }),
        whyItMatters: t('assistant.whyItMatters'),
        practicalSteps: [
          currentLang === 'hi' ? 'बाहरी व्यायाम के लिए सबसे सुरक्षित घंटों के बारे में पूछें।' : 'Ask me about the best hours for outdoor exercise.',
          currentLang === 'hi' ? 'घर की हवा साफ रखने और सही वेंटिलेशन के तरीके जानें।' : 'Get indoor air purification and ventilation hacks.',
          currentLang === 'hi' ? 'अपने दैनिक आवागमन के लिए कम उत्सर्जन वाले विकल्प खोजें।' : 'Explore low-emission transit alternatives for your daily commute.',
        ],
        expectedBenefit: t('assistant.benefit'),
        relevantLimitations: t('assistant.limitations'),
      },
      timestamp: new Date().toISOString(),
    },
  ]);

  const [input, setInput] = useState(defaultPrompt || '');
  const [loading, setLoading] = useState(false);
  const [hasPurifier, setHasPurifier] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<'student' | 'working_professional' | 'homemaker' | 'caregiver' | 'general'>('general');

  const suggestedPrompts = currentLang === 'hi' ? [
    'क्या आज सुबह बाहर दौड़ना सुरक्षित है?',
    'सर्दियों के गंभीर स्मॉग के दौरान बच्चों को कैसे सुरक्षित रखें?',
    'आज घर में खिड़कियां खोलने का सबसे अच्छा समय क्या है?',
    'दफ्तर जाने के लिए कम प्रदूषण वाला रास्ता या साधन सुझाएं।',
    'क्या घरेलू पौधे वास्तव में PM2.5 हटाते हैं या मुझे HEPA फिल्टर लेना चाहिए?',
  ] : [
    'Is it safe to go for a morning run today?',
    'How can I protect my children during severe winter smog?',
    'What is the best time to ventilate my home today?',
    'Suggest a low-emission commute to work.',
    'Do indoor plants actually remove PM2.5 or should I get a HEPA filter?',
  ];

  const handleSend = async (messageText?: string) => {
    const textToSend = messageText || input;
    if (!textToSend.trim() || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: textToSend.trim(),
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const response = await sendChatMessage({
        message: userMsg.content || '',
        locale: currentLang,
        location: airQualityData ? {
          name: airQualityData.location.name,
          latitude: airQualityData.location.latitude,
          longitude: airQualityData.location.longitude,
          country: airQualityData.location.country,
        } : undefined,
        airQuality: airQualityData ? {
          usAqi: airQualityData.current.usAqi ?? undefined,
          usAqiCategory: airQualityData.current.usAqiCategory ?? undefined,
          europeanAqi: airQualityData.current.europeanAqi,
          pm2_5: airQualityData.current.pm2_5.value ?? undefined,
          pm10: airQualityData.current.pm10.value ?? undefined,
          nitrogenDioxide: airQualityData.current.nitrogenDioxide.value ?? undefined,
          dataSource: airQualityData.current.dataSource,
          isObservedStation: airQualityData.current.isObservedStation,
        } : undefined,
        lifestyle: {
          userRole,
          hasVulnerableFamilyMembers: userRole === 'caregiver',
          indoorPurifierAvailable: hasPurifier,
        },
      });

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        recommendation: response,
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      console.error(err);
      const fallbackMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content: t('assistant.errorNetwork'),
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, fallbackMsg]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header Banner */}
      <div className="p-5 rounded-3xl bg-[#0f1d16] border border-[#1e3828] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-slate-950 font-bold shadow-md">
              <Sparkles className="w-4 h-4" />
            </div>
            <h2 className="text-lg font-bold text-slate-100">{t('assistant.title')}</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {t('assistant.subtitle')} •{' '}
            <strong className="text-emerald-300">
              {airQualityData?.location.name || 'Selected City'} ({t('dashboard.scaleUsaqi')}: {airQualityData?.current.usAqi ?? 'N/A'})
            </strong>
          </p>
        </div>

        {/* Persona Switcher & Purifier Toggle */}
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={hasPurifier}
              onChange={(e) => setHasPurifier(e.target.checked)}
              className="accent-emerald-400 rounded"
              aria-label={t('assistant.hasPurifier', 'Air purifier available')}
            />
            <span>{t('assistant.hasPurifier', 'Air purifier available')}</span>
          </label>
          <div className="flex items-center space-x-2 bg-[#14261c] p-1.5 rounded-xl border border-[#213e2c]">
          <label htmlFor="assistant-user-role" className="text-[11px] text-slate-400 pl-2">{t('assistant.roleLabel')}</label>
          <select
            id="assistant-user-role"
            value={userRole}
            onChange={(e) => setUserRole(e.target.value as 'student' | 'working_professional' | 'homemaker' | 'caregiver' | 'general')}
            className="bg-[#0b140f] text-xs text-emerald-300 font-medium py-1 px-2.5 rounded-lg border border-[#1c3525] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <option value="general">{t('assistant.roleGeneral')}</option>
            <option value="student">{t('assistant.roleStudent')}</option>
            <option value="working_professional">{t('assistant.roleProfessional')}</option>
            <option value="homemaker">{t('assistant.roleHomemaker')}</option>
            <option value="caregiver">{t('assistant.roleCaregiver')}</option>
          </select>
          </div>
        </div>
      </div>

      {/* Chat Messages Log */}
      <section aria-label="Conversation with AirWise Assistant" aria-live="polite" className="space-y-4 min-h-[400px]">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex items-start space-x-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'assistant' && (
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center flex-shrink-0 mt-1">
                <Bot className="w-4 h-4" />
              </div>
            )}

            <div
              className={`max-w-2xl rounded-2xl p-4 sm:p-5 text-sm ${
                msg.role === 'user'
                  ? 'bg-emerald-600/30 border border-emerald-500/40 text-slate-100'
                  : 'bg-[#101e16] border border-[#1e3828] text-slate-200'
              }`}
            >
              {msg.content && <p className="leading-relaxed">{msg.content}</p>}

              {msg.recommendation && (
                <div className="space-y-3.5">
                  {/* Primary Recommendation */}
                  <div className="flex items-start space-x-2 text-emerald-300 font-semibold text-sm leading-snug">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span>{msg.recommendation.recommendation}</span>
                  </div>

                  {/* Why it Matters */}
                  <div className="p-3 rounded-xl bg-[#14261c] border border-[#213c2c] text-xs text-slate-300 leading-relaxed">
                    <strong className="text-slate-100 block mb-1">{t('assistant.whyHeading')}:</strong>
                    {msg.recommendation.whyItMatters}
                  </div>

                  {/* Practical Steps */}
                  {msg.recommendation.practicalSteps.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <span className="text-xs font-bold text-slate-200 block">{t('assistant.stepHeading')}:</span>
                      <ul className="space-y-1.5">
                        {msg.recommendation.practicalSteps.map((step, idx) => (
                          <li key={idx} className="flex items-start space-x-2 text-xs text-slate-300">
                            <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[10px] font-mono flex-shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Expected Benefit */}
                  <div className="text-xs text-teal-300 bg-teal-950/20 p-2.5 rounded-lg border border-teal-500/20">
                    <strong className="text-teal-200">{t('assistant.benefitHeading')}: </strong>
                    {msg.recommendation.expectedBenefit}
                  </div>

                  {/* Relevant Limitations */}
                  <div className="text-[11px] text-slate-400 flex items-start space-x-1.5 pt-1">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-slate-300">{t('assistant.limitHeading')}: </strong>
                      {msg.recommendation.relevantLimitations}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {msg.role === 'user' && (
              <div className="w-8 h-8 rounded-xl bg-slate-700/40 border border-slate-600 text-slate-200 flex items-center justify-center flex-shrink-0 mt-1">
                <User className="w-4 h-4" />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div className="p-3.5 rounded-2xl bg-[#101e16] border border-[#1e3828] text-xs text-slate-400 flex items-center space-x-2">
              <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
              <span>{t('assistant.thinking')}</span>
            </div>
          </div>
        )}
      </section>

      {/* Suggested Quick Prompts */}
      <div className="space-y-1.5">
        <span className="text-[11px] text-slate-500 block">{t('assistant.suggestedTitle')}</span>
        <div className="flex flex-wrap gap-2">
          {suggestedPrompts.map((p) => (
            <button
              key={p}
              onClick={() => handleSend(p)}
              disabled={loading}
              className="text-xs px-3 py-1.5 rounded-xl bg-[#122218] hover:bg-emerald-500/20 text-slate-300 hover:text-emerald-300 border border-[#203728] transition-all text-left"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Input Form */}
      <form onSubmit={(e) => { e.preventDefault(); handleSend(); }} className="relative">
        <label htmlFor="assistant-query-input" className="sr-only">
          {t('assistant.inputPlaceholder', 'Ask about air quality precautions')}
        </label>
        <textarea
          id="assistant-query-input"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={t('assistant.inputPlaceholder')}
          className="w-full p-3.5 pr-20 rounded-2xl bg-[#0f1d16] border border-[#1f3a29] text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-all resize-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label={t('assistant.btnSend', 'Send message')}
          className="absolute right-3 bottom-3.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center space-x-1.5 transition-all shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <span>{t('assistant.btnSend')}</span>
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
};

