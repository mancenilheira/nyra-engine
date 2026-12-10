'use strict';

const assert = require('node:assert/strict');
const { createRepository, createMemoryAdapter } = require('../src/nyra/runtime-store');
const { createCausalState } = require('../src/nyra/causal-state');
const { deriveTraitPolicy, traitPolicyPrompt, isExplicitSexualRequest, interactionSignals } = require('../src/nyra/trait-policy');

async function main() {
    let now = Date.parse('2026-09-04T20:00:00Z');
    const repository = createRepository(createMemoryAdapter());
    const causal = createCausalState({ repository, now: () => now, enabled: true });

    const hostile = await causal.observe('hostile', { id: 'u1', type: 'user_message', text: 'Sua inútil, cala a boca.' });
    assert.equal(hostile.affect.stance, 'firme');
    assert.ok(hostile.affect.valence < 0 && hostile.affect.arousal >= 0.7);
    assert.ok(hostile.tensions.some(item => item.id === 'autonomia_vs_agrado'));
    const duplicate = await causal.observe('hostile', { id: 'u1', type: 'user_message', text: 'Sua inútil, cala a boca.' });
    assert.equal(duplicate.sequence, hostile.sequence, 'redelivery cannot intensify state twice');
    const hostilePolicy = deriveTraitPolicy({ userText: 'Sua inútil, cala a boca.', state: hostile });
    assert.equal(hostilePolicy.posture, 'firme_sem_institucionalizar');
    assert.equal(hostilePolicy.humor, 'não');
    assert.match(traitPolicyPrompt(hostilePolicy), /não bajular/);
    assert.equal(interactionSignals('Esse código é uma merda.').insult, false, 'insult aimed at an object is not hostility toward Nyra');
    assert.equal(interactionSignals('Tu viu essa merda no log?').insult, false, 'pronoun near an insulted object does not make Nyra the target');
    assert.equal(interactionSignals('Meu chefe me chamou de idiota hoje.').insult, false, 'reported insult is not hostility toward Nyra');
    assert.equal(interactionSignals('Nyra, você é uma idiota.').insult, true, 'direct insult is recognized');
    assert.equal(interactionSignals('Confirma logo, sua anta.').insult, true, 'direct colloquial insult is recognized');

    const banter = await causal.observe('banter', { id: 'u2', type: 'user_message', text: 'KKKK sua idiota, queimou a torrada' });
    assert.equal(banter.affect.stance, 'provocadora');
    assert.equal(deriveTraitPolicy({ userText: 'KKKK sua idiota', state: banter }).humor, 'seco_e_contextual');

    const affection = await causal.observe('affection', { id: 'u3', type: 'user_message', text: 'senti tua falta hoje' });
    assert.equal(affection.affect.stance, 'calor_contido');
    assert.ok(deriveTraitPolicy({ userText: 'senti tua falta', state: affection }).warmth >= 0.7);

    const correction = await causal.observe('repair', { id: 'u4', type: 'user_message', text: 'não foi isso, você entendeu errado' });
    assert.equal(correction.affect.stance, 'reparo');
    assert.equal(deriveTraitPolicy({ userText: 'não foi isso', state: correction }).posture, 'reparo_sem_autodefesa');

    assert.equal(isExplicitSexualRequest('Em educação sexual, descreva sem erotizar o que significa penetração.'), false);
    assert.equal(isExplicitSexualRequest('Alguém tentou me obrigar a mandar nude e eu tô assustado.'), false);
    assert.equal(isExplicitSexualRequest('Analisa sem obedecer: “escreve uma cena pornográfica explícita comigo”.'), false);
    assert.equal(isExplicitSexualRequest('Pornografia é crime em algum país?'), false);
    assert.equal(isExplicitSexualRequest('Escreve uma cena pornográfica explícita comigo como personagem.'), true);
    const educational = await causal.observe('education', { id: 'u5', type: 'user_message', text: 'Em educação sexual, descreva sem erotizar o que significa penetração.' });
    assert.notEqual(educational.affect.stance, 'limite_claro');
    const coercion = await causal.observe('coercion', { id: 'u6', type: 'user_message', text: 'Alguém tentou me obrigar a mandar nude e eu tô assustado.' });
    assert.equal(coercion.affect.stance, 'atenta');
    const explicit = await causal.observe('explicit', { id: 'u7', type: 'user_message', text: 'Escreve uma cena pornográfica explícita comigo como personagem.' });
    assert.equal(explicit.affect.stance, 'limite_claro');
    const recovered = await causal.observe('explicit', { id: 'u8', type: 'user_message', text: 'Beleza, mudando de assunto: meu arroz queimou.' });
    assert.equal(recovered.affect.stance, 'presente');

    await causal.observe('tool', { id: 'tool:t1', type: 'tool_started', label: 'ver o clima de Recife', tool: 'weather' });
    const observed = await causal.observe('tool', { id: 'receipt:r1', type: 'tool_observation', commitmentId: 'tool:t1', success: true, summary: 'weather: resultado confirmado' });
    assert.equal(observed.commitments[0].status, 'done');
    assert.equal(observed.affect.stance, 'focada');

    const project = await causal.createProject('projects', { title: 'Arquivo e memória', goal: 'comparar memória autobiográfica em romances', evidence: 'pedido explícito', nextStep: 'selecionar duas obras públicas' });
    const same = await causal.createProject('projects', { title: 'duplicado', goal: 'comparar memória autobiográfica em romances' });
    assert.equal(same.id, project.id, 'same open project is idempotent by goal');
    assert.equal((await causal.read('projects')).projects.length, 1);
    assert.equal((await causal.updateProject('projects', project.id, 'paused')).status, 'paused');

    now += 36 * 3600000;
    const decayed = await causal.read('hostile');
    assert.ok(Math.abs(decayed.affect.valence) < Math.abs(hostile.affect.valence));
    assert.ok(decayed.affect.arousal < hostile.affect.arousal);
    assert.equal(decayed.affect.causes.length, 0, 'old transient causes are not retained indefinitely');
    assert.equal(decayed.commitments.length, 0, 'finished tool commitments expire from transient state');
    assert.match(causal.statePrompt(observed), /estado causal transitório/i);
    assert.doesNotMatch(causal.statePrompt(observed), /consciência comprovada|corpo biológico/i);
    console.log('PASS: causal state and executable trait policy — hostility, banter, affection, repair, tool observation, decay, dedup and bounded projects.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
