'use strict';

// Operational receipts are not conversation or model input. Failure here must never
// retry a sticker delivery, prevent conversion, or create a second status message.
function createStickerProgress({ sock, group, quoted, check, claim, recordFailure,
    delayMs = 2000, timeoutMs = 3000 }) {
    let key = null, stopped = false, disabled = false, phase = 'Preparando tua figurinha…';
    let attempted = false, lastText = '', chain = Promise.resolve();
    async function bounded(action) {
        let timer;
        try {
            return await Promise.race([Promise.resolve().then(action), new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('progress_timeout')), timeoutMs);
            })]);
        } finally { clearTimeout(timer); }
    }
    function enqueue(text, terminal = false) {
        chain = chain.then(async () => {
            if (disabled || (stopped && !terminal) || text === lastText) return;
            try {
                await check();
                if (!key) {
                    if (terminal || stopped || attempted) return;
                    attempted = true;
                    if (!await claim()) { disabled = true; return; }
                    await check();
                    if (stopped) return;
                    const sent = await bounded(() => sock.sendMessage(group, { text }, { quoted }));
                    key = sent?.key;
                    if (!key?.id) { disabled = true; return; }
                } else {
                    await bounded(() => sock.sendMessage(group, { text, edit: key }));
                }
                lastText = text;
            } catch (error) {
                disabled = true;
                if (error.message !== 'group_cancelled') await recordFailure('sticker_progress_unconfirmed').catch(() => {});
            }
        });
        return chain;
    }
    const timer = setTimeout(() => { enqueue(phase); }, delayMs);
    return {
        phase(text) { phase = text; if (key) enqueue(text); },
        async finish(text) {
            clearTimeout(timer);
            stopped = true;
            // Wait for an already-started receipt before editing its actual key.
            await enqueue(text, true);
            return !!key && !disabled && lastText === text;
        },
        key() { return key; },
        cancel() { clearTimeout(timer); stopped = true; disabled = true; }
    };
}

module.exports = { createStickerProgress };
