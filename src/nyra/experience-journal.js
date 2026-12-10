'use strict';
const { digest, clone } = require('./runtime-store');

// Bounded source journal, NOT another personality or a factual memory store.
// Only the transport may report delivery. Provider drafts are not experiences.
function createExperienceJournal({ repository, now = Date.now } = {}) {
    async function record(scope, { id, actor, input, output, delivered, decision = '', provider = '', receipts = [], reportedCorrection = false }) {
        if (delivered !== true || !id || !actor || !scope || typeof input !== 'string' || typeof output !== 'string') return null;
        const entry = { id: String(id).slice(0, 160), actor: String(actor).slice(0, 160),
            input: input.slice(0, 1600), output: output.slice(0, 1800),
            inputHash: digest(input), outputHash: digest(output),
            truncated: input.length > 1600 || output.length > 1800,
            decision: String(decision).slice(0, 80), provider: String(provider).slice(0, 80),
            origin: 'transport', at: now(), outcome: 'delivered_not_evaluated',
            receipts: receipts.slice(0, 4).map(r => ({ tool: String(r.tool || '').slice(0, 80), status: String(r.status || '').slice(0, 40) })) };
        return (await repository.update(scope, 'experience', 'recent', previous => {
            const state = previous || { version: 1, events: [] };
            const existing = state.events.find(e => e.id === entry.id);
            if (existing) {
                if (existing.inputHash !== entry.inputHash || existing.outputHash !== entry.outputHash || existing.actor !== entry.actor) throw new Error('experience_id_conflict');
                return state;
            }
            // Interpretation of the user's reaction is not a factual verdict.
            // Anchor it to the exact incoming message, never to a model's
            // paraphrase, and only to the same speaker's preceding exchange.
            if (reportedCorrection) {
                const prior = [...state.events].reverse().find(e => e.actor === entry.actor);
                if (prior && entry.at >= prior.at && entry.at - prior.at <= 30 * 60 * 1000) {
                    prior.feedback = { eventId: entry.id, actor: entry.actor, quote: entry.input,
                        kind: 'possible_correction', verified: false, at: entry.at };
                }
            }
            const events = [...state.events, entry].slice(-24);
            while (events.length > 1 && Buffer.byteLength(JSON.stringify(events)) > 180000) events.shift();
            return { ...state, events };
        })).payload;
    }
    async function evidence(scope, ids = []) {
        const state = (await repository.read(scope, 'experience', 'recent')).payload;
        return clone((state?.events || []).filter(e => ids.includes(e.id)));
    }
    async function findEvidence(scope, quote) {
        if (!scope || typeof quote !== 'string' || quote.length < 8 || quote.length > 500) return null;
        const state = (await repository.read(scope, 'experience', 'recent')).payload;
        const source = [...(state?.events || [])].reverse().find(e => e.input.includes(quote));
        return source ? { scope, eventId: source.id, actor: source.actor, quote, at: source.at, origin: 'observed_user_message' } : null;
    }
    async function observeOutcome(scope, { id, eventId, actor, quote, kind }) {
        if (!['correction', 'preference', 'tool_result'].includes(kind) || !id || !eventId || !actor || typeof quote !== 'string' || quote.length < 4 || quote.length > 1200) throw new Error('experience_invalid_outcome');
        return (await repository.update(scope, 'experience', 'recent', previous => {
            const state = previous || { version: 1, events: [] };
            const target = state.events.find(e => e.id === id);
            const source = state.events.find(e => e.id === eventId && e.actor === actor);
            if (!target || !source || source.at < target.at || source.id === target.id || !source.input.includes(quote)) throw new Error('experience_outcome_source_missing');
            if (target.actor !== actor) throw new Error('experience_cross_actor_outcome');
            if (kind === 'tool_result') throw new Error('experience_tool_receipt_required');
            // Reported correction/preference, NOT automatically a factual verdict.
            target.feedback = { eventId, actor, quote, kind, verified: false, at: source.at };
            return state;
        })).payload;
    }
    return { record, evidence, findEvidence, observeOutcome };
}
module.exports = { createExperienceJournal };
