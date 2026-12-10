'use strict';
const { buildGeminiNaturalnessReviewPrompt, parseGeminiNaturalnessReview } = require('./gemini-cognition');
const { createProviderBudget } = require('./provider-budget');
const MODEL = '@cf/qwen/qwen3-30b-a3b-fp8';
// 2026-11-03 official tariff: 4625/M input + 30475/M output neurons.
// <=8000 UTF-8 prompt bytes + framing and 512 output tokens are conservatively
// reserved as 100 neurons. No refund on timeout. Pin model when using this bound.
const RESERVED_NEURONS = 100;

function createCloudflareReview({ enabled = false, accounts = [], repository, dailyCalls = 60,
    dailyNeurons = 6000, fetchImpl = (...args) => fetch(...args), now = Date.now } = {}) {
    const seen = new Set();
    const slots = enabled ? accounts.map(slot => ({ accountId: slot?.accountId, token: slot?.token, freeConfirmed: slot?.freeConfirmed })).filter(slot => {
        if (!slot?.token || !/^[a-f0-9]{32}$/i.test(slot.accountId || '') || slot.freeConfirmed !== true || seen.has(slot.accountId)) return false;
        seen.add(slot.accountId); return true;
    }) : [];
    const budget = createProviderBudget({ repository, now });
    const calls = Math.max(0, Math.min(80, Math.floor(Number(dailyCalls) || 0)));
    const neurons = Math.max(0, Math.min(8000, Math.floor(Number(dailyNeurons) || 0)));
    async function reviewResponse(input) {
        if (!slots.length || !input?.reply) return null;
        if (String(input.userMsg || '').length > 3000 || input.reply.length > 2600) return null;
        const prompt = buildGeminiNaturalnessReviewPrompt(input);
        // Do not silently truncate the current message or a critical constraint.
        if (Buffer.byteLength(prompt, 'utf8') > 8000) return null;
        for (const slot of slots) {
            if (slot.disabled || slot.retryAt > now()) continue;
            let reserved = false;
            try {
                await budget.reserve({ provider: 'cloudflare', account: slot.accountId,
                    dailyCalls: calls, dailyUnits: neurons, units: RESERVED_NEURONS, perMinute: 6 });
                reserved = true;
                const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${slot.accountId}/ai/run/${MODEL}`, {
                    method: 'POST', signal: AbortSignal.timeout(4500),
                    headers: { Authorization: `Bearer ${slot.token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ messages: [{ role: 'user', content: prompt + '\n/no_think' }], max_tokens: 512, temperature: 0 })
                });
                if (!response.ok) {
                    slot.disabled = [401, 403, 404].includes(response.status);
                    slot.retryAt = now() + ([402, 429].includes(response.status) ? 86400000 : 300000);
                    await budget.fail('cloudflare', slot.accountId, response.status);
                    continue;
                }
                const body = await response.json();
                const result = body.result;
                const choice = result?.choices?.[0];
                if (body.success === false || (choice?.finish_reason && choice.finish_reason !== 'stop')) return null;
                const text = choice?.message?.content ?? result?.response;
                if (typeof text !== 'string' || text.length > 6000) return null;
                const parsed = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, ''));
                if (!parsed || typeof parsed.shouldRewrite !== 'boolean' || !Number.isFinite(parsed.score) ||
                    parsed.score < 0 || parsed.score > 1 || !Number.isFinite(parsed.confidence) || parsed.confidence < 0 || parsed.confidence > 1 ||
                    !Array.isArray(parsed.evidence) || !Array.isArray(parsed.problems)) return null;
                const analysis = parseGeminiNaturalnessReview({ candidates: [{ content: { parts: [{ text }] } }] });
                if (!analysis) return null;
                // A critic may request a rewrite only with a literal anchor in
                // the current input/draft. It cannot invent an event to repair.
                if (analysis.shouldRewrite && !analysis.evidence.some(q => q.length >= 8 && (input.reply.includes(q) || input.userMsg?.includes(q)))) return null;
                return { provider: 'cloudflare', model: MODEL, analysis };
            } catch (error) {
                slot.retryAt = now() + (error.message === 'provider_rate_limit' ? 60000 : 300000);
                if (reserved) await budget.fail('cloudflare', slot.accountId, 0).catch(() => {});
            }
        }
        return null; // Existing draft and Gemini fallback remain available.
    }
    return { enabled: slots.length > 0, reviewResponse,
        status: () => ({ enabled: slots.length > 0, accounts: slots.length, model: MODEL, dailyCalls: calls,
            dailyReservedNeurons: neurons, reservedPerCall: RESERVED_NEURONS, perMinute: 6 }) };
}
module.exports = { createCloudflareReview, MODEL, RESERVED_NEURONS };
