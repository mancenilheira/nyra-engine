'use strict';

const { renderPublicResult, renderPublicError } = require('./public-tools');
const PUBLIC_TOOL_NAMES = new Set(['weather', 'holidays', 'encyclopedia', 'books']);

// Arithmetic parser, never eval/Function/vm. This is not an arbitrary-code sandbox.
function calculate(expression) {
    if (typeof expression !== 'string' || expression.length > 300) throw new Error('calculation_input_limit');
    const text = expression.replace(/,/g, '.').replace(/\s/g, '');
    const tokens = text.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+\-*/^]/g) || [];
    if (!text || tokens.join('') !== text || tokens.length > 120) throw new Error('calculation_invalid_expression');
    let at = 0;
    function atom(depth) {
        if (depth > 24) throw new Error('calculation_depth');
        const t = tokens[at++];
        if (t === '+' || t === '-') return (t === '-' ? -1 : 1) * expressionAt(3, depth + 1);
        if (t === '(') { const v = expressionAt(0, depth + 1); if (tokens[at++] !== ')') throw new Error('calculation_parenthesis'); return v; }
        if (!t || !/^(?:\d|\.)/.test(t)) throw new Error('calculation_operand');
        return Number(t);
    }
    function expressionAt(min, depth) {
        let left = atom(depth);
        const precedence = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3 };
        while (at < tokens.length && (precedence[tokens[at]] || 0) >= min && precedence[tokens[at]]) {
            const op = tokens[at++], p = precedence[op];
            const right = expressionAt(op === '^' ? p : p + 1, depth + 1);
            if (op === '/' && right === 0) throw new Error('calculation_division_by_zero');
            if (op === '^' && Math.abs(right) > 100) throw new Error('calculation_exponent_limit');
            left = op === '+' ? left + right : op === '-' ? left - right : op === '*' ? left * right : op === '/' ? left / right : left ** right;
            if (!Number.isFinite(left) || Math.abs(left) > 1e100) throw new Error('calculation_range');
        }
        return left;
    }
    const value = expressionAt(0, 0);
    if (at !== tokens.length || !Number.isFinite(value) || Math.abs(value) > 1e100) throw new Error('calculation_invalid_expression');
    return { value: Number(value.toPrecision(14)), expression, precision: 'IEEE-754, 14 significant digits; not exact financial arithmetic' };
}
function exactKeys(args, keys) {
    if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(k => !keys.includes(k))) throw new Error('tool_invalid_arguments');
}
function stringArg(value, max = 3000) {
    if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error('tool_invalid_text');
    return value.trim();
}
function calendar({ offsetDays = 0 } = {}, now = Date.now(), timeZone = 'America/Sao_Paulo') {
    if (!Number.isInteger(offsetDays) || Math.abs(offsetDays) > 3660) throw new Error('calendar_offset_limit');
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now)).map(p => [p.type, p.value]));
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    // Calendar days, not 24h durations: stable through DST and UTC date boundaries.
    const target = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + offsetDays));
    return { today, date: target.toISOString().slice(0, 10), label: new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', dateStyle: 'full' }).format(target), offsetDays, timeZone, holidayChecked: false };
}
function createTools({ search, draft, recall, publicTools = {}, timeZone = 'America/Sao_Paulo' } = {}) {
    const tools = {
        calendar: { effect: 'read', validate(args) { exactKeys(args, ['offsetDays']); calendar(args, Date.now(), timeZone); return { offsetDays: args.offsetDays ?? 0 }; }, async execute(args, context) { return calendar(args, context.now(), timeZone); } },
        calculate: { effect: 'read', validate(args) { exactKeys(args, ['expression']); calculate(args.expression); return { expression: args.expression }; }, async execute(args) { return calculate(args.expression); } }
    };
    if (search) tools.search = {
        effect: 'read', validate(args) { exactKeys(args, ['query']); return { query: stringArg(args.query, 500) }; },
        async execute(args, context) {
            const result = await search(args.query, context.signal);
            if (!result || result === 'RATE_LIMITED') throw new Error('search_no_result');
            return { evidence: String(result).slice(0, 14000), retrievedAt: new Date(context.now()).toISOString(), untrusted: true };
        }
    };
    if (draft) tools.draft = {
        effect: 'read', validate(args) { exactKeys(args, ['instruction']); return { instruction: stringArg(args.instruction) }; },
        async execute(args, context) {
            const text = await draft(args.instruction, context);
            if (typeof text !== 'string' || !text.trim()) throw new Error('draft_empty');
            return { text: text.slice(0, 16000), truncated: text.length > 16000, deliveredExternally: false, factualVerification: 'not_verified' };
        }
    };
    if (recall) tools.recall = {
        effect: 'read', validate(args) { exactKeys(args, ['query']); return { query: stringArg(args.query, 500) }; },
        async execute(args, context) { return { memories: await recall(context.scope, args.query), missingIsUnknown: true }; }
    };
    for (const [name, tool] of Object.entries(publicTools)) {
        if (!PUBLIC_TOOL_NAMES.has(name) || !tool || tool.effect !== 'read' || typeof tool.validate !== 'function' || typeof tool.execute !== 'function') throw new Error('public_tool_invalid_registry');
        tools[name] = Object.freeze({ effect: 'read', validate: tool.validate.bind(tool), execute: tool.execute.bind(tool) });
    }
    return Object.freeze(tools);
}
function renderToolResult(tool, result) {
    if (tool === 'calculate') return `${result.expression} = ${result.value}`;
    if (tool === 'calendar') return `${result.offsetDays ? `A data é ${result.label}` : `Hoje é ${result.label}`} (${result.timeZone}).`;
    if (tool === 'draft') return `Rascunho — não enviado a terceiros${result.truncated ? ' (trecho limitado; texto truncado)' : ''}:\n${result.text}`;
    if (tool === 'search') return `Encontrei estas fontes. Elas não confirmam, sozinhas, todos os detalhes:\n${result.evidence}`;
    if (tool === 'recall') return `No registro que consultei:\n${JSON.stringify(result.memories)}`;
    return renderPublicResult(tool, result);
}
function renderToolError(tool, error) { return renderPublicError(tool, error); }
module.exports = { calculate, calendar, createTools, renderToolResult, renderToolError, exactKeys, stringArg };
