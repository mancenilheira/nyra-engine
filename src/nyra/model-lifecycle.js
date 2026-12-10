'use strict';

const REGISTRY_VERSION = 1;
const DEFAULT_REJECT_RETRY_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_ACTIVE_CANARY_MS = 7 * 24 * 60 * 60 * 1000;
const HISTORY_MAX = 40;
// Groq's inventory currently omits release stage. An unmarked name is not
// proof of stability. Compound retirement checked against Groq on 2026-11-02.
const GROQ_RELEASE_STAGES = Object.freeze({
    'openai/gpt-oss-120b': 'STABLE',
    'openai/gpt-oss-20b': 'STABLE',
    'groq/compound': 'RETIRED',
    'groq/compound-mini': 'RETIRED',
    'qwen/qwen3.6-27b': 'PREVIEW',
    'qwen/qwen3.8-27b': 'PREVIEW'
});

const ROLE_SOURCES = Object.freeze({
    groq: Object.freeze({
        chat: ['chat'],
        intermediate: ['main'],
        reasoning: ['main'],
        light: ['main'],
        search: ['main'],
        maintenance: ['maintenance'],
        review: ['review']
    }),
    gemini: Object.freeze({
        cognitiveHeavy: ['org1', 'org2'],
        cognitiveFallback: ['org1', 'org2'],
        light: ['org1', 'org2']
    })
});

function cleanText(value, maxChars = 240) {
    return String(value || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxChars);
}

function clone(value) {
    return JSON.parse(JSON.stringify(value == null ? {} : value));
}

function emptyProviderState() {
    return { groq: {}, gemini: {} };
}

function boundedRecords(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value)
        .filter(([key, record]) => /^(?:groq|gemini):[a-zA-Z]+:[a-zA-Z0-9/_.-]+$/.test(key) && record && typeof record === 'object')
        .slice(-128).map(([key, record]) => [key, clone(record)]));
}

function normalizeModelRegistry(raw = {}, defaults = {}, now = Date.now()) {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const state = {
        version: REGISTRY_VERSION,
        active: emptyProviderState(),
        previous: emptyProviderState(),
        approved: boundedRecords(source.approved),
        rejected: boundedRecords(source.rejected),
        history: Array.isArray(source.history) ? source.history.slice(-HISTORY_MAX) : [],
        lastDiscoveryAt: cleanText(source.lastDiscoveryAt, 40) || null,
        lastChangedAt: cleanText(source.lastChangedAt, 40) || null,
        updatedAt: cleanText(source.updatedAt, 40) || new Date(now).toISOString()
    };
    for (const provider of ['groq', 'gemini']) {
        const roles = defaults?.[provider] || {};
        for (const [role, fallback] of Object.entries(roles)) {
            const active = cleanText(source?.active?.[provider]?.[role] || fallback, 120);
            const previous = cleanText(source?.previous?.[provider]?.[role], 120);
            if (active) state.active[provider][role] = active;
            if (previous && previous !== active) state.previous[provider][role] = previous;
        }
    }
    return state;
}

function normalizeModelItem(item) {
    if (typeof item === 'string') return { id: cleanText(item, 120) };
    if (!item || typeof item !== 'object') return null;
    const id = cleanText(item.id || item.name, 120).replace(/^models\//, '');
    if (!id) return null;
    return {
        id,
        inputTokenLimit: Math.max(0, Number(item.inputTokenLimit || item.context_window) || 0),
        outputTokenLimit: Math.max(0, Number(item.outputTokenLimit || item.max_completion_tokens) || 0),
        thinking: item.thinking === true,
        stage: cleanText(item.stage || item.launchStage, 30).toUpperCase()
    };
}

function normalizeInventorySource(raw) {
    if (Array.isArray(raw)) return { ok: true, models: raw.map(normalizeModelItem).filter(Boolean) };
    if (!raw || typeof raw !== 'object') return { ok: false, models: [] };
    return {
        ok: raw.ok === true,
        models: (Array.isArray(raw.models) ? raw.models : []).map(normalizeModelItem).filter(Boolean),
        error: cleanText(raw.error, 180)
    };
}

function sourcesForRole(provider, role, inventories = {}) {
    return (ROLE_SOURCES?.[provider]?.[role] || [])
        .map(name => ({ name, ...normalizeInventorySource(inventories?.[provider]?.[name]) }));
}

function inventoryForRole(provider, role, inventories = {}) {
    const sources = sourcesForRole(provider, role, inventories);
    const healthy = sources.filter(source => source.ok);
    const byId = new Map();
    for (const source of healthy) {
        for (const model of source.models) {
            const current = byId.get(model.id) || { ...model, coverage: 0, sources: [] };
            current.coverage += 1;
            current.sources.push(source.name);
            current.inputTokenLimit = Math.max(current.inputTokenLimit || 0, model.inputTokenLimit || 0);
            current.outputTokenLimit = Math.max(current.outputTokenLimit || 0, model.outputTokenLimit || 0);
            current.thinking = current.thinking || model.thinking;
            current.stage = current.stage || model.stage;
            byId.set(model.id, current);
        }
    }
    return {
        known: healthy.length > 0,
        healthySources: healthy.length,
        totalSources: sources.length,
        models: [...byId.values()]
    };
}

function isUnsafeVariant(modelId = '') {
    return /(?:^|[-/_.])(preview|experimental|exp|latest)(?:$|[-/_.])|image|vision|audio|live|tts|whisper|embedding|guard|safeguard|moderation/i.test(modelId);
}

function isEligible(provider, role, model = {}) {
    const id = cleanText(model.id, 120);
    if (!id) return false;
    if (model.stage && !['STABLE', 'GA', 'PRODUCTION'].includes(String(model.stage).toUpperCase())) return false;
    if (provider === 'groq' && (GROQ_RELEASE_STAGES[id] || String(model.stage || '').toUpperCase()) !== 'STABLE') return false;
    if (provider === 'groq' && role === 'search') return false;
    if (isUnsafeVariant(id)) return false;
    if (provider === 'groq') return /^(?:openai\/gpt-oss-\d+b|qwen\/qwen\d+(?:\.\d+)?-\d+b)$/i.test(id);
    if (provider === 'gemini') {
        if (!/^gemini-\d+(?:\.\d+)?-flash(?:-lite)?$/i.test(id)) return false;
        if (model.stage && !['STABLE', ''].includes(model.stage)) return false;
        return true;
    }
    return false;
}

function modelLineage(provider, modelId = '') {
    const id = cleanText(modelId, 120).toLowerCase();
    if (provider === 'gemini') return id.endsWith('-flash-lite') ? 'gemini:flash-lite' : (id.endsWith('-flash') ? 'gemini:flash' : id);
    if (/^openai\/gpt-oss-/i.test(id)) return 'groq:gpt-oss';
    if (/^qwen\/qwen/i.test(id)) return 'groq:qwen';
    if (/^groq\/compound/i.test(id)) return 'groq:compound';
    return id.replace(/\d+(?:\.\d+)?/g, '#');
}

function modelVersion(provider, modelId = '') {
    const id = cleanText(modelId, 120).toLowerCase();
    const match = provider === 'gemini' ? id.match(/^gemini-(\d+)(?:\.(\d+))?-/) : id.match(/^qwen\/qwen(\d+)(?:\.(\d+))?-/);
    if (match) return Number(match[1]) * 1000 + Number(match[2] || 0);
    return 0;
}

function modelSizeBillions(modelId = '') {
    return Number(cleanText(modelId, 120).match(/(\d+(?:\.\d+)?)b(?:$|[-/])/i)?.[1]) || 0;
}

function candidateScore(provider, role, model, current = '') {
    const id = model.id;
    let score = (model.coverage || 0) * 80 + Math.min(120, (model.inputTokenLimit || 0) / 2048);
    if (modelLineage(provider, id) === modelLineage(provider, current)) score += 1000;
    score += modelVersion(provider, id) / 10;
    const size = modelSizeBillions(id);
    if (provider === 'groq' && ['chat', 'reasoning'].includes(role)) score += Math.min(200, size);
    if (provider === 'groq' && ['light', 'maintenance', 'review', 'intermediate'].includes(role)) score += size ? Math.max(0, 80 - size) : 0;
    if (provider === 'gemini' && role === 'light' && /-lite$/i.test(id)) score += 180;
    if (provider === 'gemini' && role !== 'light' && !/-lite$/i.test(id)) score += 40;
    return score;
}

function rankedCandidates(provider, role, models, current = '') {
    return models
        .filter(model => isEligible(provider, role, model))
        .sort((a, b) => candidateScore(provider, role, b, current) - candidateScore(provider, role, a, current) || a.id.localeCompare(b.id));
}

function approvalKey(provider, role, model) {
    return `${provider}:${role}:${model}`;
}

function rejectionKey(provider, role, model) {
    return `${provider}:${role}:${model}`;
}

function shouldRetryRejected(state, provider, role, model, now) {
    const retryAt = Date.parse(state.rejected?.[rejectionKey(provider, role, model)]?.retryAt || 0);
    return !Number.isFinite(retryAt) || retryAt <= now;
}

function safeProbeSummary(result = {}) {
    return {
        ok: result.ok === true,
        inconclusive: result.inconclusive === true,
        latencyMs: Math.max(0, Math.round(Number(result.latencyMs) || 0)),
        checks: Array.isArray(result.checks) ? result.checks.map(item => cleanText(item, 80)).filter(Boolean).slice(0, 8) : [],
        reason: cleanText(result.reason || result.error, 200)
    };
}

function appendHistory(state, entry) {
    state.history = [...state.history, entry].slice(-HISTORY_MAX);
}

function promotionCandidate(provider, role, current, inventory, state, options = {}) {
    const ranked = rankedCandidates(provider, role, inventory.models, current);
    const available = new Set(inventory.models.map(model => model.id));
    const currentAvailable = available.has(current);
    const distinctFrom = cleanText(options.distinctFrom, 120);
    const eligible = ranked.filter(model => model.id !== current && (!distinctFrom || model.id !== distinctFrom));
    if (!currentAvailable) return { reason: 'active_unavailable', candidates: eligible, currentAvailable };
    if (distinctFrom && current === distinctFrom && eligible.length) {
        const independent = rankedCandidates(provider, role, inventory.models, '')
            .filter(model => model.id !== current && model.id !== distinctFrom);
        return { reason: 'fallback_redundant', candidates: independent, currentAvailable };
    }
    if (!options.autoPromote) return { reason: '', candidates: [], currentAvailable };
    const currentLineage = modelLineage(provider, current);
    const currentVersion = modelVersion(provider, current);
    const upgrades = eligible.filter(model =>
        modelLineage(provider, model.id) === currentLineage &&
        modelVersion(provider, model.id) > currentVersion
    );
    return { reason: upgrades.length ? 'stable_same_lineage_upgrade' : '', candidates: upgrades, currentAvailable };
}

async function reconcileModelRegistry(options = {}) {
    const now = Number(options.now) || Date.now();
    const nowIso = new Date(now).toISOString();
    const defaults = options.defaults || emptyProviderState();
    const state = normalizeModelRegistry(options.state, defaults, now);
    const probe = typeof options.probe === 'function' ? options.probe : async () => ({ ok: false, reason: 'probe_unavailable' });
    const probeCache = new Map();
    const changes = [];
    const observations = [];
    let probeCount = 0;
    const maxProbes = Math.max(0, Math.min(20, Number(options.maxProbes ?? 3)));
    const activeCanaryMs = Math.max(60 * 60 * 1000, Number(options.activeCanaryMs) || DEFAULT_ACTIVE_CANARY_MS);
    const rejectRetryMs = Math.max(60 * 60 * 1000, Number(options.rejectRetryMs) || DEFAULT_REJECT_RETRY_MS);

    async function runProbe(provider, role, model, reason, emergency = false) {
        const cacheKey = `${provider}:${role}:${model}`;
        if (probeCache.has(cacheKey)) return probeCache.get(cacheKey);
        if (probeCount >= maxProbes) return { ok: false, inconclusive: true, reason: 'probe_budget_exhausted' };
        probeCount += 1;
        let result;
        try {
            result = safeProbeSummary(await probe({ provider, role, model, reason, emergency }));
        } catch (err) {
            result = safeProbeSummary({ ok: false, inconclusive: true, error: err?.message || err });
        }
        probeCache.set(cacheKey, result);
        return result;
    }

    for (const provider of ['groq', 'gemini']) {
        for (const role of Object.keys(defaults?.[provider] || {})) {
            const inventory = inventoryForRole(provider, role, options.inventories || {});
            const current = state.active[provider][role];
            if (!inventory.known) {
                observations.push({ provider, role, active: current, status: 'inventory_unknown' });
                continue;
            }
            const available = new Set(inventory.models.map(model => model.id));
            if (available.has(current) && !state.approved[approvalKey(provider, role, current)] && !state.rejected[rejectionKey(provider, role, current)]) {
                state.approved[approvalKey(provider, role, current)] = { at: nowIso, source: 'bootstrap_config' };
            }

            let approval = state.approved[approvalKey(provider, role, current)];
            const canaryDue = available.has(current) && (approval
                ? now - Date.parse(approval.lastCanaryAt || approval.at || nowIso) >= activeCanaryMs
                : shouldRetryRejected(state, provider, role, current, now));
            if (canaryDue) {
                const result = await runProbe(provider, role, current, 'scheduled_active_canary', false);
                if (!result.inconclusive) {
                    approval = approval || { at: nowIso, source: 'automatic_canary' };
                    approval.lastCanaryAt = nowIso;
                    approval.lastCanary = result;
                    if (result.ok) {
                        state.approved[approvalKey(provider, role, current)] = approval;
                        delete state.rejected[rejectionKey(provider, role, current)];
                    }
                }
                if (!result.ok && !result.inconclusive) {
                    delete state.approved[approvalKey(provider, role, current)];
                    state.rejected[rejectionKey(provider, role, current)] = { at: nowIso, retryAt: new Date(now + rejectRetryMs).toISOString(), reason: result.reason };
                    const previous = state.previous[provider][role];
                    if (previous && available.has(previous) && isEligible(provider, role, inventory.models.find(model => model.id === previous)) && state.approved[approvalKey(provider, role, previous)]) {
                        const rollbackProbe = await runProbe(provider, role, previous, 'verify_rollback', true);
                        if (!rollbackProbe.ok) {
                            observations.push({ provider, role, active: current, status: 'rollback_unverified' });
                            continue;
                        }
                        state.active[provider][role] = previous;
                        state.previous[provider][role] = current;
                        const entry = { at: nowIso, provider, role, from: current, to: previous, reason: 'active_canary_failed_rollback', probe: result };
                        appendHistory(state, entry);
                        changes.push(entry);
                        continue;
                    }
                    observations.push({ provider, role, active: current, status: 'canary_failed_no_rollback' });
                    continue;
                }
            }

            const distinctFrom = provider === 'gemini' && role === 'cognitiveFallback'
                ? state.active.gemini.cognitiveHeavy
                : '';
            const plan = promotionCandidate(provider, role, state.active[provider][role], inventory, state, {
                autoPromote: options.autoPromote !== false,
                distinctFrom
            });
            let promoted = false;
            for (const candidate of plan.candidates) {
                if (typeof options.qualify === 'function' && !options.qualify({ provider, role, model: candidate.id })) {
                    observations.push({ provider, role, active: current, candidate: candidate.id, status: 'candidate_requires_local_qualification' });
                    continue;
                }
                if (!shouldRetryRejected(state, provider, role, candidate.id, now)) continue;
                const result = await runProbe(provider, role, candidate.id, plan.reason, plan.reason === 'active_unavailable');
                if (!result.ok) {
                    if (result.inconclusive) break;
                    state.rejected[rejectionKey(provider, role, candidate.id)] = {
                        at: nowIso,
                        retryAt: new Date(now + rejectRetryMs).toISOString(),
                        reason: result.reason || 'canary_failed',
                        probe: result
                    };
                    continue;
                }
                const from = state.active[provider][role];
                state.previous[provider][role] = from;
                state.active[provider][role] = candidate.id;
                state.approved[approvalKey(provider, role, candidate.id)] = {
                    at: nowIso,
                    lastCanaryAt: nowIso,
                    source: 'automatic_canary',
                    probe: result
                };
                delete state.rejected[rejectionKey(provider, role, candidate.id)];
                const entry = { at: nowIso, provider, role, from, to: candidate.id, reason: plan.reason, probe: result };
                appendHistory(state, entry);
                changes.push(entry);
                promoted = true;
                break;
            }
            observations.push({
                provider,
                role,
                active: state.active[provider][role],
                status: promoted ? 'changed' : (plan.currentAvailable ? 'healthy' : 'unresolved'),
                reason: plan.reason || undefined,
                candidates: plan.candidates.map(item => item.id).slice(0, 5)
            });
        }
    }

    state.lastDiscoveryAt = nowIso;
    if (changes.length) state.lastChangedAt = nowIso;
    state.updatedAt = nowIso;
    return { state, changes, observations, probeCount };
}

function publicModelRegistryStatus(raw = {}, defaults = {}) {
    const state = normalizeModelRegistry(raw, defaults);
    return {
        version: state.version,
        active: state.active,
        previous: state.previous,
        lastDiscoveryAt: state.lastDiscoveryAt,
        lastChangedAt: state.lastChangedAt,
        recentChanges: state.history.slice(-8)
    };
}

module.exports = {
    REGISTRY_VERSION,
    ROLE_SOURCES,
    normalizeModelRegistry,
    normalizeInventorySource,
    inventoryForRole,
    isEligible,
    modelLineage,
    modelVersion,
    rankedCandidates,
    reconcileModelRegistry,
    publicModelRegistryStatus
};
