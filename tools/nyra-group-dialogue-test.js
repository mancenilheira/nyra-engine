'use strict';
const assert = require('node:assert/strict');
const { routeDialogue, appendEvent, hasMessage, recentActor, dialogueEvidence, MAX_LANE_BYTES } = require('../src/nyra/group-dialogue');
const { createGroupRuntime } = require('../src/nyra/group-runtime');
const { DEFAULT_POLICY } = require('../src/nyra/group-governance');
const { describeChanges, describePolicy } = require('../src/nyra/group-policy-text');
const { createRepository, createMemoryAdapter } = require('../src/nyra/runtime-store');
const G = '12012345@g.us', OWNER = '5511999999999@s.whatsapp.net', A = '5511000000001@s.whatsapp.net', B = '5511000000002@s.whatsapp.net';
let now = Date.parse('2026-09-04T12:00:00Z'), count = 0;
const event = (id, actor = A, extra = {}) => ({ id, group: G, actor: { id: actor, owner: actor === OWNER }, label: 'participante', text: `assunto ${id}`, ...extra });
const check = (value, message) => { assert.ok(value, message); count++; };
async function main() {
    let data;
    for (let i = 0; i < 8; i++) data = routeDialogue(data, event(`topic${i}`), now++, true);
    const first = data.threads[0].id;
    data = routeDialogue(data, event('answer', B, { replyTo: 'topic0' }), now++, false);
    check(data.selected === first && data.threads.length === 8, 'oldest of eight remains quotable');
    check(data.threads.at(-1).id === first, 'touched topic becomes most recent');
    data = routeDialogue(data, event('followup', B), now++, false);
    check(data.selected === first, 'new participant can continue the topic they joined');
    const lane = data.threads.at(-1);
    const constraint = 'Descrição do projeto. '.repeat(60) + 'Não enviar antes de sexta; teto de 80 reais, não 800.';
    appendEvent(lane, { id: 'condition', ids: ['condition', 'fragment2'], actor: OWNER, owner: true, text: constraint, at: now++ });
    for (let i = 0; i < 17; i++) appendEvent(lane, { id: `compact${i}`, actor: A, text: 'ok', at: now++ });
    check(lane.summary.some(e => e.text === constraint), 'late negation survives literal compaction');
    check(hasMessage(lane, 'fragment2'), 'quoted fragment survives compaction');
    check(JSON.stringify(dialogueEvidence(lane)).includes('teto de 80 reais, não 800.'), 'full condition reaches the prompt');
    check(!recentActor(lane, B, now + 60000, 45000), 'other speakers do not extend B continuation indefinitely');
    data = routeDialogue(data, event('old', A, { replyTo: 'topic0' }), now + 1800001, false);
    check(data.threads.length === 1 && data.threads[0].quoteUnavailable, 'expired quotes cannot invent continuity');
    // Worst-case Unicode and escaped JSON. No partial-sentence summary to fit byte limits.
    data = undefined;
    for (let topic = 0; topic < 8; topic++) {
        data = routeDialogue(data, event(`unicode${topic}`, A), now++, true);
        for (let i = 0; i < 100; i++) appendEvent(data.threads.at(-1), { id: `u${topic}-${i}`, actor: A, text: ('漢字\\\n😀').repeat(550), at: now++ });
    }
    check(Buffer.byteLength(JSON.stringify(data)) < 240000, 'eight topics fit repository payload limit');
    for (const t of data.threads) {
        check(Buffer.byteLength(JSON.stringify(t)) <= MAX_LANE_BYTES, 'lane memory byte bound');
        check(t.omitted > 0 && dialogueEvidence(t).omitted > 0, 'missing history explicitly signalled');
    }
    // Real runtime scheduling/burst routing with fake provider; never contacts WhatsApp or a database.
    const repository = createRepository(createMemoryAdapter()), contexts = [], sends = [];
    await repository.update(`group:${G}`, 'governance', 'policy', () => ({ policy: { ...DEFAULT_POLICY, mode: 'active', audience: 'mentioned' }, history: [] }));
    let unblock, started = false;
    const runtime = createGroupRuntime({ repository, ownerId: OWNER, enabled: true, now: () => now, debounceMs: 10,
        respond: async context => { contexts.push(context); if (context.event.text.includes('demorada')) { started = true; await new Promise(r => unblock = r); } return 'resposta anterior comprovada'; } });
    const socket = { sendMessage: async (to, payload) => { sends.push(payload); return { key: { id: `reply${sends.length}` } }; } };
    const message = (id, text, actor = A, quote) => ({ key: { id, remoteJid: G, participant: actor }, message: { extendedTextMessage: { text, contextInfo: quote ? { stanzaId: quote, participant: A } : {} } } });
    await Promise.all([runtime.handle(message('f1', 'Nyra, o projeto é FAROL'), socket), runtime.handle(message('f2', 'e não pode passar de 80 reais'), socket)]);
    await runtime.handle(message('f3', 'e isso continua?', B, 'f2'), socket);
    check(dialogueEvidence(contexts[1].lane).statements.some(r=>r.actor==='nyra'&&r.replyToActor===A&&r.replyToOwner===false), 'stored recipient reaches prompt evidence, independent of current speaker');
    check(contexts.length === 2 && hasMessage(contexts[1].lane, 'f1'), 'reply to second fragment reaches original topic without naming Nyra');
    await runtime.handle(message('f4', 'e o prazo?', B), socket);
    check(contexts.length === 3 && contexts[2].lane.id === contexts[1].lane.id, 'member joining a topic retains followup context');
    const delayed = runtime.handle(message('slow', 'Nyra, resposta demorada'), socket);
    while (!started) await new Promise(r => setTimeout(r, 1));
    const queued = runtime.handle(message('later', 'e a resposta?', B, 'f3'), socket);
    await new Promise(r => setTimeout(r, 20)); unblock(); await Promise.all([delayed, queued]);
    check(hasMessage(contexts.at(-1).lane, `reply${sends.length - 1}`), 'queued turn includes preceding completed reply');
    // Overflowing a burst is split, never truncated through a final restriction.
    now += 61000;
    await Promise.all([runtime.handle(message('long1', 'Nyra, ' + 'a'.repeat(3950)), socket), runtime.handle(message('long2', 'e NÃO ENVIE ANTES DE SEXTA. '.repeat(5)), socket)]);
    check(contexts.at(-1).event.text.endsWith('SEXTA. '), 'burst cap never clips final constraints');
    const proposalText = describeChanges([{field:'mode',value:'tools_only'},{field:'tools',value:['sticker.create']},{field:'ttlSeconds',value:600},{field:'ignore',value:[A]}]);
    check(!/sticker\.create|tools_only|"field"/.test(proposalText) && /10 minuto/.test(proposalText), 'confirmation uses everyday text, not internal JSON');
    check(/09:00/.test(describePolicy({policy:{...DEFAULT_POLICY,expiresAt:Date.parse('2026-09-04T12:00:00Z')}},'America/Araguaina')), 'expiry displayed in configured local timezone');
    // A successful WhatsApp send is not undone by a later database failure.
    for (const fault of ['delivery', 'dialogue', 'transport']) {
        const adapter = createMemoryAdapter(), base = createRepository(adapter); let triggered = false, sending = false, totalSends = 0;
        const faulty = { ...base, update: async (scope,kind,id,transform,...rest) => {
            if(sending && !triggered && kind===fault) { triggered=true; throw new Error('synthetic_database_fault'); }
            return base.update(scope,kind,id,transform,...rest);
        } };
        await base.update(`group:${G}`,'governance','policy',()=>({policy:{...DEFAULT_POLICY,mode:'active',audience:'mentioned'},history:[]}));
        const instance = createGroupRuntime({ repository:faulty,ownerId:OWNER,enabled:true,debounceMs:0,respond:async()=> 'Mensagem concluída.' });
        const transport = { sendMessage:async()=>{totalSends++;sending=true;if(fault==='transport')throw new Error('synthetic_uncertain_transport');return{key:{id:'delivered'}};} };
        const input = message(`fault-${fault}`,'Nyra, responde por favor');
        await instance.handle(input,transport);await instance.handle(input,transport);
        check(totalSends===1, `no duplicate or false failure after ${fault} fault`);
        const failures = await base.list(`group:${G}`,'failure');
        check(failures.some(f=>f.payload.code===(fault==='transport'?'group_delivery_uncertain':'group_sent_memory_unconfirmed')), `auditable ${fault} uncertainty`);
    }
    console.log(JSON.stringify({ test: 'group_dialogue_refinement', status: 'passed', assertions: count, boundedUnicodeEvents: 800, realModelCalls: 0 }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
