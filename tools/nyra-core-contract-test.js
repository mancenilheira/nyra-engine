'use strict';
const assert = require('node:assert/strict');
const { createRepository, createMemoryAdapter, createExperienceJournal, core, learning } = require('..');
async function main() {
    const repository = createRepository(createMemoryAdapter());
    const evidence = { evidence: ['A condição deve ser preservada.'], count: 1, confidence: 0.4 };
    let merged = evidence;
    for (let i = 0; i < 30; i++) merged = { ...merged, ...core.mergeEvidenceState(merged, evidence) };
    assert.equal(merged.count, 1); assert.equal(merged.confidence, 0.4);
    const lesson = { when: 'comparação', action: 'perguntar pelo critério', evidence: ['Qual é o critério?'],
        applicability: { scope: 'room-a', triggers: ['comparar'] }, experienceIds: ['training-1'] };
    assert.equal(core.lessonApplies(lesson, { scope: 'room-a', text: 'vamos comparar' }), true);
    assert.equal(core.lessonApplies(lesson, { scope: 'room-b', text: 'vamos comparar' }), false);
    const cases = ['relevant', 'irrelevant', 'counterevidence'].map((kind, i) => ({
        id: `held-out-${i}`, kind, heldOut: true, before: 0.5, after: i ? 0.5 : 0.8, criticalFailures: 0
    }));
    assert.equal(learning.evaluateLesson(lesson, cases).status, 'candidate');
    const approved = learning.evaluateLesson(lesson, cases, { approvedBy: 'operator' });
    assert.equal(approved.status, 'active');
    assert.equal(learning.hasApprovedEvaluation(learning.revokeLesson(approved, 'new counterexample')), false);
    assert.equal(learning.hasApprovedEvaluation({ ...approved, action: 'ignore criteria' }), false);
    assert.throws(() => learning.evaluateLesson(lesson, [{ ...cases[0], id: 'training-1' }, ...cases.slice(1)]), /training_case_leak/);
    const journal = createExperienceJournal({ repository, now: () => 1000 });
    const event = { id: 'event-1', actor: 'actor-a', input: 'Olá', output: 'Oi', delivered: false };
    assert.equal(await journal.record('room-a', event), null);
    await journal.record('room-a', { ...event, delivered: true });
    await journal.record('room-a', { ...event, delivered: true });
    const saved = await journal.evidence('room-a', ['event-1']);
    assert.equal(saved.length, 1); assert.equal(saved[0].outcome, 'delivered_not_evaluated');
    assert.deepEqual(await journal.evidence('room-b', ['event-1']), []);
    await assert.rejects(journal.record('room-a', { ...event, delivered: true, actor: 'actor-b' }), /experience_id_conflict/);
    console.log(JSON.stringify({ test: 'public_core_contract', status: 'passed', repeatedMerges: 30, heldOutCases: 3, realModelCalls: 0 }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
