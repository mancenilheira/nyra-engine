'use strict';

function normalizeText(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function timestampMs(value) {
    if (value === null || value === undefined || value === '') return null;
    if (Number.isFinite(Number(value))) return Number(value);
    const parsed = Date.parse(value || 0);
    return Number.isFinite(parsed) ? parsed : null;
}

function classifySleepState(state = {}, now = Date.now(), overflowAvailable = false) {
    const unsafeUntil = timestampMs(state.unsafeUntil);
    const retryAt = timestampMs(state.retryAt);
    if (unsafeUntil && now < unsafeUntil) return 'unsafe';
    if (state.sleeping && retryAt && now < retryAt) return overflowAvailable ? 'recovery_available' : 'sleeping';
    if (state.sleeping && retryAt && now >= retryAt) return 'recovery_due';
    return 'awake';
}

function addBacklogMessage(backlog = {}, { chatId, chatIdRaw, text, origin = 'sono', now = Date.now(), maxMessages = 8 } = {}) {
    const clean = String(text || '').trim();
    if (!chatId || !clean) return { backlog, changed: false, duplicate: false };
    const next = JSON.parse(JSON.stringify(backlog || {}));
    const entry = next[chatId] && typeof next[chatId] === 'object'
        ? next[chatId]
        : { chatIdRaw: chatIdRaw || chatId, messages: [] };
    entry.chatIdRaw = chatIdRaw || entry.chatIdRaw || chatId;
    entry.messages = Array.isArray(entry.messages) ? entry.messages : [];
    const key = normalizeText(clean).slice(0, 240);
    const duplicate = entry.messages.find(item => normalizeText(item?.text).slice(0, 240) === key);
    if (duplicate) {
        duplicate.origem = origin || duplicate.origem || 'sono';
        duplicate.at = new Date(now).toISOString();
        next[chatId] = entry;
        return { backlog: next, changed: true, duplicate: true };
    }
    entry.messages.push({ text: clean.slice(0, 800), origem: origin, at: new Date(now).toISOString() });
    entry.messages = entry.messages.slice(-Math.max(1, Math.min(20, Number(maxMessages) || 8)));
    next[chatId] = entry;
    return { backlog: next, changed: true, duplicate: false };
}

function resumeMessages(backlog = {}, chatId, limit = 3) {
    const messages = Array.isArray(backlog?.[chatId]?.messages) ? backlog[chatId].messages : [];
    return messages.slice(-Math.max(1, Math.min(8, Number(limit) || 3)));
}

function wakePendingActive(item, now = Date.now(), staleGraceMs = 0) {
    const retryAt = timestampMs(item?.retryAt);
    return Number.isFinite(retryAt) && now <= retryAt + Math.max(0, Number(staleGraceMs) || 0);
}

function resetAwakeState(state = {}) {
    return {
        ...state,
        sleeping: false,
        unsafeUntil: null,
        unsafeReason: '',
        retryAt: null,
        reason: ''
    };
}

module.exports = {
    normalizeText,
    timestampMs,
    classifySleepState,
    addBacklogMessage,
    resumeMessages,
    wakePendingActive,
    resetAwakeState
};
