'use strict';

const { renderToolResult, renderToolError } = require('./safe-tools');

const clean = (value, max = 18000) => String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const norm = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fmt = value => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(Number(value));

function naturalReceipt(tool, result) {
    if (tool === 'calculate') return `Dá ${fmt(result.value)}. A conta ficou ${result.expression} = ${fmt(result.value)}.`;
    if (tool === 'calendar') return result.offsetDays
        ? `${result.label}. A data exata é ${result.date}.`
        : `Hoje é ${result.label} — ${result.date}.`;
    if (tool === 'weather') {
        if (result.needsClarification) return result.choices?.length ? `Tem mais de um lugar com esse nome: ${result.choices.join('; ')}. Qual deles?` : 'Não achei esse lugar. Me diz cidade, estado e país.';
        return `Em ${result.place}, no dia ${result.date}, a previsão é ${result.condition}: mínima de ${fmt(result.minC)} °C, máxima de ${fmt(result.maxC)} °C, até ${fmt(result.precipitationProbability)}% de chance de chuva e vento de até ${fmt(result.maxWindKmh)} km/h. É uma previsão, não uma certeza. Fonte: Open-Meteo.`;
    }
    if (tool === 'holidays') {
        const list = (result.holidays || []).map(item => `${item.date}: ${item.name}`).join('; ');
        if (result.date) return list
            ? `Sim: o calendário nacional consultado lista ${list}. Isso não confirma regras locais; feriado estadual ou municipal ainda depende da fonte oficial local.`
            : `Não apareceu feriado nacional em ${result.date}. Isso não descarta feriado estadual ou municipal; aí precisa conferir a fonte oficial local.`;
        return list ? `O calendário nacional de ${result.year} trouxe: ${list}.` : `Não vieram datas nacionais para ${result.year}.`;
    }
    if (tool === 'encyclopedia') {
        const items = (result.results || []).slice(0, 3).map(item => `${item.title}: ${item.excerpt}\n${item.url}`).join('\n\n');
        return items ? `Achei estes pontos de partida na Wikipédia:\n\n${items}` : 'Não achei um verbete suficientemente próximo.';
    }
    if (tool === 'books') {
        const items = (result.results || []).slice(0, 5).map(item => `${item.title}${item.authors?.length ? ` — ${item.authors.join(', ')}` : ''}${item.year ? ` (${item.year})` : ''}\n${item.url}`).join('\n\n');
        return items ? `Achei no Internet Archive:\n\n${items}\n\nÉ busca de catálogo; edição, disponibilidade e direitos ainda precisam ser conferidos na página.` : 'Não achei resultado no catálogo do Internet Archive.';
    }
    if (tool === 'draft') return `Ficou assim:\n\n${result.text}\n\nNão enviei isso pra ninguém.`;
    if (tool === 'search') return `Achei estas fontes, mas elas ainda precisam ser lidas como evidência — não como confirmação automática de cada detalhe:\n\n${result.evidence}`;
    if (tool === 'recall') return `No que está registrado, encontrei:\n${JSON.stringify(result.memories)}`;
    return renderToolResult(tool, result);
}

function anchorsFor(tool, result) {
    if (tool === 'calculate') return [fmt(result.value)];
    if (tool === 'calendar') return [result.date];
    if (tool === 'weather' && !result.needsClarification) return [result.place, result.date, fmt(result.minC), fmt(result.maxC), fmt(result.precipitationProbability)];
    if (tool === 'holidays') return result.date ? [result.date, ...(result.holidays || []).map(item => item.name)] : (result.holidays || []).slice(0, 3).flatMap(item => [item.date, item.name]);
    if (tool === 'encyclopedia' || tool === 'books') return (result.results || []).slice(0, 3).flatMap(item => [item.title, item.url]);
    if (tool === 'draft') return [clean(result.text, 400)];
    if (tool === 'search') return [...clean(result.evidence).matchAll(/https?:\/\/[^\s)\]]+/g)].slice(0, 4).map(match => match[0]);
    return [];
}

function validateAssimilated(candidate, receipts) {
    const text = clean(candidate);
    if (!text || text.length > 18000) return false;
    if (/\b(?:como (?:uma )?ia|estou aqui para ajudar|como posso ajudar|desculpe,? nao posso ajudar|sou um modelo de linguagem)\b/.test(norm(text))) return false;
    const authoritative = receipts.map(receipt => naturalReceipt(receipt.tool, receipt.result)).join('\n\n');
    for (const receipt of receipts) {
        for (const anchor of anchorsFor(receipt.tool, receipt.result)) {
            if (anchor && !norm(text).includes(norm(anchor))) return false;
        }
    }
    const allowedUrls = new Set([...authoritative.matchAll(/https?:\/\/[^\s)\]]+/g)].map(match => match[0].replace(/[.,;]+$/, '')));
    const candidateUrls = [...text.matchAll(/https?:\/\/[^\s)\]]+/g)].map(match => match[0].replace(/[.,;]+$/, ''));
    if (candidateUrls.some(url => !allowedUrls.has(url))) return false;
    return true;
}

async function assimilateToolResults({ request = '', receipts = [], policy = {}, state = {}, compose } = {}) {
    const successful = receipts.filter(item => item?.status === 'completed' && item.result);
    if (!successful.length) {
        const failed = receipts.at(-1);
        return failed ? (renderToolError(failed.tool, failed.error) || 'A ferramenta falhou e eu não tenho um resultado confirmado.') : 'Não recebi um resultado confirmado.';
    }
    const deterministic = successful.map(item => naturalReceipt(item.tool, item.result)).filter(Boolean).join('\n\n');
    const complex = successful.length > 1 || successful.some(item => ['search', 'encyclopedia', 'books'].includes(item.tool));
    if (!complex || typeof compose !== 'function') return deterministic;
    try {
        const candidate = clean(await compose({
            request: clean(request, 4000), observations: successful.map(item => ({ tool: item.tool, result: item.result })),
            authoritativeText: deterministic, policy, state
        }));
        return validateAssimilated(candidate, successful) ? candidate : deterministic;
    } catch {
        return deterministic;
    }
}

module.exports = { naturalReceipt, anchorsFor, validateAssimilated, assimilateToolResults };
