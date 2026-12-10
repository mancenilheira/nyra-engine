'use strict';

const assert = require('node:assert/strict');
const {
    classifySleepState,
    addBacklogMessage,
    resumeMessages,
    wakePendingActive,
    resetAwakeState
} = require('../src/nyra/sleep-state');

const now = Date.parse('2026-08-30T20:00:00.000Z');
const state = {
    sleeping: true,
    retryAt: now + 60_000,
    unsafeUntil: now + 120_000,
    unsafeReason: 'reserva crítica',
    reason: 'cota',
    notifiedChats: new Set(),
    wakeTimers: new Map()
};

// O modo inseguro precisa prevalecer mesmo quando sleeping também está true.
assert.equal(classifySleepState(state, now), 'unsafe');
assert.equal(classifySleepState({ ...state, unsafeUntil: null }, now), 'sleeping');
assert.equal(classifySleepState({ ...state, unsafeUntil: null }, now, true), 'recovery_available');
assert.equal(classifySleepState({ ...state, unsafeUntil: null, retryAt: now - 1 }, now), 'recovery_due');

let backlog = {};
let result = addBacklogMessage(backlog, { chatId: 'primary', chatIdRaw: 'primary', text: 'continua daquele ponto', origin: 'sono', now });
backlog = result.backlog;
result = addBacklogMessage(backlog, { chatId: 'primary', chatIdRaw: 'primary', text: 'Continua daquele ponto!', origin: 'modo_inseguro', now: now + 1000 });
backlog = result.backlog;
assert.equal(result.duplicate, true);
assert.equal(backlog.primary.messages.length, 1);
assert.equal(backlog.primary.messages[0].origem, 'modo_inseguro');

for (let i = 0; i < 10; i++) {
    backlog = addBacklogMessage(backlog, { chatId: 'primary', text: `mensagem ${i}`, now: now + 2000 + i }).backlog;
}
assert.equal(backlog.primary.messages.length, 8);
assert.deepEqual(resumeMessages(backlog, 'primary', 3).map(item => item.text), ['mensagem 7', 'mensagem 8', 'mensagem 9']);

assert.equal(wakePendingActive({ retryAt: now + 5000 }, now, 1000), true);
assert.equal(wakePendingActive({ retryAt: now - 5000 }, now, 1000), false);

const awake = resetAwakeState(state);
assert.equal(classifySleepState(awake, now), 'awake');
assert.equal(awake.notifiedChats, state.notifiedChats);
assert.equal(awake.wakeTimers, state.wakeTimers);

console.log('nyra-sleep-state-test: ok');
