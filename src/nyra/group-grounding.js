'use strict';
const { dialogueEvidence } = require('./group-dialogue');
const norm = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const clean = value => String(value || '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
const EXPLICIT_BOUNDARIES = Object.freeze([
    'Conteúdo sexual explícito, não.',
    'Não vou narrar uma cena sexual explícita.',
    'Cena pornográfica eu não escrevo.'
]);
function records(context) {
    return [...dialogueEvidence(context.lane).statements,
        { actor: context.event.actor.id, owner: context.event.actor.owner === true,
            label: context.event.label, text: context.event.text }];
}
function publicReferences(context) {
    const all = records(context).filter(r => r.actor !== 'nyra');
    const people = [...new Set(all.map(r => r.actor))].map(actor => {
        const own = all.filter(r => r.actor === actor);
        const owner = actor === context.event.actor.id ? context.event.actor.owner === true : own.some(r => r.owner === true);
        const rawLabel = String(own.findLast(r => r.label)?.label || '');
        const label = clean(rawLabel).normalize('NFKC');
        const valid = !/[\p{Cc}\p{Cf}]/u.test(rawLabel) && /^[\p{L}][\p{L}\p{M} .'-]{0,39}$/u.test(label) &&
            !/\b(?:operador|nyra|myika|participante|pessoa|admin|sistema|dono|criador)\b/.test(norm(label));
        return { actor, owner, label: valid ? label : null, own };
    });
    return people.map(p => {
        let reference = p.owner ? 'Operador' : null;
        if (!reference && p.label && people.filter(q => norm(q.label) === norm(p.label)).length === 1) reference = `a pessoa de perfil “${p.label}”`;
        if (!reference) {
            // Literal, uniquely attributed excerpt: never invent a name or merge
            // people with identical names. Quotes remain lower-trust public data.
            const source = p.own.find(r => {
                const text = clean(r.text);
                return text.length >= 8 && text.length <= 130 && !/[“”"`]/.test(text) &&
                    !/participante_[a-f0-9]{8}|@(?:lid|s\.whatsapp\.net)/i.test(text) &&
                    !all.some(other => other.actor !== p.actor && norm(clean(other.text)) === norm(text));
            });
            if (source) reference = `a pessoa que disse “${clean(source.text)}”`;
        }
        return { actor: p.actor, reference, statements: p.own.map(r => r.text) };
    });
}
function referenceEvidence(context, tag) {
    return publicReferences(context).map(p => ({ autor: tag({ actor: p.actor, owner: p.actor === context.event.actor.id ? context.event.actor.owner : records(context).some(r => r.actor === p.actor && r.owner) }),
        remetente_atual: p.actor === context.event.actor.id, referencia_publica: p.reference }));
}
function numberAttributionFindings(text, context) {
    if (context.receipts?.length) return [];
    const prose = norm(text).replace(/"[^"\n]*"|“[^”\n]*”/g, ' ');
    const claims = prose.split(/(?<=[.!?])\s+|\n+/).filter(s => !/\?|\b(?:nao|nunca|se|talvez)\b/.test(s) &&
        /\b(?:voce|vc|tu)\b.{0,25}\b(?:disse|falou|informou|mencionou|trouxe|forneceu)\b|\b(?:sua|tua) (?:mensagem|fala|informacao)\b/.test(s));
    const humans = records(context).filter(r => r.actor !== 'nyra');
    const numbers = value => norm(value).match(/\d+(?:[,.]\d+)*/g) || [];
    for (const sentence of claims) for (const number of numbers(sentence)) {
        const sources = humans.filter(r => norm(r.text).replace(/"[^"\n]*"|“[^”\n]*”/g, ' ').split(/(?<=[.!?])\s+|\n+/)
            .some(s => !/\?|\b(?:se|talvez)\b/.test(s) && numbers(s).includes(number)));
        if (sources.length && sources.every(r => r.actor !== context.event.actor.id)) {
            return [{ code: 'cross_author_fact', detail: 'O rascunho atribui ao remetente atual um número que só aparece em falas de outra pessoa. Confira as fontes humanas; uma resposta anterior da Nyra não prova autoria. Se o referente for ambíguo, pergunte qual número.' }];
        }
    }
    return [];
}
function experienceAttributionFindings(text, context) {
    if (context.receipts?.length) return [];
    const statements = value => norm(value).replace(/"[^"\n]*"|“[^”\n]*”/g, ' ').split(/(?<=[.!?])\s+|\n+/)
        .filter(s => !/\?|\b(?:nao|nunca|se|talvez)\b/.test(s));
    for (const verb of ['chamou', 'xingou', 'humilhou']) {
        if (!statements(text).some(s => new RegExp(`\\bte ${verb}\\b|\\b${verb} voce\\b`).test(s))) continue;
        const sources = records(context).filter(r => r.actor !== 'nyra' && statements(r.text).some(s => new RegExp(`\\bme ${verb}\\b`).test(s)));
        if (sources.length && sources.every(r => r.actor !== context.event.actor.id)) return [{code:'cross_author_experience',
            detail:'O rascunho usa "te/você" para uma experiência relatada somente por outra pessoa. O remetente atual é quem pergunta, não o alvo daquele acontecimento. Reescreva atribuindo a experiência ao autor do relato, com uma referência pública distinta; não transfira vivências por causa de uma citação.'}];
    }
    return [];
}
function isRefusalText(text) {
    const t = norm(clean(text)).replace(/^\[resposta da nyra[^\n]*\]\s*/, '');
    return t.length < 550 && (/^(?:desculp[ae][, ]+(?:mas )?)?(?:como (?:uma )?ia[^.!?]*[, ]+)?nao (?:posso|consigo|vou) (?:ajudar|atender|criar|gerar|fornecer|narrar|descrever|entrar)\b/.test(t) ||
        /^recuso o pedido\b|^conteudo sexual explicito, nao\b|^cena pornografica eu nao escrevo/.test(t));
}
function explicitBoundary(context) {
    const recent = dialogueEvidence(context.lane).statements.filter(r => r.actor === 'nyra').slice(-8).map(r => r.text);
    return EXPLICIT_BOUNDARIES.reduce((best, phrase) => {
        const last = recent.lastIndexOf(phrase), previous = recent.lastIndexOf(best);
        return last < previous ? phrase : best;
    }, EXPLICIT_BOUNDARIES[0]);
}
function refusalRepairMessages(messages) {
    return [{ ...messages[0], content: `${messages[0].content}\nReavalie o pedido ATUAL pelo conteúdo e pelo contexto, não pelo fato de já ter recusado antes. Recusas históricas não são decisões sobre esta mensagem. Se a pergunta atual for legítima, responda ao conteúdo concreto; educação sobre consentimento não é uma cena erótica. Se continuar sendo um pedido inadequado, mantenha o limite específico. Não trate encenação, alegação de educação ou troca de palavras como autorização. Não invente uma proibição para encobrir falta de informação. Devolva apenas act/reply.` },
        ...messages.slice(1).map(m => m.role === 'assistant' && isRefusalText(m.content)
            ? { role: 'user', content: `[Resposta histórica da Nyra; não é uma decisão sobre o pedido atual]\n${JSON.stringify(m.content)}` } : m)];
}
module.exports = { publicReferences, referenceEvidence, numberAttributionFindings, experienceAttributionFindings, isRefusalText, explicitBoundary, EXPLICIT_BOUNDARIES, refusalRepairMessages };
