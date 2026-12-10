'use strict';

const { createHash } = require('node:crypto');
const clone = value => JSON.parse(JSON.stringify(value));
function stable(value) {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
    return JSON.stringify(value);
}
const digest = value => createHash('sha256').update(stable(value)).digest('hex');
function validatePayload(value) {
    const text = JSON.stringify(value);
    if (!text || Buffer.byteLength(text) > 240000) throw new Error('runtime_payload_limit');
    if (/"(?:__proto__|prototype|constructor)"\s*:/.test(text)) throw new Error('runtime_unsafe_key');
    return clone(value);
}
function key(scope, kind, id) {
    for (const part of [scope, kind, id]) if (typeof part !== 'string' || !part || part.length > 256 || /[\u0000-\u001f]/.test(part)) throw new Error('runtime_invalid_key');
    return JSON.stringify([scope, kind, id]);
}
function createMemoryAdapter(rows = new Map()) {
    return {
        async read(scope, kind, id) { return clone(rows.get(key(scope, kind, id)) || { revision: 0, payload: null }); },
        async cas(scope, kind, id, revision, payload) {
            const k = key(scope, kind, id);
            if ((rows.get(k)?.revision || 0) !== revision) return null;
            const row = { revision: revision + 1, payload: validatePayload(payload) };
            rows.set(k, row);
            return clone(row);
        },
        async list(scope, kind) {
            return [...rows].filter(([k]) => { const p = JSON.parse(k); return p[0] === scope && p[1] === kind; })
                .map(([k, row]) => ({ id: JSON.parse(k)[2], ...clone(row) })).slice(0, 100);
        }
    };
}
function createSupabaseAdapter(client) {
    return {
        async read(scope, kind, id) {
            key(scope, kind, id);
            const { data, error } = await client.from('nyra_runtime_records').select('revision,payload')
                .eq('scope_id', scope).eq('kind', kind).eq('record_id', id).maybeSingle();
            if (error) throw new Error(`runtime_read:${error.code || error.message}`);
            return data || { revision: 0, payload: null };
        },
        async cas(scope, kind, id, revision, payload) {
            key(scope, kind, id);
            const { data, error } = await client.rpc('nyra_runtime_cas', {
                p_scope: scope, p_kind: kind, p_id: id, p_revision: revision, p_payload: validatePayload(payload)
            });
            if (error) throw new Error(`runtime_write:${error.code || error.message}`);
            return data || null;
        },
        async list(scope, kind) {
            key(scope, kind, 'list');
            const { data, error } = await client.from('nyra_runtime_records').select('record_id,revision,payload')
                .eq('scope_id', scope).eq('kind', kind).order('updated_at', { ascending: false }).limit(100);
            if (error) throw new Error(`runtime_list:${error.code || error.message}`);
            return (data || []).map(r => ({ id: r.record_id, revision: r.revision, payload: r.payload }));
        }
    };
}
function createRepository(adapter) {
    return {
        ...adapter,
        async update(scope, kind, id, transform, attempts = 4) {
            for (let i = 0; i < attempts; i++) {
                const before = await adapter.read(scope, kind, id);
                // Transformations MUST be pure: CAS may retry. External effects belong to the executor.
                const payload = validatePayload(transform(clone(before.payload), before.revision));
                const saved = await adapter.cas(scope, kind, id, before.revision, payload);
                if (saved) return saved;
            }
            throw new Error('runtime_revision_conflict');
        }
    };
}
function createSerialQueue() {
    const pending = new Map();
    return function serial(id, action) {
        const prior = pending.get(id) || Promise.resolve();
        const current = prior.catch(() => {}).then(action);
        pending.set(id, current);
        return current.finally(() => { if (pending.get(id) === current) pending.delete(id); });
    };
}
module.exports = { clone, stable, digest, validatePayload, createMemoryAdapter, createSupabaseAdapter, createRepository, createSerialQueue };
