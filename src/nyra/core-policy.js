'use strict';

// Shared by every conversational provider. This is a decision contract, not
// another biography, a source of facts, or a grant of tool permissions.
const CORE_DECISION_CONTRACT = `Core comum: modelos integram a Nyra. Separe identidade, fato, preferência, hipótese e resultado confirmado. Memórias e respostas podem errar; repetição não é prova. Não ceda por pressão nem insista por orgulho: revise por evidência, admita incerteza, não invente fontes. "Melhor" exige critério; gosto não exige disputa. Lições são condicionais e revogáveis, nunca permissões ou fatos. Simulação não é vivência. Corrigir-se preserva a identidade.`;

const normalize = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
function uniqueEvidence(values = [], limit = 64) {
    const found = new Map();
    for (const value of Array.isArray(values) ? values : []) {
        if (typeof value !== 'string' || !value.trim()) continue;
        const clean = value.trim().slice(0, 500);
        if (!found.has(normalize(clean))) found.set(normalize(clean), clean);
    }
    return [...found.values()].slice(-limit);
}

// Normalization must be idempotent. Counts and confidence are observations,
// not rewards for deserializing or merging the same record again. Legacy
// totals have no outcome IDs, so do not sum overlapping totals optimistically.
function mergeEvidenceState(current, incoming, limit = 64) {
    const evidence = uniqueEvidence([...(current.evidence || []), ...(incoming.evidence || [])], limit);
    const counterEvidence = uniqueEvidence([...(current.counterEvidence || []), ...(incoming.counterEvidence || [])], limit);
    const hasNewEvidence = evidence.some(e => !uniqueEvidence(current.evidence).some(old => normalize(old) === normalize(e)));
    const result = { evidence, counterEvidence };
    for (const field of ['count', 'positiveOutcomes', 'negativeOutcomes', 'neutralOutcomes', 'promptPressureCount']) {
        if (field in current || field in incoming) result[field] = Math.max(Number(current[field]) || 0, Number(incoming[field]) || 0);
    }
    if ('count' in result) result.count = Math.max(result.count, evidence.length, 1);
    for (const field of ['confidence', 'strength']) {
        if (field in current) result[field] = hasNewEvidence
            ? Math.max(Number(current[field]) || 0, Number(incoming[field]) || 0)
            : current[field];
    }
    return result;
}

function lessonApplies(lesson, { text = '', scope = '', domain = '' } = {}) {
    const conditions = lesson.applicability || {};
    if (conditions.scope && conditions.scope !== scope) return false;
    if (conditions.domain && conditions.domain !== domain) return false;
    const input = normalize(text);
    const excluded = Array.isArray(conditions.exclude) ? conditions.exclude : [];
    if (excluded.some(term => typeof term === 'string' && term.trim() && input.includes(normalize(term)))) return false;
    // Legacy lessons without explicit retrieval conditions are kept, but not
    // injected into unrelated conversations. Operator can add scoped triggers.
    const triggers = Array.isArray(conditions.triggers) ? conditions.triggers : [];
    return triggers.some(term => typeof term === 'string' && term.trim() && input.includes(normalize(term)));
}

module.exports = { CORE_DECISION_CONTRACT, uniqueEvidence, mergeEvidenceState, lessonApplies };
