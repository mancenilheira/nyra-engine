'use strict';

const { createTaskEngine } = require('./task-engine');
const { createMemoryLedger } = require('./memory-ledger');
const { createTools, renderToolResult, renderToolError } = require('./safe-tools');
const { createPublicTools } = require('./public-tools');
const { digest } = require('./runtime-store');
const { modePrompt } = require('./cognitive-policy');
const { AsyncLocalStorage } = require('node:async_hooks');
const { createNaturalAssistant } = require('./natural-assistant');
const { createCausalState } = require('./causal-state');
const COMMANDS = new Set(['tarefa', 'replanejar', 'calcular', 'pesquisar', 'rascunho', 'executar', 'continuar', 'cancelar', 'estado', 'tarefas', 'nota', 'corrigir-nota', 'notas', 'esquecer-nota', 'propostas', 'aprovar-nota', 'descartar-proposta', 'projeto', 'projetos', 'pausar-projeto', 'retomar-projeto', 'concluir-projeto', 'cancelar-projeto']);
function parseCommand(text) {
    const match = String(text).trim().match(/^\/([a-z-]+)(?:\s+([\s\S]*))?$/i);
    return match && COMMANDS.has(match[1].toLowerCase()) ? { name: match[1].toLowerCase(), body: (match[2] || '').trim() } : null;
}
function renderTask(task) {
    const label = { ready: 'pronta', executing: 'em execução', completed: 'etapas concluídas', failed: 'falhou', uncertain: 'resultado incerto', cancelled: 'cancelada' }[task.status] || task.status;
    const lines = [`Tarefa ${task.id}: ${label}.`, task.goal];
    for (const step of task.steps) lines.push(`${step.id}: ${step.tool} — ${step.status}`);
    for (const receipt of task.receipts.slice(-4)) {
        if (receipt.status !== 'completed') { lines.push(renderToolError(receipt.tool, receipt.error) || `${receipt.stepId}: não tenho confirmação de sucesso (${receipt.status}).`); continue; }
        const result = receipt.result;
        const rendered = renderToolResult(receipt.tool, result);
        if (rendered) lines.push(rendered);
    }
    if (task.status === 'ready') lines.push(`Para executar: /executar ${task.id}`);
    if (task.status === 'completed') lines.push('O status confirma as etapas registradas acima, não uma ação externa nem a verificação factual de um rascunho.');
    return lines.join('\n').slice(0, 18000);
}
function createAssistantRuntime({ repository, search, draft, planner, interpret, assimilate, archiveRecall, publicApis, causalStateEnabled = true, now = Date.now, timeZone = 'America/Sao_Paulo', timeoutMs, dailyLimit }) {
    const sourceContext = new AsyncLocalStorage();
    const ledger = createMemoryLedger({ repository, now, verifyEvidence: async (scope, evidence) => {
        const source = sourceContext.getStore();
        return Boolean(source && source.scope === scope && evidence.every(e => e.type === 'user_message' && e.id === source.id && source.text.includes(e.quote)));
    } });
    const publicTools = createPublicTools({ ...(publicApis || {}), now });
    const tools = createTools({ search, draft, publicTools, timeZone, recall: async (scope, query) => ({ notes: await ledger.recall(scope, query), archive: archiveRecall ? await archiveRecall(scope, query) : [] }) });
    const engine = createTaskEngine({ repository, tools, now, timeoutMs, dailyLimit });
    const innerState = createCausalState({ repository, now, enabled: causalStateEnabled });
    async function execute(scope, id) {
        let task = await engine.recover(scope, id);
        for (let i = 0; i < 8 && ['ready', 'failed'].includes(task.status); i++) {
            task = await engine.runNext(scope, id);
            if (task.status !== 'ready') break;
        }
        return task;
    }
    async function handleInner(scope, text, { mode = 'off', messageId = '' } = {}) {
        const command = parseCommand(text);
        if (!command) return null;
        if (mode === 'off') return { text: 'O modo de assistente ainda não está ativado. Nenhuma tarefa foi criada ou executada.', source: 'assistant_off' };
        if (mode !== 'enabled') return { text: 'O modo de assistente está em observação. Nenhuma tarefa foi criada ou executada.', source: 'assistant_observe' };
        try {
            const { name, body } = command;
            if (name === 'propostas') {
                const proposed = (await repository.list(scope, 'memory_proposal')).map(r => r.payload).filter(p => p.status === 'candidate');
                return { text: proposed.map(p => `${p.id}: ${p.text}\nOrigem: ${p.evidence.quote}`).join('\n\n').slice(0, 14000) || 'Nenhuma proposta pendente de memória.', source: 'memory_candidates' };
            }
            if (name === 'aprovar-nota' || name === 'descartar-proposta') {
                const prior = await repository.read(scope, 'memory_proposal', body);
                const candidate = prior.payload;
                if (!candidate || candidate.scope !== scope || candidate.status !== 'candidate') throw new Error('proposal_not_pending');
                if (name === 'descartar-proposta') {
                    if (!await repository.cas(scope, 'memory_proposal', body, prior.revision, { ...candidate, status: 'rejected' })) throw new Error('proposal_revision_conflict');
                    return { text: 'Proposta descartada; não virou uma memória ativa.', source: 'memory_commit' };
                }
                // Claim before recording; an interrupted approval is not automatically repeated.
                if (!await repository.cas(scope, 'memory_proposal', body, prior.revision, { ...candidate, status: 'approving' })) throw new Error('proposal_revision_conflict');
                const note = await sourceContext.run({ scope, id: candidate.evidence.id, text: candidate.evidence.quote }, () => ledger.record(scope, {
                    kind: candidate.kind, text: candidate.text, evidence: [candidate.evidence]
                }));
                if (!await repository.cas(scope, 'memory_proposal', body, prior.revision + 1, { ...candidate, status: 'approved', noteId: note.id })) throw new Error('proposal_confirmation_uncertain');
                return { text: `Nota aprovada e registrada (${note.id}).`, source: 'memory_commit' };
            }
            if (name === 'tarefas') {
                const tasks = await engine.list(scope);
                return { text: tasks.map(t => `${t.id}: ${t.status} — ${t.goal.slice(0, 100)}`).join('\n') || 'Nenhuma tarefa registrada.', source: 'task_state' };
            }
            if (name === 'notas') {
                const memories = await ledger.recall(scope, body);
                return { text: memories.map(m => `${m.id}: ${m.text}`).join('\n') || 'Não encontrei uma nota registrada sobre isso.', source: 'memory_evidence' };
            }
            if (name === 'projetos') {
                const state = await innerState.read(scope);
                const projects = state.projects.filter(project => project.status !== 'cancelled');
                return { text: projects.map(project => `${project.id}: ${project.status} — ${project.title}${project.nextStep ? `\npróximo passo: ${project.nextStep}` : ''}`).join('\n\n') || 'Ainda não tenho projeto próprio registrado.', source: 'project_state' };
            }
            if (name === 'projeto') {
                const project = await innerState.createProject(scope, { goal: body, title: body, evidence: text, origin: 'explicit_user', nextStep: 'definir a primeira leitura ou ação concreta' });
                return { text: `Abri o projeto ${project.id}: ${project.title}. Isso registra um fio meu; não significa que já trabalhei nele em segundo plano.`, source: 'project_state', projectId: project.id };
            }
            if (['pausar-projeto', 'retomar-projeto', 'concluir-projeto', 'cancelar-projeto'].includes(name)) {
                const [projectId, ...next] = body.split(/\s+/);
                const status = { 'pausar-projeto': 'paused', 'retomar-projeto': 'open', 'concluir-projeto': 'completed', 'cancelar-projeto': 'cancelled' }[name];
                const project = await innerState.updateProject(scope, projectId, status, next.join(' '));
                return { text: `${project.title}: ${status === 'open' ? 'retomado' : status === 'paused' ? 'pausado' : status === 'completed' ? 'concluído' : 'cancelado'}.`, source: 'project_state', projectId: project.id };
            }
            if (name === 'nota' || name === 'corrigir-nota') {
                const [supersedesId, ...parts] = name === 'corrigir-nota' ? body.split(/\s+/) : [];
                const content = name === 'corrigir-nota' ? parts.join(' ') : body;
                const id = messageId || digest({ scope, text });
                const note = await sourceContext.run({ scope, id, text }, () => ledger.record(scope, { kind: 'fact', text: content, supersedesId,
                    evidence: [{ type: 'user_message', id, quote: content.slice(0, 1200) }] }));
                return { text: `Nota registrada como informação que você forneceu (${note.id}).`, source: 'memory_commit' };
            }
            if (name === 'esquecer-nota') {
                await ledger.forget(scope, [body]);
                return { text: 'Removi essa nota e seus derivados do registro de notas. Conversas, propostas, resultados de tarefas e backups não são apagados por esse comando.', source: 'memory_commit' };
            }
            let task;
            if (name === 'estado') task = (await engine.get(scope, body)).payload;
            else if (name === 'cancelar') task = await engine.cancel(scope, body);
            else if (name === 'executar' || name === 'continuar') task = await execute(scope, body);
            else {
                let plan;
                const [revisionId, ...goalParts] = name === 'replanejar' ? body.split(/\s+/) : [];
                const goal = name === 'replanejar' ? goalParts.join(' ') : body;
                if (name === 'calcular') plan = [{ tool: 'calculate', args: { expression: body } }];
                else if (name === 'pesquisar') plan = [{ tool: 'search', args: { query: body } }];
                else if (name === 'rascunho') plan = [{ tool: 'draft', args: { instruction: body } }];
                else {
                    if (!planner || !goal || goal.length > 3000) throw new Error('planner_unavailable_or_invalid_goal');
                    const day = new Date(now()).toISOString().slice(0, 10);
                    await repository.update('__runtime_budget__', 'budget', 'planning', old => {
                        const used = old?.day === day ? old.used : 0;
                        if (used >= 20) throw new Error('planner_daily_budget');
                        return { day, used: used + 1 };
                    });
                    // The planner has no power to grant permissions or choose arbitrary tools.
                    const proposed = await planner(goal, Object.keys(tools));
                    if (!proposed || Object.keys(proposed).some(k => k !== 'steps')) throw new Error('planner_invalid_contract');
                    plan = proposed.steps;
                }
                if (name === 'replanejar') {
                    const before = (await engine.get(scope, revisionId)).payload;
                    task = await engine.revise(scope, revisionId, engine.hash(before), goal, plan);
                } else task = await engine.create(scope, goal, plan, { forbidWrites: true, maxCalls: 8 });
                if (!['tarefa', 'replanejar'].includes(name)) task = await execute(scope, task.id);
            }
            return { text: renderTask(task), source: 'task_receipt', taskId: task.id, status: task.status };
        } catch (err) {
            const code = /^[a-z_]+(?::[a-z0-9_]+)?$/i.test(err.message || '') ? err.message : 'operation_failed';
            return { text: `Não confirmei a operação (${code}). Consulte /tarefas antes de repetir.`, source: 'task_error', error: code };
        }
    }
    async function handle(scope, text, options = {}) {
        if (!options.messageId || options.mode !== 'enabled' || !parseCommand(text)) return handleInner(scope, text, options);
        const id = digest({ messageId: options.messageId }), requestHash = digest(text);
        try {
            const prior = await repository.read(scope, 'command', id);
            if (prior.payload) {
                if (prior.payload.requestHash !== requestHash) throw new Error('command_identity_conflict');
                return prior.payload.result || { text: 'Esse pedido já foi recebido, mas ainda não tenho confirmação durável do resultado. Consulte /tarefas; não vou executá-lo de novo automaticamente.', source: 'command_pending' };
            }
            if (!await repository.cas(scope, 'command', id, 0, { requestHash, status: 'processing', at: now() })) throw new Error('command_already_claimed');
            const result = await handleInner(scope, text, options);
            if (!await repository.cas(scope, 'command', id, 1, { requestHash, status: 'completed', at: now(), result })) throw new Error('command_receipt_conflict');
            return result;
        } catch {
            return { text: 'Não consegui confirmar o registro deste pedido. Consulte /tarefas antes de repetir; não presumi sucesso nem repeti a execução.', source: 'command_uncertain' };
        }
    }
    const natural = createNaturalAssistant({ repository, engine, tools, execute, command: handle, interpret, assimilate, innerState, now, timeZone });
    return { handle, handleNatural: natural.handle, capabilities: natural.capabilities, engine, ledger, tools, innerState, taskPrompt: modePrompt('task') };
}
module.exports = { createAssistantRuntime, parseCommand, renderTask };
