'use strict';

const { clone, digest, createSerialQueue } = require('./runtime-store');
const serial = createSerialQueue();
function check(result, operation) {
    if (result.error) throw new Error(`${operation}:${result.error.code || result.error.message}`);
    return result.data;
}
async function savePermanentRows(client, scope, desired, { atomic = false } = {}) {
    return serial(`permanent:${scope}`, async () => {
        const existing = check(await client.from('permanent_memory').select('*').eq('chat_id', scope).order('id', { ascending: true }), 'memory_read');
        const byId = new Map((existing || []).map(m => [String(m.id), m]));
        const byFact = new Map((existing || []).map(m => [digest({ fact: m.fact, type: m.type }), m]));
        const used = new Set();
        const rows = desired.map(raw => {
            const prior = raw.id != null ? byId.get(String(raw.id)) : byFact.get(digest({ fact: raw.fact, type: raw.type }));
            if (raw.id != null && !prior) throw new Error('memory_foreign_or_stale_id');
            if (prior && used.has(String(prior.id))) throw new Error('memory_duplicate_id');
            if (prior) used.add(String(prior.id));
            const row = { ...raw, chat_id: scope };
            if (prior) row.id = prior.id; else delete row.id;
            return row;
        });
        // Validate the entire canonical batch before the first write, not after it.
        if (scope === '__nyra_self__') {
            if ((existing || []).some(m => !used.has(String(m.id)))) throw new Error('canonical_delete_blocked');
            for (const row of rows) {
                const prior = byId.get(String(row.id));
                if (prior && (row.fact !== prior.fact || row.type !== prior.type || row.source !== prior.source)) throw new Error('canonical_mutation_blocked');
                if (!prior && row.source !== 'nyra_memory_pack') throw new Error('canonical_seed_source_required');
            }
        } else if (rows.some(row => row.source === 'nyra_memory_pack')) throw new Error('canonical_source_protected');
        if (atomic && scope !== '__nyra_self__') return check(await client.rpc('nyra_replace_memory', { p_scope: scope, p_expected: existing || [], p_items: rows }), 'memory_commit');
        // Compatibility path: write first, then remove only known IDs. Single writer only.
        // Never fall back here after a failed RPC: an ambiguous RPC may already have committed.
        const saved = [];
        for (const row of rows) {
            const result = row.id != null
                ? await client.from('permanent_memory').update(row).eq('chat_id', scope).eq('id', row.id).select('*').single()
                : await client.from('permanent_memory').insert(row).select('*').single();
            saved.push(check(result, 'memory_write'));
        }
        const kept = new Set(saved.map(m => String(m.id)));
        const removed = (existing || []).filter(m => !kept.has(String(m.id))).map(m => m.id);
        if (scope === '__nyra_self__' && removed.length) throw new Error('canonical_delete_blocked');
        if (removed.length) check(await client.from('permanent_memory').delete().eq('chat_id', scope).in('id', removed), 'memory_delete');
        return saved;
    });
}
function selectCompactionBatch(messages, maxChars = 6500) {
    const batch = [];
    let chars = 0;
    for (const message of messages.slice(0, 25)) {
        const size = String(message.content || '').length + 80;
        if (batch.length && chars + size > maxChars) break;
        if (size > 180000) throw new Error('compaction_message_requires_review');
        batch.push(clone(message)); chars += size;
    }
    return batch;
}
function filterCurrentVectorEvidence(rows, current, scope) {
    const active = new Map((current || []).filter(m => (!m.status || m.status === 'active') && m.id != null).map(m => [String(m.id), m]));
    return (rows || []).filter(row => {
        const source = active.get(String(row.source_id));
        return source && (!row.chat_id || row.chat_id === scope) && (!row.source_table || row.source_table === 'permanent_memory') && source.fact === row.content;
    });
}
async function prepareCompaction(client, scope) {
    const state = check(await client.from('chat_state').select('*').eq('chat_id', scope).maybeSingle(), 'compaction_state');
    if (!state) return null;
    const cursor = check(await client.from('nyra_runtime_records').select('payload').eq('scope_id', scope).eq('kind', 'cursor').eq('record_id', 'compaction').maybeSingle(), 'compaction_cursor');
    const rows = check(await client.from('memory').select('id,role,content').eq('chat_id', scope).gt('id', cursor?.payload?.throughId || 0).order('id', { ascending: true }).limit(25), 'compaction_messages');
    return { state, messages: selectCompactionBatch(rows || []) };
}
async function commitCompaction(client, scope, prepared, nextState) {
    return check(await client.rpc('nyra_commit_compaction', {
        p_scope: scope, p_expected_updated_at: prepared.state.updated_at,
        p_state: { compactSummary: nextState.compactSummary, userProfile: nextState.userProfile || null },
        p_messages: prepared.messages
    }), 'compaction_commit');
}
module.exports = { savePermanentRows, selectCompactionBatch, prepareCompaction, commitCompaction, filterCurrentVectorEvidence, check };
