'use strict';
const { digest } = require('./runtime-store');

// Search is a retrieval capability, not a text-model role. A retired Compound
// cannot be replaced by an arbitrary chat model claiming it searched the web.
function createWebSearch({ tavilyKey = '', exaKeys = [], exaEnabled = false, dailyExaLimit = 40,
    exaAccountIds = [], dailyExaAccountLimit = 20, monthlyExaAccountMicros = 6000000,
    repository, fetchImpl = (...args) => fetch(...args), now = Date.now } = {}) {
    const slots = [
        ...(tavilyKey ? [{ provider: 'tavily', key: tavilyKey }] : []),
        ...(exaEnabled ? [...new Set(exaKeys.filter(Boolean))].slice(0, 2).map(key => ({ provider: 'exa', key,
            // Explicit stable account label, not the credential: rotating a key
            // must not grant a new budget. Unknown accounts share one ceiling.
            account: digest(exaAccountIds[exaKeys.indexOf(key)] || 'shared').slice(0, 24) })) : [])
    ];
    const limit = Number.isFinite(Number(dailyExaLimit)) ? Math.max(0, Math.min(100, Math.floor(Number(dailyExaLimit)))) : 40;
    const accountLimit = Math.max(0, Math.min(100, Number(dailyExaAccountLimit) || 0));
    const monthlyLimit = Math.max(0, Math.min(8000000, Number(monthlyExaAccountMicros) || 0));
    async function reserveExa(slot) {
        if (!repository || !limit) throw new Error('search_budget_unavailable');
        const day = new Date(now()).toISOString().slice(0, 10);
        const month = day.slice(0, 7);
        // One shared budget, not one per key. Persist before attempting a call;
        // timeout/ambiguous failure also counts and restarting cannot reset it.
        await repository.update('__runtime_budget__', 'budget', 'exa-search', old => {
            if (old?.day > day) throw new Error('search_clock_rollback');
            const used = old?.day === day ? old.used : 0;
            if (!Number.isFinite(used) || used < 0) throw new Error('search_budget_unavailable');
            if (used >= limit) throw new Error('search_daily_budget');
            const accounts = { ...(old?.accounts || {}) }, account = accounts[slot.account] || {};
            if (account.month > month || account.day > day || account.lastReservedAt > now()) throw new Error('search_clock_rollback');
            if (account.disabled || account.retryAt > now()) throw new Error('search_account_cooldown');
            const calls = account.day === day ? Number(account.calls) : 0;
            const micros = account.month === month ? Number(account.micros) : 0;
            if (![calls, micros].every(n => Number.isFinite(n) && n >= 0)) throw new Error('search_budget_unavailable');
            const starts = (Array.isArray(account.starts) ? account.starts : []).filter(t => t > now() - 1000);
            if (starts.length >= 4) throw new Error('search_rate_limit');
            // Auto + five highlights costs $0.007 at the checked tariff.
            // Reserve $0.01 with no refund, leaving room for price variation.
            if (calls >= accountLimit || micros + 10000 > monthlyLimit) throw new Error('search_account_budget');
            accounts[slot.account] = { day, month, calls: calls + 1, micros: micros + 10000,
                lastReservedAt: now(), starts: [...starts, now()] };
            return { day, used: used + 1, accounts };
        });
    }
    async function search(query, signal) {
        if (typeof query !== 'string' || !query.trim() || query.length > 2000) return null;
        for (const slot of slots) {
            signal?.throwIfAborted();
            if (slot.retryAt > now() || slot.disabled) continue;
            try {
                if (slot.provider === 'exa') await reserveExa(slot);
                const exa = slot.provider === 'exa';
                const response = await fetchImpl(exa ? 'https://api.exa.ai/search' : 'https://api.tavily.com/search', {
                    method: 'POST',
                    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(9000)]) : AbortSignal.timeout(9000),
                    headers: { 'Content-Type': 'application/json', ...(exa ? { 'x-api-key': slot.key } : {}) },
                    body: JSON.stringify(exa
                        ? { query, type: 'auto', numResults: 5, contents: { highlights: true } }
                        : { api_key: slot.key, query, search_depth: 'advanced', max_results: 5, include_answer: false, include_raw_content: false })
                });
                if (!response.ok) {
                    slot.lastError = `http_${response.status}`;
                    if ([401, 403].includes(response.status)) slot.disabled = true;
                    // Credit exhaustion is not a cue to buy credits or retry rapidly.
                    slot.retryAt = now() + (response.status === 402 ? 24 * 60 * 60 * 1000 : 5 * 60 * 1000);
                    if (exa) await repository.update('__runtime_budget__', 'budget', 'exa-search', old => ({ ...old,
                        accounts: { ...old.accounts, [slot.account]: { ...old.accounts[slot.account],
                            retryAt: slot.retryAt, disabled: Boolean(slot.disabled) } }
                    }));
                    continue;
                }
                const data = await response.json();
                const results = (Array.isArray(data.results) ? data.results : []).filter(item => {
                    try { return ['https:', 'http:'].includes(new URL(item.url).protocol); } catch { return false; }
                }).slice(0, 5);
                if (!results.length) { slot.lastError = 'empty_results'; continue; }
                slot.lastError = null;
                return `Fontes recuperadas via ${slot.provider} (trechos, não confirmação independente):\n\n` + results.map(item =>
                    `[${String(item.title || '').slice(0, 180)}] ${item.url}\n${String(item.content || item.text || (Array.isArray(item.highlights) ? item.highlights.join('\n') : '')).slice(0, 1000)}`
                ).join('\n\n');
            } catch (error) {
                if (signal?.aborted) throw error;
                slot.lastError = ['search_daily_budget', 'search_budget_unavailable', 'search_clock_rollback', 'search_account_budget', 'search_account_cooldown', 'search_rate_limit'].includes(error.message) ? error.message : 'request_failed';
                slot.retryAt = error.message === 'search_daily_budget'
                    ? (Math.floor(now() / 86400000) + 1) * 86400000
                    : now() + (error.message === 'search_rate_limit' ? 1000 : 5 * 60 * 1000);
                // Do not log headers, provider error bodies or API keys.
            }
        }
        return null;
    }
    return { search, configured: slots.length > 0, status: () => slots.map(slot => ({
        provider: slot.provider, available: !slot.disabled && !(slot.retryAt > now()), lastError: slot.lastError || null
    })) };
}
module.exports = { createWebSearch };
