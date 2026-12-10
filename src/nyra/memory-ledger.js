'use strict';

const { randomUUID } = require('node:crypto');
const { clone, digest } = require('./runtime-store');
const CANONICAL_SCOPE = '__nyra_self__';
const TYPES = new Set(['fact', 'preference', 'episode', 'hypothesis', 'procedure', 'constraint']);
function writableScope(scope) { if (!scope || scope === CANONICAL_SCOPE || scope.startsWith('__')) throw new Error('memory_scope_protected'); }
function evidenceValid(evidence) {
    return Array.isArray(evidence) && evidence.length > 0 && evidence.length <= 8 && evidence.every(e =>
        e && ['user_message', 'tool_receipt', 'document'].includes(e.type) && typeof e.id === 'string' && e.id.length > 0 && e.id.length < 160 && typeof e.quote === 'string' && e.quote.length > 0 && e.quote.length <= 1200);
}
function emptyLedger() { return { version: 1, items: [], tombstones: [], revisionReason: '' }; }
function selectMemories(items, query = '', now = Date.now()) {
    const terms = String(query).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[\p{L}\p{N}]{3,}/gu) || [];
    return items.filter(m => m.status === 'active' && (!m.validUntil || now < m.validUntil) && m.validFrom <= now)
        .map(m => ({ m, score: terms.reduce((n, t) => n + Number(m.text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(t)), 0) }))
        .filter(x => !terms.length || x.score > 0).sort((a, b) => b.score - a.score || b.m.validFrom - a.m.validFrom)
        .slice(0, 8).map(({ m }) => clone(m));
}
function createMemoryLedger({ repository, now = Date.now, verifyEvidence = async () => false }) {
    async function record(scope, input) {
        writableScope(scope);
        if (!TYPES.has(input.kind) || typeof input.text !== 'string' || !input.text.trim() || input.text.length > 3000 || !evidenceValid(input.evidence)) throw new Error('memory_invalid_evidence');
        if (!await verifyEvidence(scope, clone(input.evidence))) throw new Error('memory_unverified_source');
        const id = randomUUID(), at = now();
        return (await repository.update(scope, 'memory', 'ledger', old => {
            const ledger = old || emptyLedger();
            if (ledger.items.length >= 160) throw new Error('memory_capacity_requires_review');
            const previous = input.supersedesId ? ledger.items.find(m => m.id === input.supersedesId && m.status === 'active') : null;
            if (input.supersedesId && !previous) throw new Error('memory_supersedes_missing');
            const derivedFrom = [...new Set(input.derivedFrom || [])];
            if (derivedFrom.some(ref => !ledger.items.some(m => m.id === ref && m.status === 'active'))) throw new Error('memory_derivation_missing');
            if (previous) {
                previous.status = 'superseded'; previous.validUntil = at;
                const invalidated = new Set([previous.id]);
                let changed = true;
                while (changed) {
                    changed = false;
                    for (const m of ledger.items) if (!invalidated.has(m.id) && m.derivedFrom?.some(ref => invalidated.has(ref))) {
                        invalidated.add(m.id); m.status = 'stale'; m.validUntil = at; changed = true;
                    }
                }
                if (derivedFrom.some(ref => invalidated.has(ref))) throw new Error('memory_derivation_invalidated');
            }
            ledger.items.push({ id, scope, kind: input.kind, text: input.text.trim(), evidence: clone(input.evidence),
                status: input.kind === 'hypothesis' ? 'candidate' : 'active', validFrom: at, validUntil: null,
                supersedesId: input.supersedesId || null, derivedFrom, sourceType: input.evidence[0].type });
            ledger.revisionReason = previous ? 'explicit_correction' : 'recorded_evidence';
            return ledger;
        })).payload.items.find(m => m.id === id);
    }
    async function forget(scope, ids) {
        writableScope(scope);
        if (!Array.isArray(ids) || !ids.length || ids.length > 160) throw new Error('memory_invalid_forget');
        return (await repository.update(scope, 'memory', 'ledger', old => {
            const ledger = old || emptyLedger(), forgotten = new Set(ids);
            if (ids.some(id => !ledger.items.some(m => m.id === id) && !ledger.tombstones.some(t => t.id === id))) throw new Error('memory_forget_missing');
            let changed = true;
            while (changed) {
                changed = false;
                for (const m of ledger.items) if (!forgotten.has(m.id) && (m.derivedFrom || []).some(id => forgotten.has(id))) { forgotten.add(m.id); changed = true; }
            }
            if (ledger.tombstones.length + forgotten.size > 2000) throw new Error('memory_tombstone_capacity');
            ledger.items = ledger.items.filter(m => !forgotten.has(m.id));
            for (const id of forgotten) if (!ledger.tombstones.some(t => t.id === id)) ledger.tombstones.push({ id, at: now() });
            ledger.revisionReason = 'forget_with_descendants';
            return ledger;
        })).payload;
    }
    async function recall(scope, query) { const { payload } = await repository.read(scope, 'memory', 'ledger'); return selectMemories(payload?.items || [], query, now()); }
    return { record, forget, recall };
}
async function stageMemoryCandidate({ repository, scope, proposal, messages, now = Date.now() }) {
    writableScope(scope);
    const quote = String(proposal?.evidence || '').trim(), text = String(proposal?.text || '').trim();
    if (quote.length < 8 || quote.length > 1200 || !text || text.length > 3000) throw new Error('proposal_invalid_evidence');
    const source = (messages || []).find(m => m.role === 'user' && String(m.content || '').includes(quote));
    if (!source) throw new Error('proposal_source_not_found');
    const evidence = { type: 'user_message', id: String(source.id || digest({ scope, content: source.content })), quote };
    const id = digest({ scope, text, evidence });
    const current = await repository.read(scope, 'memory_proposal', id);
    if (current.payload) return current.payload;
    const candidate = { id, scope, text, kind: proposal.kind === 'preference' ? 'preference' : 'fact', evidence, status: 'candidate', observedAt: now };
    const saved = await repository.cas(scope, 'memory_proposal', id, 0, candidate);
    return saved?.payload || (await repository.read(scope, 'memory_proposal', id)).payload;
}
module.exports = { createMemoryLedger, stageMemoryCandidate, selectMemories, evidenceValid, CANONICAL_SCOPE };
