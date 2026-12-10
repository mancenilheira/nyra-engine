'use strict';

const assert = require('node:assert/strict');
const {
    normalizeModelRegistry,
    inventoryForRole,
    isEligible,
    modelLineage,
    modelVersion,
    reconcileModelRegistry
} = require('../src/nyra/model-lifecycle');

const DAY = 24 * 60 * 60 * 1000;
const { createModelLifecycleRuntime } = require('../src/nyra/model-lifecycle-runtime');
const NOW = Date.parse('2026-08-31T12:00:00.000Z');
const defaults = {
    groq: {
        chat: 'openai/gpt-oss-120b',
        intermediate: 'openai/gpt-oss-20b',
        reasoning: 'openai/gpt-oss-120b',
        light: 'openai/gpt-oss-20b',
        search: 'groq/compound-mini',
        maintenance: 'openai/gpt-oss-20b',
        review: 'openai/gpt-oss-20b'
    },
    gemini: {
        cognitiveHeavy: 'gemini-3.5-flash-lite',
        cognitiveFallback: 'gemini-3.5-flash-lite',
        light: 'gemini-3.5-flash-lite'
    }
};

function source(models, extra = {}) {
    return { ok: true, models: models.map(model => typeof model === 'string' ? { id: model } : model), ...extra };
}

function baseInventories() {
    const groqModels = [
        'openai/gpt-oss-120b',
        'openai/gpt-oss-20b',
        'qwen/qwen3.8-27b',
        'qwen/qwen3.8-27b-preview',
        'groq/compound-mini',
        'whisper-large-v3'
    ];
    const geminiModels = [
        { id: 'gemini-3.7-flash', stage: 'STABLE', thinking: true },
        { id: 'gemini-3.6-flash', stage: 'STABLE', thinking: true },
        { id: 'gemini-3.5-flash-lite', stage: 'STABLE' },
        { id: 'gemini-3.1-flash-lite', stage: 'STABLE' },
        { id: 'gemini-flash-latest', stage: 'STABLE' },
        { id: 'gemini-3.8-flash-preview', stage: 'PREVIEW' }
    ];
    return {
        groq: {
            main: source(groqModels),
            chat: source(groqModels),
            review: source(groqModels),
            maintenance: source(groqModels),
            heavy: source(groqModels)
        },
        gemini: {
            org1: source(geminiModels),
            org2: source(geminiModels)
        }
    };
}

(async () => {
    const normalized = normalizeModelRegistry({}, defaults, NOW);
    assert.equal(normalized.active.groq.chat, 'openai/gpt-oss-120b');
    assert.equal(normalized.active.gemini.cognitiveHeavy, 'gemini-3.5-flash-lite');
    assert.equal(modelLineage('gemini', 'gemini-3.7-flash-lite'), 'gemini:flash-lite');
    assert.equal(isEligible('groq', 'chat', { id: 'qwen/qwen3.8-27b-preview' }), false);
    assert.equal(isEligible('groq', 'chat', { id: 'qwen/qwen3.8-27b' }), false, 'preview pode não aparecer no nome nem no inventário');
    assert.equal(isEligible('groq', 'chat', { id: 'qwen/qwen3.6-27b', stage: 'STABLE' }), false, 'catálogo revisado prevalece sobre metadado contraditório');
    assert.equal(isEligible('groq', 'chat', { id: 'openai/gpt-oss-999b' }), false, 'estágio desconhecido não é estável');
    assert.equal(isEligible('groq', 'chat', { id: 'openai/gpt-oss-120b', stage: 'PREVIEW' }), false);
    assert.equal(isEligible('gemini', 'light', { id: 'gemini-flash-latest' }), false);
    assert.equal(isEligible('groq', 'chat', { id: 'unknown-provider/new-model' }), false);
    assert.ok(modelVersion('gemini', 'gemini-3.10-flash') > modelVersion('gemini', 'gemini-3.9-flash'));
    assert.equal(inventoryForRole('groq', 'chat', baseInventories()).known, true);

    let probes = [];
    const healthy = await reconcileModelRegistry({
        state: {}, defaults, inventories: baseInventories(), now: NOW,
        probe: async input => { probes.push(input); return { ok: true }; }
    });
    assert.equal(healthy.state.active.groq.chat, 'openai/gpt-oss-120b', 'família Groq diferente não deve substituir modelo saudável');
    assert.equal(healthy.state.active.gemini.cognitiveHeavy, 'gemini-3.5-flash-lite', 'Flash não-Lite não deve substituir Lite saudável só por ser mais novo');
    assert.equal(healthy.state.active.gemini.cognitiveFallback, 'gemini-3.7-flash', 'fallback Gemini precisa ser independente e estável');
    assert.equal(probes.some(item => item.model === 'gemini-3.7-flash'), true);
    const futureInventory = baseInventories();
    futureInventory.gemini.org1.models.push({ id: 'gemini-3.8-flash', stage: 'STABLE' });
    const probeIds = [];
    const qualifiedFallback = await reconcileModelRegistry({ state: {}, defaults, inventories: futureInventory, now: NOW,
        qualify: ({ model }) => model !== 'gemini-3.8-flash',
        probe: async ({ model }) => { probeIds.push(model); return { ok: true }; }
    });
    assert.equal(qualifiedFallback.state.active.gemini.cognitiveFallback, 'gemini-3.7-flash');
    assert.equal(probeIds.includes('gemini-3.8-flash'), false, 'perfil desconhecido não gasta canário nem bloqueia candidato conhecido');

    const newerLiteInventories = baseInventories();
    newerLiteInventories.gemini.org1.models.push({ id: 'gemini-3.7-flash-lite', stage: 'STABLE' });
    newerLiteInventories.gemini.org2.models.push({ id: 'gemini-3.7-flash-lite', stage: 'STABLE' });
    probes = [];
    const sameLineUpgrade = await reconcileModelRegistry({
        state: healthy.state, defaults, inventories: newerLiteInventories, now: NOW + DAY,
        probe: async input => { probes.push(input); return { ok: true, checks: ['json', 'persona'] }; }
    });
    assert.equal(sameLineUpgrade.state.active.gemini.cognitiveHeavy, 'gemini-3.7-flash-lite');
    assert.equal(sameLineUpgrade.changes.some(change => change.reason === 'stable_same_lineage_upgrade'), true);

    const missingGroq = baseInventories();
    for (const name of ['main', 'chat', 'review', 'maintenance', 'heavy']) {
        missingGroq.groq[name].models = missingGroq.groq[name].models.filter(item => item.id !== 'openai/gpt-oss-120b');
    }
    probes = [];
    const emergency = await reconcileModelRegistry({
        state: {}, defaults, inventories: missingGroq, now: NOW,
        probe: async input => {
            probes.push(input);
            return { ok: input.model === 'openai/gpt-oss-20b', checks: ['json', 'identity', 'logic'] };
        }
    });
    assert.equal(emergency.state.active.groq.chat, 'openai/gpt-oss-20b');
    assert.equal(probes.some(input => input.model === 'qwen/qwen3.8-27b'), false, 'preview não deve consumir canário nem ser promovido');
    assert.equal(probes.some(input => input.provider === 'groq' && input.emergency === true), true);
    assert.equal(emergency.changes.some(change => change.role === 'chat' && change.reason === 'active_unavailable'), true);

    const rejected = await reconcileModelRegistry({
        state: {}, defaults, inventories: missingGroq, now: NOW,
        probe: async () => ({ ok: false, reason: 'persona_drift' })
    });
    assert.equal(rejected.state.active.groq.chat, 'openai/gpt-oss-120b', 'candidato reprovado não pode ser promovido');
    assert.equal(Object.keys(rejected.state.rejected).some(key => key.includes('openai/gpt-oss-20b')), true);

    const rollbackState = normalizeModelRegistry({
        active: { ...defaults, groq: { ...defaults.groq, chat: 'qwen/qwen3.8-27b' } },
        previous: { groq: { chat: 'openai/gpt-oss-120b' }, gemini: {} },
        approved: {
            'groq:chat:qwen/qwen3.8-27b': { at: new Date(NOW - 10 * DAY).toISOString(), lastCanaryAt: new Date(NOW - 10 * DAY).toISOString() },
            'groq:chat:openai/gpt-oss-120b': { at: new Date(NOW - 20 * DAY).toISOString() }
        }
    }, defaults, NOW);
    const rolledBack = await reconcileModelRegistry({
        state: rollbackState, defaults, inventories: baseInventories(), now: NOW,
        activeCanaryMs: 7 * DAY,
        probe: async input => input.model === 'qwen/qwen3.8-27b'
            ? { ok: false, reason: 'identity_canary_failed' }
            : { ok: true }
    });
    assert.equal(rolledBack.state.active.groq.chat, 'openai/gpt-oss-120b');
    assert.equal(rolledBack.changes.some(change => change.reason === 'active_canary_failed_rollback'), true);
    assert.equal(rolledBack.state.approved['groq:chat:qwen/qwen3.8-27b'], undefined, 'modelo reprovado precisa perder a aprovação');

    const quotaFailure = await reconcileModelRegistry({
        state: rollbackState, defaults, inventories: baseInventories(), now: NOW,
        probe: async () => ({ ok: false, inconclusive: true, reason: 'quota_exhausted' })
    });
    assert.equal(quotaFailure.state.active.groq.chat, 'qwen/qwen3.8-27b', 'cota não é regressão de qualidade');
    assert.ok(quotaFailure.probeCount <= 3, 'canários devem ter teto por rodada');

    const unknownInventory = baseInventories();
    unknownInventory.groq.chat = { ok: false, error: 'network' };
    const unknown = await reconcileModelRegistry({
        state: {}, defaults, inventories: unknownInventory, now: NOW,
        probe: async () => { throw new Error('não deveria testar com inventário desconhecido'); }
    });
    assert.equal(unknown.state.active.groq.chat, 'openai/gpt-oss-120b');
    assert.equal(unknown.observations.find(item => item.provider === 'groq' && item.role === 'chat').status, 'inventory_unknown');

    let persisted = null;
    let applyCalls = 0;
    let liveProbeCalls = 0;
    const observe = createModelLifecycleRuntime({
        mode: 'observe', defaults, now: () => NOW,
        load: async () => ({ state: {}, revision: null }),
        discover: async () => newerLiteInventories,
        probe: async () => { liveProbeCalls++; return { ok: true }; },
        save: async value => { persisted = value; return true; },
        apply: async () => { applyCalls++; }
    });
    const observed = await observe.refresh({ force: true });
    assert.equal(observed.mode, 'observe');
    assert.equal(liveProbeCalls, 0, 'observação não gasta geração');
    assert.equal(applyCalls, 0, 'observação não troca modelos');
    assert.ok(persisted.report.observations.some(item => item.candidates?.includes('gemini-3.7-flash-lite')));

    const conflict = createModelLifecycleRuntime({
        mode: 'guarded', defaults, now: () => NOW,
        load: async () => ({ state: {}, revision: 'old' }),
        discover: async () => baseInventories(),
        probe: async () => ({ ok: true }),
        save: async () => false,
        apply: async () => { applyCalls++; }
    });
    const [first, second] = await Promise.all([conflict.refresh({ force: true }), conflict.refresh({ force: true })]);
    assert.equal(first, second, 'duas verificações simultâneas devem compartilhar uma única execução');
    assert.equal(first.committed, false);
    assert.equal(applyCalls, 0, 'conflito de persistência não pode alterar o processo');

    const guarded = createModelLifecycleRuntime({
        mode: 'guarded', defaults, now: () => NOW,
        load: async () => ({ state: {}, revision: null }),
        discover: async () => baseInventories(),
        probe: async () => ({ ok: true }),
        save: async value => { persisted = value; return true; },
        apply: async active => { assert.deepEqual(active, persisted.active); applyCalls++; }
    });
    await guarded.refresh({ force: true });
    assert.equal(applyCalls, 1, 'promoção só ocorre após confirmação da gravação');

    let forbiddenSaves = 0;
    const invalidProfile = createModelLifecycleRuntime({
        mode: 'guarded', defaults, now: () => NOW,
        load: async () => ({ state: {}, revision: null }),
        discover: async () => baseInventories(),
        probe: async () => ({ ok: true }),
        validate: () => { throw new Error('unknown_budget'); },
        save: async () => { forbiddenSaves++; return true; },
        apply: async () => { applyCalls++; }
    });
    await assert.rejects(invalidProfile.refresh({ force: true }), /unknown_budget/);
    assert.equal(forbiddenSaves, 0, 'perfil inválido não deve ser persistido como ativo');
    assert.equal(applyCalls, 1);

    console.log('nyra-model-lifecycle-test: ok');
})().catch(err => {
    console.error(err?.stack || err);
    process.exitCode = 1;
});
