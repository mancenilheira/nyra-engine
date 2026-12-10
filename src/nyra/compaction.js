'use strict';

const IDENTITY_TYPES = new Set([
    'identity', 'memory', 'intention', 'affective', 'conflict', 'value',
    'question', 'rejected_trait', 'tool', 'relationship'
]);
const IDENTITY_STATUSES = new Set(['candidate', 'active', 'dormant', 'rejected', 'consolidated']);

function clean(value, maxChars) {
    return String(value || '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxChars);
}

function normalizeIdentityUpdates(value) {
    return (Array.isArray(value) ? value : [])
        .slice(0, 10)
        .map(item => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
            const type = IDENTITY_TYPES.has(item.type) ? item.type : '';
            const text = clean(item.text, 260);
            if (!type || !text) return null;
            return {
                type,
                text,
                origin: clean(item.origin || 'compactacao', 80) || 'compactacao',
                evidence: clean(item.evidence, 300),
                counterEvidence: clean(item.counterEvidence, 240),
                strengthDelta: Math.max(-0.2, Math.min(0.2, Number(item.strengthDelta) || 0)),
                confidence: Math.max(0.05, Math.min(0.8, Number(item.confidence) || 0.35)),
                status: IDENTITY_STATUSES.has(item.status) ? item.status : 'candidate'
            };
        })
        .filter(Boolean);
}

function normalizeCompactionResult(value = {}) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    return {
        resumo: clean(source.resumo, 2200),
        perfil: clean(source.perfil, 1400),
        identity_graph_updates: normalizeIdentityUpdates(source.identity_graph_updates)
    };
}

function isUsableCompaction(value = {}) {
    const normalized = normalizeCompactionResult(value);
    if (!normalized.resumo && !normalized.perfil) return false;
    if (normalized.resumo && normalized.resumo.length < 24) return false;
    return true;
}

function deterministicCompaction({ messages = [], previousSummary = '', previousProfile = '', userLabel = 'Usuário' } = {}) {
    const recent = (Array.isArray(messages) ? messages : [])
        .slice(-12)
        .map(item => {
            const role = item?.role === 'assistant' || item?.role === 'model' ? 'Nyra' : userLabel;
            const content = clean(item?.content, 360);
            return content ? `${role}: ${content}` : '';
        })
        .filter(Boolean)
        .slice(-8);
    const previous = clean(previousSummary, 900);
    const pieces = [];
    if (previous) pieces.push(`Resumo anterior preservado: ${previous}`);
    if (recent.length) pieces.push(`Trechos recentes preservados literalmente: ${recent.join(' | ')}`);
    const resumo = clean(pieces.join(' '), 2200) || 'Conversa sem conteúdo textual suficiente para compactação automática.';
    return {
        resumo,
        // O fallback não diagnostica nem inventa perfil: conserva somente o que
        // já havia sido validado em uma compactação anterior.
        perfil: clean(previousProfile, 1400),
        identity_graph_updates: []
    };
}

function buildCompactionMetric({ mode = 'model', beforeChars = 0, result = {}, error = '', now = Date.now() } = {}) {
    const normalized = normalizeCompactionResult(result);
    const afterChars = normalized.resumo.length + normalized.perfil.length;
    return {
        at: new Date(now).toISOString(),
        mode: ['model', 'repair', 'deterministic_fallback'].includes(mode) ? mode : 'model',
        ok: isUsableCompaction(normalized),
        beforeChars: Math.max(0, Number(beforeChars) || 0),
        afterChars,
        reductionRatio: beforeChars > 0 ? Math.max(0, Math.min(1, 1 - (afterChars / beforeChars))) : 0,
        identityUpdates: normalized.identity_graph_updates.length,
        error: clean(error, 220)
    };
}

module.exports = {
    normalizeCompactionResult,
    isUsableCompaction,
    deterministicCompaction,
    buildCompactionMetric
};
