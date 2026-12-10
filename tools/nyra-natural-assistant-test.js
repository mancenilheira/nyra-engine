'use strict';
const assert = require('node:assert/strict');
const { createRepository, createMemoryAdapter } = require('../src/nyra/runtime-store');
const { createAssistantRuntime } = require('../src/nyra/assistant-runtime');
const { calendar } = require('../src/nyra/safe-tools');
const { fastIntent, relativeOffset, holidayRegion } = require('../src/nyra/natural-assistant');
globalThis.fetch = () => { throw new Error('NO_NETWORK'); };
async function main() {
    let checks = 0, sequence = 0, timestamp = Date.parse('2026-09-04T02:30:00Z'), queries = [], routerCalls = 0, routerReply;
    const equal = (a, b, label) => { assert.deepEqual(a, b, label); checks++; };
    const match = (a, b, label) => { assert.match(a, b, label); checks++; };
    const repository = createRepository(createMemoryAdapter());
    const args = { repository, now: () => timestamp, search: async q => { queries.push(q); return 'Calendário da fixture: exemplo, não calendário real. https://example.test/calendar'; },
        draft: async () => 'Texto simulado', interpret: async input => { routerCalls++; return typeof routerReply === 'function' ? routerReply(input) : routerReply; } };
    let runtime = createAssistantRuntime(args);
    const handle = (text, extra = {}) => runtime.handleNatural('owner', text, { mode: 'enabled', authorized: true, messageId: `m${++sequence}`, ...extra });
    equal(calendar({}, timestamp).today, '2026-09-03', 'UTC date does not override configured local day');
    equal(calendar({ offsetDays: 5 }, timestamp).date, '2026-09-08');
    equal(calendar({ offsetDays: 1 }, Date.parse('2024-03-10T05:30:00Z'), 'America/New_York').date, '2024-03-11', 'DST is calendar arithmetic');
    equal(calendar({ offsetDays: 1 }, Date.parse('2024-02-28T12:00:00Z')).date, '2024-02-29');
    equal(calendar({ offsetDays: 2 }, Date.parse('2026-12-31T12:00:00Z')).date, '2027-01-02');
    assert.throws(() => calendar({ offsetDays: 100000 })); checks++;
    equal(relativeOffset('daqui cinco dias'), 5);
    equal(holidayRegion('Moro em Palmas, TO'), 'Palmas, TO, Brasil (incluir nacionais, estaduais e municipais)');
    equal(holidayRegion('Moro em Palmas'), null, 'city alone not enough to assume jurisdiction');
    equal(holidayRegion('feriados nacionais do Brasil'), 'feriados nacionais do Brasil');
    for (const text of ['oi', 'kkkk', 'Não pesquisa isso', 'Não pesquise feriados hoje', 'Se eu pedir calcula 2+2, o que faria?', '"calcula 2+2"', '> guarda isso', 'Ele disse calcula 2+2']) {
        equal(fastIntent(text)?.action, 'chat', text);
        equal(await handle(text), null, text);
    }
    equal(await handle('calcula 2+2', { authorized: false }), null);
    equal(await handle('calcula 2+2', { mode: 'observe' }), null);
    equal(await handle('calcula 2+2', { mode: 'off' }), null);
    equal((await handle('calcula 2+2', { messageId: '' })).source, 'intent_no_delivery_id');
    const a = await handle('quanto é 2+2?', { messageId: 'same' });
    match(a.text, /2\+2 = 4/);
    equal(await handle('quanto é 2+2?', { messageId: 'same' }), a, 'dedup replays confirmed result, not effect');
    equal((await runtime.engine.list('owner')).length, 1);
    equal((await handle('quanto é 9*9?', { messageId: 'same' })).source, 'intent_pending');
    match((await handle('hoje é que dia mesmo?')).text, /3 de setembro de 2026/);
    equal(routerCalls, 0, 'simple commands need zero models');
    const paper='Proposta para conversar. '+ 'O projeto prevê uma pesquisa em 2026. '.repeat(130);
    equal(await handle(paper),null,'long proposal reaches conversation');
    equal((await handle('Execute '+paper)).source,'intent_limit');
    equal(await handle('Não é para executar, só queria saber o que achou.'),null);
    match((await handle('tu lembra os comandos seu de grupo?')).text,/só aquela resposta/);
    match((await handle('você consegue pesquisar na internet?')).text,/configurada/);
    equal(routerCalls,0);equal(queries.length,0);
    for (const request of ['Esse frio de Curitiba piora amanhã? Confere pra mim.', 'Vai nevar em Gramado amanhã?', 'Esse calor em Cuiabá alivia amanhã?']) {
        equal(fastIntent(request), null, 'relative time does not silently choose calendar');
        routerReply = input => { equal(input.text, request); return { action: 'tools', confidence: 'high', quote: request, steps: [{ tool: 'search', args: { query: request } }] }; };
        const before = queries.length;
        equal((await handle(request)).source, 'natural_tool_receipt');
        equal(queries.length, before + 1, 'weather request reaches semantic routing');
    }
    match((await handle('Que dia da semana é amanhã?')).text, /4 de setembro de 2026/);
    // Keep the original calendar tests below independent of the new fixtures.
    queries = []; routerCalls = 0;
    const holiday = 'hmm, hoje é que dia mesmo? será que daqui 5 dias vai ter feriado?';
    const ask = await handle(holiday);
    match(ask.text, /2026-09-08/); match(ask.text, /cidade/); equal(queries.length, 0);
    equal((await handle('sim')).source, 'intent_clarification', 'yes cannot fill a missing city');
    // Restart between request and location reply retains reference day, even across midnight.
    runtime = createAssistantRuntime(args); timestamp += 120000;
    const holidayResult = await handle('Palmas, TO');
    equal(holidayResult.status, 'completed'); match(queries[0], /Palmas, TO/); match(queries[0], /2026-09-08/); match(queries[0], /ponto facultativo/);
    equal(routerCalls, 0);
    const rememberedLocation = await handle('amanhã tem feriado?', { recentMessages: [{ role: 'assistant', content: 'Moro em Salvador, BA' }, { role: 'user', content: 'Moro em Recife, PE' }] });
    equal(rememberedLocation.status, 'completed'); match(queries.at(-1), /Recife/);
    await handle(holiday); await handle('deixa pra lá');
    equal((await repository.read('owner', 'dialogue', 'natural')).payload.pending, null);
    await handle(holiday); timestamp += 300001;
    routerReply = { action: 'chat' };
    const callsBeforeExpiry = queries.length;
    equal(await handle('sim'), null); equal(queries.length, callsBeforeExpiry, 'expired approval never executes');
    const question = 'Talvez valha pesquisar bibliotecas?';
    routerReply = { action: 'tools', confidence: 'medium', quote: question, steps: [{ tool: 'search', args: { query: 'bibliotecas' } }] };
    equal((await handle(question)).source, 'intent_confirmation');
    const beforeConfirm = queries.length;
    runtime = createAssistantRuntime(args);
    const confirmed = await handle('pode sim', { messageId: 'confirmed' });
    equal(confirmed.status, 'completed'); equal(queries.length, beforeConfirm + 1);
    await handle('pode sim', { messageId: 'confirmed' }); equal(queries.length, beforeConfirm + 1);
    const history = [{ role: 'assistant', content: 'Resposta curta.' }];
    routerReply = input => { equal(input.recent, history); return { action: 'chat' }; };
    equal(await handle('Tá frio esse teu jeito, né?', { recentMessages: history }), null);
    const explicit = 'Pesquisa bibliotecas abertas em Recife';
    routerReply = { action: 'tools', confidence: 'high', quote: explicit, steps: [{ tool: 'search', args: { query: 'bibliotecas Recife' } }] };
    equal((await handle(explicit)).status, 'completed');
    for (const malicious of [
        { ...routerReply, quote: 'isso não foi dito' },
        { ...routerReply, steps: [{ tool: 'send_email', args: { to: 'x' } }] },
        { ...routerReply, steps: [{ tool: 'calculate', args: { expression: 'process.exit()' } }] },
        { ...routerReply, steps: [{ tool: 'calculate', args: { expression: '1+1', authorization: true } }] },
        { action: 'note', confidence: 'high', quote: explicit, body: 'inferência não autorizada' },
        { action: 'command', confidence: 'high', quote: explicit, command: { name: 'esquecer-nota', body: 'x' } },
        { action: 'command', confidence: 'high', quote: explicit, command: { name: 'executar', body: 'foreign' } },
        { ...routerReply, steps: [{ tool: 'calculate', args: { expression: '1+1' }, dependsOn: [1] }] }
    ]) {
        routerReply = malicious;
        equal((await handle(explicit)).source, 'intent_error', 'invalid proposal denied');
    }
    routerReply = { action: 'unsupported', quote: 'envia isso', confidence: 'high' };
    equal((await handle('envia isso')).source, 'capability_limit');
    // Real 04/09 failure: correct arithmetic in the wrong step field. Keep the
    // executor fail-closed; the contract must teach the model the `args` shape.
    const observedRequest = 'O ingresso era 80, subiu 25% e caiu 20%. Quanto ficou?';
    const beforeMalformed = (await runtime.engine.list('owner')).length;
    routerReply = { action: 'tools', confidence: 'high', quote: observedRequest, question: null,
        steps: [{ tool: 'calculate', body: { expression: '80*1.25*0.8' } }] };
    equal((await handle(observedRequest)).source, 'intent_error', 'body is not silently treated as args');
    equal((await runtime.engine.list('owner')).length, beforeMalformed, 'malformed intent creates no task');
    routerReply = { ...routerReply, steps: [{ tool: 'calculate', args: { expression: '80*1.25*0.8' } }] };
    match((await handle(observedRequest)).text, /= 80/);
    for (const request of [
        'Me ajuda a deixar pronta uma mensagem educada pedindo retorno da Ana.',
        'Ajude-me a formular um convite curto para o grupo.',
        'Dá uma mão para montar um texto simples de agradecimento.'
    ]) {
        routerReply = input => { equal(input.text, request); return { action: 'tools', confidence: 'high', quote: request, steps: [{ tool: 'draft', args: { instruction: request } }] }; };
        const beforeRouter = routerCalls;
        equal((await handle(request)).source, 'natural_tool_receipt');
        equal(routerCalls, beforeRouter + 1, 'indirect request reaches interpreter, not an automatic execution shortcut');
    }
    for (const text of ['Não pesquisa nada, só me ajuda a pensar.', 'Ele disse: me ajuda a escrever isso.', 'Me ajuda, tô nervoso.']) {
        routerReply = { action: 'chat' };
        const beforeTasks = (await runtime.engine.list('owner')).length;
        equal(await handle(text), null);
        equal((await runtime.engine.list('owner')).length, beforeTasks, 'help wording alone cannot grant execution');
    }
    equal((await handle('anota: meu projeto se chama Cedro')).source, 'memory_commit');
    match((await runtime.ledger.recall('owner', 'Cedro'))[0].text, /Cedro/);
    equal((await runtime.ledger.recall('other', 'Cedro')).length, 0);
    const other = createAssistantRuntime({ repository: createRepository(createMemoryAdapter()), now: () => timestamp });
    equal((await other.handleNatural('owner', 'daqui 5 dias tem feriado nacional do Brasil?', { authorized: true, mode: 'enabled', messageId: 'no-search' })).source, 'capability_limit');
    equal(await other.handleNatural('owner', 'oi', { authorized: true, mode: 'enabled', messageId: 'greeting' }), null);
    match((await handle('o que você pode fazer?')).text, /rascunhos/);
    const task = await runtime.engine.create('owner', 'Preparar conta', [{ tool: 'calculate', args: { expression: '7*8' } }]);
    const taskRequest = 'continua aquela conta';
    routerReply = { action: 'command', confidence: 'high', quote: taskRequest, command: { name: 'continuar', body: task.id } };
    equal((await handle(taskRequest)).status, 'completed');
    const pendingOne = await runtime.engine.create('owner', 'Primeira pesquisa', [{ tool: 'calculate', args: { expression: '1+1' } }]);
    await runtime.engine.create('owner', 'Segunda pesquisa', [{ tool: 'calculate', args: { expression: '2+2' } }]);
    routerReply = { action: 'command', confidence: 'high', quote: 'continua ela', command: { name: 'continuar', body: pendingOne.id } };
    equal((await handle('continua ela')).source, 'intent_clarification', 'model confidence cannot choose between ambiguous tasks');
    equal((await runtime.engine.get('owner', pendingOne.id)).payload.status, 'ready');
    await handle(holiday);
    routerReply = { action: 'chat' };
    equal(await handle('O que você pensa sobre filmes?'), null, 'changed topic must not keep demanding holiday location');
    const failing = createAssistantRuntime({ repository: createRepository({ ...createMemoryAdapter(), cas: async () => { throw new Error('offline'); } }), search: args.search });
    const beforeFailure = queries.length;
    equal((await failing.handleNatural('owner', 'calcula 3+3', { mode: 'enabled', authorized: true, messageId: 'fail' })).source, 'intent_error');
    equal(queries.length, beforeFailure);
    console.log(`PASS: natural assistant — ${checks} checks; no real providers; calendar, ambiguity, context, restart, permission and duplicate gates.`);
}
main().catch(err => { console.error(err); process.exitCode = 1; });
