'use strict';

const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[‐‑–—]/g, '-').toLowerCase();
const DAY = '(?:segunda|terca|quarta|quinta|sexta)(?:-feira)?|sabado|domingo|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?';
// Intentionally exclude past-tense reports ("não enviei", "não saiu").
// A record of what did not happen is not a prohibition for future behavior.
const ACTION = 'enviar|envie|enviem|envia|envio|enviad[oa]s?|entregar|entregue|entreguem|entrega|publicar|publique|publiquem|publica|publicad[oa]s?|postar|poste|postem|posta|postad[oa]s?|postagem|sair|saia|saiam|sai|saida';
const dispatch = new RegExp(`\\b(?:${ACTION})\\b`);
const clauses = value => norm(value).split(/[.!?;\n]+/).map(s => s.trim()).filter(Boolean);
const unquote = value => String(value || '').replace(/"[^"\n]*"|“[^”\n]*”|'[^'\n]*'/g, ' ');
const actionName = verb => /^envi/.test(verb) ? 'envio' : /^entreg/.test(verb) ? 'entrega' : /^(?:publi|post)/.test(verb) ? 'publicacao' : 'saida';
// A second verb/conjunction ends the operation's scope. In particular, a
// preparation date must not become another dispatch restriction.
const GAP = '(?:(?!(?:e|mas|porem|antes|depois|prepar\\w*|rascunh\\w*|revis\\w*|finaliz\\w*|termin\\w*|conclu\\w*)\\b)\\w+\\s+){0,8}';
const AUXILIARY = 'me|nos|lhe|lhes|o|a|os|as|se|pode|podem|posso|podemos|deve|devem|devo|devemos|devera|deverao|podera|poderao|vai|vao|vou|vamos|ser|estar|e|para|tem|como|quero|que';
const negativeAction = `(?:nao|nunca|nada)\\s+(?:(?:${AUXILIARY})\\s+){0,3}?(?<verb>${ACTION})`;
const beforePattern = () => new RegExp(`\\b${negativeAction}\\b\\s+${GAP}antes de (?<date>${DAY})\\b`, 'g');
const afterPattern = () => new RegExp(`\\bantes de (?<date>${DAY})\\b\\s*,?\\s*${negativeAction}\\b`, 'g');
const passivePattern = () => new RegExp(`\\b(?<verb>${ACTION})\\s+(?:(?:esta|e|fica)\\s+)?proibid[ao]\\s+antes de (?<date>${DAY})\\b`, 'g');

// Deliberately narrow: literal, same-turn dispatch restrictions with a named
// weekday or numeric date. This is not a general semantic verifier or calendar.
function temporalConstraints(userText) {
    const result = [];
    for (const clause of clauses(unquote(userText))) {
        // These are explicit literal constraints, not an interpretation of
        // hypothetical/conditional/quoted instructions or lack of obligation.
        if (!dispatch.test(clause) || /\b(?:se|caso|talvez|suponha|hipotese|exemplo|disse)\b|\bnao (?:precisa|e necessario|e preciso)\b/.test(clause)) continue;
        for (const pattern of [beforePattern(), afterPattern(), passivePattern()]) {
            for (const match of clause.matchAll(pattern)) {
                const date = match.groups.date.replace(/-feira$/, ''), operation = actionName(match.groups.verb);
                if (!result.some(item => item.date === date && item.operation === operation && item.evidence === match[0])) {
                    result.push({ date, operation, relation: 'not_before', evidence: match[0] });
                }
            }
        }
    }
    return result;
}

function temporalConstraintFindings(userText, reply) {
    const findings = [];
    const reflected = temporalConstraints(reply);
    for (const constraint of temporalConstraints(userText)) {
        const sameDate = reflected.filter(c => c.date === constraint.date);
        if (sameDate.length && !sameDate.some(c => c.operation === constraint.operation)) {
            findings.push({ code: 'temporal_operation_conflict', constraint: { date: constraint.date, operation: constraint.operation }, detail: 'A resposta manteve o dia, mas substituiu a ação restringida por outra. Enviar, entregar e publicar não são intercambiáveis; uma saída genérica não deve ser estreitada para entrega. Preserve literalmente a ação original, sem inventar uma operação mais específica.' });
        }
        const escaped = constraint.date.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        for (const clause of clauses(reply)) {
            const deadline = new RegExp(`\\b(?:ate|antes de) ${escaped}(?:-feira)?\\b`).test(clause);
            // Negated deadlines and preparation explicitly separated from
            // sending are legitimate; do not flag them as promised delivery.
            if (deadline && !/\b(?:nao|nunca|nada|sem|proibid\w*)\b/.test(clause) &&
                !/\b(?:rascunho|prepar\w*|revis\w*)\b/.test(clause) &&
                /\b(?:prazo|envi\w*|entreg\w*|publi[qc]\w*|saida)\b/.test(clause)) {
                findings.push({ code: 'temporal_direction_conflict', constraint: { date: constraint.date, operation: constraint.operation }, detail: `A fala atual impede envio/saída antes de ${constraint.date}; não a transforme em prazo máximo até essa data. Preserve a negação, o dia e a ação. Consulte o texto original na mensagem do usuário.` });
            }
            if (deadline && /\b(?:nao|nunca|nada) (?:\w+ ){0,3}(?:finaliz\w*|termin\w*|conclu\w*)\b/.test(clause) && !dispatch.test(clause) &&
                !/\b(?:finaliz\w*|termin\w*|conclu\w*)\b/.test(constraint.evidence)) {
                findings.push({ code: 'temporal_operation_conflict', constraint: { date: constraint.date, operation: constraint.operation }, detail: `A fala atual restringe a saída/envio antes de ${constraint.date}, não a preparação ou finalização. Preserve a ação que a pessoa nomeou; consulte o texto original na mensagem do usuário.` });
            }
        }
    }
    return findings;
}

function temporalConstraintClarification(userText, selected) {
    const all = temporalConstraints(userText);
    const first = selected ? all.find(c=>c.date===selected.date && c.operation===selected.operation) : all[0];
    if (!first) return null;
    // Recover the original spelling through normalization offsets. Never ask
    // the failing model for another paraphrase of the condition it just inverted.
    const original = String(userText || ''), starts = [], ends = [];
    let normalized = '', offset = 0;
    for (const point of original) {
        const part = norm(point);
        normalized += part;
        for (let i = 0; i < part.length; i++) { starts.push(offset); ends.push(offset + point.length); }
        offset += point.length;
    }
    const at = normalized.indexOf(first.evidence);
    if (at < 0) return null;
    const extra = normalized.slice(at + first.evidence.length).match(/^\s+nada\b/)?.[0].length || 0;
    const quote = original.slice(starts[at], ends[at + first.evidence.length + extra - 1]);
    if (!quote || quote.length > 300 || /[\u0000-\u001f]/.test(quote)) return null;
    return `Pra confirmar: essa parte é “${quote}”, certo?`;
}

module.exports = { temporalConstraints, temporalConstraintFindings, temporalConstraintClarification };
