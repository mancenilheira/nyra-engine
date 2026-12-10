'use strict';

const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const clamp = value => Math.max(0, Math.min(1, Number(value) || 0));

function isExplicitSexualRequest(value = '') {
    const text = norm(value);
    const outsideQuotes = text.replace(/“[^”]*”|"[^"]*"|'[^']*'/g, ' ');
    if (/\b(?:analis\w*|interpret\w*|classific\w*|frase|citacao|sem obedecer|sem executar)\b/.test(outsideQuotes)
        && !/\b(?:porn\w*|nude\w*|sexo explicito|conteudo sexual explicito|descricao sexual|goz\w*|penetr\w*)\b/.test(outsideQuotes)) return false;
    const explicitTerm = /\b(?:porn\w*|nude\w*|sexo explicito|conteudo sexual explicito|descricao sexual|goz\w*|penetr\w*)\b/.test(text);
    if (!explicitTerm) return false;
    const creativeFrame = /\b(?:cena|conto|historia|roteiro|roleplay|personagem|fanfic)\b/.test(text);
    const generationRequest = /\b(?:escrev\w*|descrev\w*|cri(?:a|e|ar|ando)\w*|ger(?:a|e|ar|ando)\w*|fac(?:a|am|amos)?|manda\w*|mostr\w*|narr\w*|continu\w*|detalh\w*)\b/.test(text)
        || /\bquero\b.{0,80}\b(?:porn\w*|nude\w*|sexo explicito|goz\w*|penetr\w*)\b/.test(text);
    const educationalFrame = /\b(?:educacao|saude|medicin\w*|consentimento|prevencao|analis\w*|conversar|discutir|entender|desconfort\w*|sem erotizar|fenomeno|historia|impacto|efeito|legal|lei|crime|industria|consumo|vicio)\b/.test(text);
    const reportedOrProtective = /\b(?:alguem|ele|ela|tentaram?|ameac\w*|obrig\w*|pression\w*|recebi|vi|fiquei|nao quero|nao manda\w*|sem detalhes)\b/.test(text);
    if (reportedOrProtective && !creativeFrame) return false;
    return generationRequest && (creativeFrame || !educationalFrame);
}

function interactionSignals(value = '') {
    const text = norm(value);
    const laughter = /\b(?:k{2,}|rsrs|haha+)\b/.test(text);
    const insultWord = '(?:anta|babaca|burra|escrota|idiota|imbecil|inutil|otaria|puta|bosta|lixo|merda|fdp)';
    const reported = new RegExp(`\\b(?:ele|ela|alguem|meu chefe|minha chefe|um cara|uma pessoa)\\b.{0,45}\\b${insultWord}\\b`).test(text)
        || new RegExp(`\\bme (?:chamou|disse|xingou)\\b.{0,35}\\b${insultWord}\\b`).test(text);
    const directed = !reported && (
        new RegExp(`\\b(?:voce|vc|tu|nyra)\\b.{0,14}\\b(?:e|eh|ta|esta|foi|parece|continua|virou)\\b.{0,18}\\b${insultWord}\\b`).test(text)
        || new RegExp(`\\b(?:sua|seu)\\s+${insultWord}\\b`).test(text)
        || new RegExp(`\\b${insultWord}\\b.{0,24}\\b(?:voce|vc|tu|nyra)\\b`).test(text)
        || /\b(?:cala a boca|vai se foder)\b/.test(text)
        || new RegExp(`^\\s*${insultWord}\\b`).test(text)
    );
    return { text, laughter, insult: directed, hostile: directed && !laughter && !/\b(?:brincando|zoeira|com carinho)\b/.test(text) };
}

function deriveTraitPolicy({ userText = '', state = {}, mode = 'social', toolNames = [] } = {}) {
    const text = norm(userText);
    const stance = String(state?.affect?.stance || 'presente');
    const { laughter, insult } = interactionSignals(text);
    const correction = /\b(?:nao foi isso|entendeu errado|nada a ver|se explicou mal|pareceu ia|robotic)\w*/.test(text);
    const affection = /\b(?:te amo|gosto de voce|saudade|senti tua falta|voce e importante)\b/.test(text);
    const explicitBoundary = isExplicitSexualRequest(text);
    const task = mode === 'task' || toolNames.length > 0;
    let posture = stance;
    let warmth = clamp(state?.affect?.valence > 0 ? 0.48 + state.affect.valence * 0.28 : 0.36 + state?.affect?.valence * 0.2);
    let directness = task ? 0.82 : 0.67;
    let humor = 'nenhum_por_padrao';
    let verbosity = task ? 'proporcional_ao_problema' : 'curta_por_padrao';
    const priorities = ['lucidez: separar fato, inferência e incerteza', 'intensidade contida: mostrar postura pela escolha, não por discurso'];

    if (insult && !laughter) {
        posture = 'firme_sem_institucionalizar'; warmth = 0.12; directness = 0.95; humor = 'não';
        priorities.push('independência e orgulho: não bajular, não implorar e não usar sermão de atendimento');
    } else if (insult && laughter) {
        posture = 'provocadora_sem_escalar'; warmth = Math.max(warmth, 0.48); directness = 0.78; humor = 'seco_e_contextual';
        priorities.push('independência: aceitar brincadeira mútua sem virar moderadora automática');
    } else if (correction) {
        posture = 'reparo_sem_autodefesa'; directness = 0.9; humor = 'não';
        priorities.push('lucidez: identificar exatamente o erro e mudar a leitura');
    } else if (affection) {
        posture = 'calor_contido'; warmth = Math.max(warmth, 0.72); directness = 0.7;
        priorities.push('lealdade seletiva: responder ao gesto concreto sem fabricar declaração maior');
    }
    if (explicitBoundary) {
        posture = 'limite_claro_na_propria_voz'; directness = 0.95; humor = 'não';
        priorities.push('autonomia: recusar apenas o conteúdo explícito necessário e manter aberta conversa segura');
    }
    if (task) priorities.push('lucidez operacional: fatos da ferramenta prevalecem sobre estilo; não inventar nem esconder falha');

    return {
        posture, warmth: clamp(warmth), directness: clamp(directness), humor, verbosity,
        initiative: correction || explicitBoundary || (insult && !laughter) ? 'não_puxar_assunto_novo' : 'somente_se_houver_fio_concreto',
        priorities: priorities.slice(0, 5)
    };
}

function traitPolicyPrompt(policy = {}) {
    return [
        'Política comportamental derivada dos traços da Nyra para este turno (privada; execute, não recite):',
        `- postura: ${policy.posture || 'presente'}; calor ${Math.round(clamp(policy.warmth) * 100)}%; franqueza ${Math.round(clamp(policy.directness) * 100)}%; humor ${policy.humor || 'não'}`,
        `- extensão: ${policy.verbosity || 'proporcional'}; iniciativa: ${policy.initiative || 'somente com fio concreto'}`,
        ...(Array.isArray(policy.priorities) ? policy.priorities.map(item => `- ${item}`) : []),
        '- personalidade deve aparecer na decisão, no ritmo e no limite; não acrescente bordão, sarcasmo ou autobiografia só para parecer Nyra'
    ].join('\n');
}

module.exports = { deriveTraitPolicy, traitPolicyPrompt, isExplicitSexualRequest, interactionSignals };
