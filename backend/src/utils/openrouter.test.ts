import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handler as chatHandler } from '../netlify/functions/chat.js';
import { generateChatRecommendation } from '../services/geminiService.js';

describe('OpenRouter AI Integration & Fallback Safeguards', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.OPENROUTER_API_KEY = 'sk-or-test-secret-key-do-not-leak';
    delete process.env.OPENROUTER_MODEL;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  const validMockPayload = {
    recommendation: 'Wear a fitted N95 respirator outdoors.',
    whyItMatters: 'PM2.5 penetrates deep into the lungs.',
    practicalSteps: ['Check hourly AQI', 'Keep windows closed'],
    expectedBenefit: 'Reduces particulate inhalation exposure.',
    relevantLimitations: 'Indoor air is unmonitored.',
  };

  it('calls OpenRouter endpoint with Bearer auth and default google/gemini-3.8-flash model', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify(validMockPayload) } }],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await chatHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: 'Should I wear a mask?',
        location: { name: 'Delhi', country: 'India' },
        airQuality: { usAqi: 210, usAqiCategory: 'Very Unhealthy', pm2_5: 135 },
      }),
    });

    expect(res.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.method).toBe('POST');
    expect(init.headers['Authorization']).toBe('Bearer sk-or-test-secret-key-do-not-leak');
    const sentBody = JSON.parse(init.body);
    expect(sentBody.model).toBe('google/gemini-3.8-flash');
    expect(sentBody.response_format).toEqual({ type: 'json_object' });

    const body = JSON.parse(res.body);
    expect(body).toEqual(validMockPayload);
    expect(res.body).not.toContain('sk-or-test-secret-key-do-not-leak');
  });

  it('respects custom OPENROUTER_MODEL env var in backend service', async () => {
    process.env.OPENROUTER_MODEL = 'google/gemini-3.8-flash-lite';
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify(validMockPayload) } }],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await generateChatRecommendation({
      userMessage: 'Is it safe to jog?',
      location: { name: 'Mumbai' },
      airQuality: { usAqi: 120 },
    });

    expect(result).toEqual(validMockPayload);
    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sentBody.model).toBe('google/gemini-3.8-flash-lite');
  });

  it('falls back to deterministic advisory when OPENROUTER_API_KEY is missing', async () => {
    delete process.env.OPENROUTER_API_KEY;
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await chatHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: 'What mask should I wear?',
        location: { name: 'Delhi' },
        airQuality: { usAqi: 220 },
      }),
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.relevantLimitations).toContain('[Rule-Based Fallback Advisory]');
  });

  it.each([401, 402, 403, 429, 500, 503])('falls back gracefully on HTTP %i without leaking secrets', async (status) => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status,
      json: async () => ({ error: 'Provider error' }),
    }) as unknown as typeof fetch;

    const res = await chatHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: 'Can I run outside?',
        location: { name: 'Delhi' },
        airQuality: { usAqi: 230 },
        locale: 'hi',
      }),
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.recommendation).toMatch(/[\u0900-\u097F]/);
    expect(res.body).not.toContain('sk-or-test-secret-key-do-not-leak');
  });

  it('falls back on malformed JSON or incomplete schema from OpenRouter', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: 'not valid json {{{' } }],
      }),
    }) as unknown as typeof fetch;

    const res = await chatHandler({
      httpMethod: 'POST',
      body: JSON.stringify({
        message: 'When should I ventilate?',
        location: { name: 'Delhi' },
      }),
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.relevantLimitations).toContain('[Rule-Based Fallback Advisory]');
  });

  it('falls back on network failure / abort timeout', async () => {
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr) as unknown as typeof fetch;

    const result = await generateChatRecommendation({
      userMessage: 'Should I wear an N95?',
      location: { name: 'Delhi' },
      airQuality: { usAqi: 190 },
    });

    expect(result.relevantLimitations).toContain('[Rule-Based Fallback Advisory]');
  });
});

