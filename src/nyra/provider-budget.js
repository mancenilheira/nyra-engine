'use strict';
const { digest } = require('./runtime-store');

// Persistent, atomic reservation BEFORE network I/O. Never refund a timeout:
// the provider may already have accepted it. This is a local ceiling, not an
// assertion about the provider's remaining balance or other applications.
function createProviderBudget({ repository, now = Date.now } = {}) {
    const recordId = (provider, account) => `${provider}:${digest(account).slice(0, 24)}`;
    async function reserve({ provider, account, dailyCalls, dailyUnits, units = 1, monthlyUnits = Infinity, perMinute = Infinity }) {
        if (!repository || !account || !Number.isFinite(units) || units <= 0 ||
            !Number.isFinite(dailyCalls) || dailyCalls <= 0 || !Number.isFinite(dailyUnits) || dailyUnits <= 0 ||
            !(monthlyUnits > 0) || !(perMinute > 0) || (Number.isFinite(perMinute) && perMinute > 60)) throw new Error('provider_budget_unavailable');
        const at = now(), day = new Date(at).toISOString().slice(0, 10), month = day.slice(0, 7);
        await repository.update('__runtime_budget__', 'budget', recordId(provider, account), old => {
            if (old?.day > day || old?.month > month || old?.lastReservedAt > at) throw new Error('provider_clock_rollback');
            if (old?.disabled || old?.retryAt > at) throw new Error('provider_cooldown');
            const calls = old?.day === day ? Number(old.calls) : 0;
            const used = old?.day === day ? Number(old.units) : 0;
            const monthly = old?.month === month ? Number(old.monthlyUnits) : 0;
            if (![calls, used, monthly].every(n => Number.isFinite(n) && n >= 0)) throw new Error('provider_budget_corrupt');
            const starts = (Array.isArray(old?.starts) ? old.starts : []).filter(t => t > at - 60000);
            if (starts.length >= perMinute) throw new Error('provider_rate_limit');
            if (calls + 1 > dailyCalls || used + units > dailyUnits || monthly + units > monthlyUnits) throw new Error('provider_budget_exhausted');
            return { day, month, calls: calls + 1, units: used + units, monthlyUnits: monthly + units, retryAt: 0,
                lastReservedAt: at, starts: [...starts, at].slice(-60) };
        });
    }
    async function fail(provider, account, status) {
        if (!repository) return;
        const at = now();
        await repository.update('__runtime_budget__', 'budget', recordId(provider, account), old => ({ ...old,
            disabled: [401, 403, 404].includes(status),
            retryAt: at + ([402, 429].includes(status) ? 86400000 : 300000),
            error: `http_${Number(status) || 0}`
        }));
    }
    return { reserve, fail };
}
module.exports = { createProviderBudget };
