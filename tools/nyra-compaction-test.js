'use strict';

const assert = require('node:assert/strict');
const {
    normalizeCompactionResult,
    isUsableCompaction,
    deterministicCompaction,
    buildCompactionMetric
} = require('../src/nyra/compaction');

const normalized = normalizeCompactionResult({
    resumo: ' Operador corrigiu um mal-entendido e Nyra reconheceu o erro. ',
    perfil: 'Operador prefere respostas diretas.',
    identity_graph_updates: [
        { type: 'identity', text: 'repara erros com clareza', confidence: 9, strengthDelta: 4, status: 'invalid' },
        { type: 'diagnostico', text: 'conteúdo proibido' }
    ]
});
assert.equal(isUsableCompaction(normalized), true);
assert.equal(normalized.identity_graph_updates.length, 1);
assert.equal(normalized.identity_graph_updates[0].confidence, 0.8);
assert.equal(normalized.identity_graph_updates[0].strengthDelta, 0.2);
assert.equal(normalized.identity_graph_updates[0].status, 'candidate');

assert.equal(isUsableCompaction({ resumo: '', perfil: '' }), false);

const fallback = deterministicCompaction({
    previousSummary: 'Eles estavam discutindo um filme.',
    previousProfile: 'Operador gosta de objetividade.',
    userLabel: 'Operador',
    messages: [
        { role: 'user', content: 'não foi isso que eu quis dizer' },
        { role: 'assistant', content: 'eu li errado. você estava criticando o tom, não o assunto.' },
        { role: 'user', content: 'isso' }
    ]
});
assert.equal(isUsableCompaction(fallback), true);
assert.match(fallback.resumo, /não foi isso|li errado|isso/);
assert.equal(fallback.perfil, 'Operador gosta de objetividade.');
assert.deepEqual(fallback.identity_graph_updates, []);

const metric = buildCompactionMetric({ mode: 'deterministic_fallback', beforeChars: 4000, result: fallback });
assert.equal(metric.ok, true);
assert.equal(metric.mode, 'deterministic_fallback');
assert.ok(metric.reductionRatio > 0);

console.log('nyra-compaction-test: ok');
