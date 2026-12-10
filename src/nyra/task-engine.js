'use strict';

const { randomUUID } = require('node:crypto');
const { clone, digest, validatePayload } = require('./runtime-store');
const TERMINAL = new Set(['completed', 'cancelled']);
function taskHash(task) { return digest({ scope: task.scope, goal: task.goal, steps: task.steps.map(s => ({ id: s.id, tool: s.tool, args: s.args, dependsOn: s.dependsOn })), constraints: task.constraints }); }
function createTaskEngine({ repository, tools, now = Date.now, timeoutMs = 12000, dailyLimit = 80 }) {
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000 || !Number.isInteger(dailyLimit) || dailyLimit < 1) throw new Error('task_invalid_limits');
    async function get(scope, id) {
        const row = await repository.read(scope, 'task', id);
        if (!row.payload || row.payload.scope !== scope) throw new Error('task_not_found');
        return row;
    }
    function validatePlan(goal, plan) {
        if (typeof goal !== 'string' || !goal.trim() || goal.length > 3000 || !Array.isArray(plan) || !plan.length || plan.length > 8) throw new Error('task_invalid_plan');
        return plan.map((s, i) => {
            if (!s || Object.keys(s).some(k => !['tool', 'args', 'dependsOn'].includes(k))) throw new Error('task_invalid_step');
            const tool = tools[s.tool];
            if (!tool || !['read', 'write'].includes(tool.effect)) throw new Error('task_tool_unavailable');
            const dependsOn = s.dependsOn || [];
            if (!Array.isArray(dependsOn) || dependsOn.some(n => !Number.isInteger(n) || n < 0 || n >= i)) throw new Error('task_invalid_dependencies');
            return { id: `step_${i + 1}`, tool: s.tool, args: validatePayload(tool.validate(s.args)), dependsOn, status: 'pending', attempts: 0 };
        });
    }
    async function create(scope, goal, plan, constraints = {}) {
        const steps = validatePlan(goal, plan);
        const id = randomUUID();
        const task = {
            id, scope, goal: goal.trim(), status: 'ready', createdAt: now(), updatedAt: now(),
            constraints: { forbidWrites: constraints.forbidWrites !== false, maxCalls: Math.floor(Math.min(12, Math.max(1, Number(constraints.maxCalls) || 8))), expiresAt: now() + 86400000 },
            steps, receipts: [], approval: null, calls: 0, version: 1
        };
        const saved = await repository.cas(scope, 'task', id, 0, task);
        if (!saved) throw new Error('task_creation_conflict');
        return clone(task);
    }
    async function revise(scope, id, expectedHash, goal, plan) {
        const steps = validatePlan(goal, plan);
        return (await repository.update(scope, 'task', id, task => {
            if (!task || task.scope !== scope || taskHash(task) !== expectedHash) throw new Error('task_revision_mismatch');
            // Never replace a plan after any execution: its evidence must not disappear.
            if (task.calls || task.status !== 'ready') throw new Error('task_revision_after_execution');
            task.goal = goal.trim(); task.steps = clone(steps); task.version++; task.approval = null; task.updatedAt = now();
            return task;
        })).payload;
    }
    async function approve(scope, id, expectedHash, ttlMs = 300000) {
        if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error('task_invalid_approval_ttl');
        return (await repository.update(scope, 'task', id, task => {
            if (!task || task.scope !== scope || TERMINAL.has(task.status) || taskHash(task) !== expectedHash) throw new Error('task_approval_mismatch');
            task.approval = { hash: expectedHash, expiresAt: now() + Math.min(300000, Math.max(1000, ttlMs)) };
            return task;
        })).payload;
    }
    async function cancel(scope, id) {
        return (await repository.update(scope, 'task', id, task => {
            if (!task || task.scope !== scope) throw new Error('task_not_found');
            if (task.status === 'completed') throw new Error('task_already_completed');
            task.status = 'cancelled'; task.approval = null; task.updatedAt = now();
            return task;
        })).payload;
    }
    async function reserve() {
        const day = new Date(now()).toISOString().slice(0, 10);
        await repository.update('__runtime_budget__', 'budget', 'tool_calls', old => {
            const budget = old?.day === day ? old : { day, used: 0 };
            if (budget.used >= dailyLimit) throw new Error('task_daily_budget');
            return { day, used: budget.used + 1 };
        });
    }
    async function recover(scope, id) {
        return (await repository.update(scope, 'task', id, task => {
            if (!task || task.scope !== scope) throw new Error('task_not_found');
            for (const step of task.steps) {
                if (step.status === 'executing' && now() > step.leaseUntil) {
                    step.status = tools[step.tool]?.effect === 'write' ? 'uncertain' : 'failed';
                    step.error = 'executor_interrupted';
                    if (!TERMINAL.has(task.status)) task.status = step.status;
                }
            }
            return task;
        })).payload;
    }
    async function runNext(scope, id) {
        const before = await get(scope, id), task = before.payload;
        if (TERMINAL.has(task.status) || task.status === 'uncertain') return task;
        if (now() >= task.constraints.expiresAt) throw new Error('task_expired');
        if (task.steps.some(s => s.status === 'executing')) throw new Error('task_already_running');
        const step = task.steps.find(s => ['pending', 'failed'].includes(s.status));
        if (!step) throw new Error('task_no_runnable_step');
        if (step.attempts >= 2 || task.calls >= task.constraints.maxCalls) throw new Error('task_call_limit');
        if (step.dependsOn.some(i => task.steps[i].status !== 'completed')) throw new Error('task_dependency_incomplete');
        const tool = tools[step.tool];
        if (!tool) throw new Error('task_tool_unavailable');
        tool.validate(step.args);
        if (tool.effect === 'write' && (task.constraints.forbidWrites || !task.approval || task.approval.hash !== taskHash(task) || now() >= task.approval.expiresAt)) throw new Error('task_not_authorized');
        // Reserve before claiming; races may waste a reservation but can never overspend it.
        await reserve();
        const operationId = randomUUID();
        step.status = 'executing'; step.attempts++; step.operationId = operationId; step.leaseUntil = now() + timeoutMs + 1000;
        task.status = 'executing'; task.calls++; task.updatedAt = now();
        if (!await repository.cas(scope, 'task', id, before.revision, task)) throw new Error('task_claim_conflict');
        const controller = new AbortController();
        let timer, receipt, effectStarted = false;
        try {
            const current = (await get(scope, id)).payload;
            if (current.status === 'cancelled' || current.steps.find(s => s.id === step.id)?.operationId !== operationId) throw new Error('task_cancelled_before_effect');
            if (now() >= task.constraints.expiresAt || (tool.effect === 'write' && now() >= task.approval.expiresAt)) throw new Error('task_authorization_expired_before_effect');
            effectStarted = true;
            const result = await Promise.race([
                tool.execute(clone(step.args), {
                    scope, taskId: id, operationId, signal: controller.signal, now,
                    priorResults: task.receipts.filter(r => r.status === 'completed').map(clone)
                }),
                new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('tool_timeout')); }, timeoutMs); })
            ]);
            if (result === undefined || result === null) throw new Error('tool_missing_receipt');
            receipt = { operationId, stepId: step.id, tool: step.tool, status: 'completed', result: validatePayload(result), at: now() };
        } catch (err) {
            receipt = { operationId, stepId: step.id, tool: step.tool, status: tool.effect === 'write' && effectStarted ? 'uncertain' : 'failed', error: String(err.code || err.message || 'tool_failed').slice(0, 200), at: now() };
        } finally { clearTimeout(timer); }
        // Never retry an effect after a lost save acknowledgement. The executing lease is recovered separately.
        return (await repository.update(scope, 'task', id, current => {
            const currentStep = current?.steps.find(s => s.id === step.id);
            if (!current || current.scope !== scope || currentStep?.operationId !== operationId) throw new Error('task_receipt_conflict');
            if (!current.receipts.some(r => r.operationId === operationId)) current.receipts.push(receipt);
            currentStep.status = receipt.status;
            currentStep.error = receipt.error || null;
            if (current.status !== 'cancelled') current.status = receipt.status !== 'completed' ? receipt.status : current.steps.every(s => s.status === 'completed') ? 'completed' : 'ready';
            current.updatedAt = now();
            return current;
        })).payload;
    }
    return { create, revise, get, approve, cancel, recover, runNext, hash: taskHash, async list(scope) { return (await repository.list(scope, 'task')).map(r => r.payload); } };
}
module.exports = { createTaskEngine, taskHash };
