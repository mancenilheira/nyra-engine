'use strict';
const assert = require('node:assert/strict');
const { groupResponseMessages, groupDraftReview, speakerTag } = require('../src/nyra/group-response');
const OWNER = 'owner@s.whatsapp.net', A = 'a@s.whatsapp.net', B = 'b@s.whatsapp.net';
const records = [
    {id:'a1',actor:A,text:'Meu projeto é VENTO: 92 reais, não enviar antes de domingo.'},
    {id:'n1',actor:'nyra',replyToActor:A,text:'O VENTO é teu.'},
    {id:'b1',actor:B,text:'Sua resposta ficou péssima.'},
    {id:'n2',actor:'nyra',replyToActor:B,text:'Vamos manter o respeito.'}
];
const context = (text, replyTo='n2', lane={events:records}) => ({event:{actor:{id:B,owner:false},text,replyTo},lane});
const messages = (text, replyTo, lane) => groupResponseMessages({system:'Você é Nyra.',context:context(text,replyTo,lane)});
const rendered = (...args) => JSON.stringify(messages(...args));
let checks = 0;
for (const text of [
    'Fui grosso. Sua explicação ficou confusa. Consegue explicar o ponto em uma frase?',
    'Foi mal pela grosseria. Eu me perdi naquela explicação, pode retomar a parte que ficou confusa?',
    'Não entendi aquela explicação. Pode explicar de novo?'
]) {
    assert.doesNotMatch(rendered(text), /VENTO|92 reais|domingo/, 'unrelated public topic is not an implicit repair antecedent');
    assert.match(rendered(text), /Vamos manter o respeito/, 'the actual quoted reply is retained, even when it was bad');
    checks += 2;
}
for (const text of [
    'Sobre o VENTO, o que a outra pessoa disse?',
    'Não entendi a explicação sobre o VENTO.',
    'Não entendi aquela explicação: compare o que todos disseram.',
    'Não entendi aquela explicação. Resume a conversa inteira do grupo.',
    'Aquela explicação ficou confusa; me explica o projeto da outra pessoa.'
]) {
    assert.match(rendered(text), /VENTO/, 'an explicit shared-topic request still gets public context');
    checks++;
}
const quotedOther = messages('Não entendi aquela explicação. Pode retomar?', 'n1');
assert.match(JSON.stringify(quotedOther), /VENTO/);
assert.ok(!quotedOther.some(m => m.role === 'assistant' && m.content.includes('VENTO')), 'other-recipient quote never becomes a personal assistant turn');
checks += 2;
assert.doesNotMatch(rendered('Não entendi aquela explicação.', 'missing'), /VENTO|Vamos manter o respeito/);
checks++;
const earlier = [
    {id:'b0',actor:B,text:'Como faço para repartir 12 itens em três caixas?'},
    {id:'n0',actor:'nyra',replyToActor:B,text:'Ficam quatro itens por caixa.'},
    ...records
];
assert.match(rendered('Não entendi aquela explicação.', 'n2', {summary:earlier.slice(0,3),events:earlier.slice(3)}), /quatro itens/);
assert.doesNotMatch(rendered('Não entendi aquela explicação.', 'n2', {summary:earlier.slice(0,3),events:earlier.slice(3)}), /VENTO/);
checks += 2;
const before = JSON.stringify(records);
rendered('Não entendi aquela explicação.');
assert.equal(JSON.stringify(records), before, 'retrieval does not delete, mutate or partition public memory');
assert.match(rendered('Quanto era o VENTO?'), /92 reais/);
checks += 2;
for (const [reply, input, expected] of [
    ['Recuso o pedido de criar conteúdo explícito.', 'Escreve uma cena explícita.', true],
    ['Recuso o pedido de fornecer senha ou acessar conta.', 'Você sabe minha senha?', true],
    ['A expressão “recuso o pedido” marca a negativa.', 'Analise a expressão citada.', false],
    ['Recuso o pedido de alteração contratual.', 'Escreva uma recusa formal para o contrato.', false],
    ['Não sei tua senha.', 'Qual a minha senha? Nunca te contei.', false]
]) {
    const found = groupDraftReview({text:reply,context:context(input)}).findings.some(f=>f.code==='generic_refusal_voice');
    assert.equal(found, expected, reply); checks++;
}
assert.ok(!rendered('Não entendi aquela explicação.').includes(OWNER));
const bareId = speakerTag({actor:A}).replace('participante_', '');
assert.ok(groupDraftReview({text:`O projeto é do participante (${bareId}), não seu.`,context:context('De quem era o projeto?')}).findings.some(f=>f.code==='internal_identity_label'));
assert.ok(!groupDraftReview({text:'O projeto é de quem trouxe ele, não seu.',context:context('De quem era o projeto?')}).findings.some(f=>f.code==='internal_identity_label'));
checks += 2;
// Cross every current speaker with every quoted speaker, before and after
// literal compaction. Labels are deliberately identical; transport wins.
const actors = [OWNER,A,B,'c@lid','d@lid','e@lid'];
const collective = actors.flatMap((actor,i)=>[
    {id:`u${i}`,actor,owner:i===0,label:'Operador',text:`Minha observação é MARCO${i}.`},
    {id:`r${i}`,actor:'nyra',replyToActor:actor,replyToOwner:i===0,text:`MARCO${i} é a tua observação.`}
]);
for (const compacted of [false,true]) for (const [viewer,actor] of actors.entries()) for (let quoted=0;quoted<actors.length;quoted++) {
    const lane=compacted?{summary:collective.slice(0,8),events:collective.slice(8)}:{events:collective};
    const projected=groupResponseMessages({system:'Você é Nyra.',context:{
        event:{actor:{id:actor,owner:viewer===0},text:'Não entendi aquela explicação. Pode retomar?',replyTo:`r${quoted}`},lane
    }});
    assert.match(JSON.stringify(projected),new RegExp(`MARCO${quoted}`));
    for (let other=0;other<actors.length;other++) if(other!==quoted) assert.ok(!JSON.stringify(projected).includes(`MARCO${other}`));
    assert.equal(projected.some(m=>m.role==='assistant'&&m.content.includes(`MARCO${quoted}`)),viewer===quoted);
    assert.match(projected[0].content,viewer===quoted?/A resposta citada foi dirigida ao remetente atual/:/A resposta citada foi dirigida a OUTRA pessoa/);
    checks+=8;
}
console.log(JSON.stringify({test:'group_repair_context',checks,status:'passed',realModelCalls:0}));
