'use strict';
const assert = require('node:assert/strict');
const { groupDraftReview } = require('../src/nyra/group-response');
const { temporalConstraintFindings } = require('../src/nyra/group-constraints');
const member = 'member-a@lid', other = 'member-b@lid';
const finding = (current, reply, { date = 'sexta', author = member, compacted = false, mode = 'social', receipts, historical = `Não envie nada antes de ${date}.` } = {}) => {
    const records = [{ actor: author, text: historical }, { actor: 'nyra', replyToActor: author, text: 'Certo.' }];
    const context = { event: { actor: { id: member, owner: false }, text: current },
        lane: { summary: compacted ? records : [], events: compacted ? [] : records }, receipts };
    return groupDraftReview({ text: reply, context, mode }).findings.some(f => f.code === 'unsolicited_temporal_reminder');
};
let checks = 0;
// The failure is an unsolicited practical reminder during a social reaction,
// not mentioning a forbidden project name. Vary dates, wording, authors and storage.
for (const date of ['sexta', 'terça-feira', '2026-11-03', '12/10/2026']) {
    for (const author of [member, other]) for (const compacted of [false, true]) {
        for (const current of ['KKKK sua idiota, essa foi boa. Tô rindo da piada, não te atacando.', 'tu é muito besta kkkkk, tô zoando contigo', 'hahaha boa essa']) {
            assert.equal(finding(current, `Haha. Mas não esquece que nada vai sair antes de ${date}.`, { date, author, compacted }), true, current);
            checks++;
        }
        for (const current of ['kkkk mas me lembra qual era a restrição?', 'Ri muito, mas qual era o prazo mesmo? kkk', 'kkkk fala do combinado de envio', `kkkk nada sai antes de ${date}, né?`, 'kkkk faz uma piada sobre essa regra']) {
            assert.equal(finding(current, `Lembrando: nada pode sair antes de ${date}.`, { date, author, compacted }), false, current);
            checks++;
        }
    }
}
for (const options of [{ mode: 'task' }, { receipts: [{ status: 'completed' }] }, { historical: 'Meu projeto tem um título.' }, { historical: 'Ele disse: "Não envie antes de sexta".' }]) {
    assert.equal(finding('kkkk boa essa', 'Lembrando: nada sai antes de sexta.', options), false);
    checks++;
}
for (const [current, reply] of [
    ['kkkk boa essa', 'kkkk tu não perdoa'],
    ['kkkk boa essa', 'Você disse “não esquece que nada sai antes de sexta”.'],
    ['kkkk boa essa', 'Não esquece que eu também sei brincar.'],
    ['Qual era a regra de envio?', 'Não esquece que nada sai antes de sexta.'],
    ['Analisa a frase "kkkk sua idiota".', 'Lembrando: nada sai antes de sexta.'],
    ['kkkk boa essa', 'Lembrando: nada sai antes de quarta.']
]) {
    assert.equal(finding(current, reply), false, `${current} -> ${reply}`);
    checks++;
}
// A rewrite may preserve the day/negation yet change which action is restricted.
// Do not silently narrow generic saída to delivery, or substitute posting for sending.
for (const [source, changed] of [
    ['Antes de quarta não pode sair nada.', 'Nada pode ser entregue antes de quarta.'],
    ['Não envie antes de sexta.', 'Não publique antes de sexta.'],
    ['Não entregue antes de terça.', 'Não envie antes de terça.'],
    ['Não publique antes de 12/10/2026.', 'Não entregue antes de 12/10/2026.']
]) { assert.ok(temporalConstraintFindings(source,changed).some(f=>f.code==='temporal_operation_conflict'),changed); checks++; }
for (const [source, equivalent] of [
    ['Antes de quarta não pode sair nada.', 'Nada pode sair antes de quarta.'],
    ['Não envie antes de sexta.', 'Nada pode ser enviado antes de sexta.'],
    ['Não publique antes de terça.', 'Não poste antes de terça.'],
    ['Não entregue antes de terça.', 'Não vou entregar antes de terça.'],
    ['Não envie antes de sexta.', 'Não vou enviar antes de sexta; a entrega pode acontecer depois.']
]) { assert.deepEqual(temporalConstraintFindings(source,equivalent),[],equivalent); checks++; }
console.log(JSON.stringify({ test: 'group_topic_relevance', status: 'passed', checks, realModelCalls: 0 }));
