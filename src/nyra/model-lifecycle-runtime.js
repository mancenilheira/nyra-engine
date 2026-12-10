'use strict';

const { reconcileModelRegistry, normalizeModelRegistry, publicModelRegistryStatus } = require('./model-lifecycle');

// Adapters own credentials and storage. This module never receives either secret.
function createModelLifecycleRuntime(options = {}) {
    const mode = ['off', 'observe', 'guarded'].includes(options.mode) ? options.mode : 'observe';
    const intervalMs = Math.max(60 * 60 * 1000, Number(options.intervalMs) || 24 * 60 * 60 * 1000);
    const now = options.now || Date.now;
    let state = normalizeModelRegistry({}, options.defaults, now());
    let lastReport = null;
    let running = null;
    let timer = null;
    let lastAttemptAt = 0;

    async function perform(force) {
        if (mode === 'off') return { mode, skipped: 'disabled' };
        if (!force && lastAttemptAt && now() - lastAttemptAt < intervalMs) return { mode, skipped: 'interval' };
        lastAttemptAt = now();
        const loaded = await options.load();
        state = normalizeModelRegistry(loaded?.state, options.defaults, now());
        const recent = Date.parse(state.lastDiscoveryAt || '');
        if (!force && Number.isFinite(recent) && now() - recent < intervalMs) {
            if (mode === 'guarded') await options.apply(state.active);
            return { mode, skipped: 'persisted_interval' };
        }
        const inventories = await options.discover();
        const result = await reconcileModelRegistry({
            state,
            defaults: options.defaults,
            inventories,
            now: now(),
            maxProbes: mode === 'guarded' ? 3 : 0,
            autoPromote: true,
            qualify: options.qualify,
            probe: options.probe
        });
        lastReport = { mode, at: new Date(now()).toISOString(), observations: result.observations, changes: result.changes, probeCount: result.probeCount };
        if (mode === 'guarded') await options.validate?.(result.state.active);
        // Persist before changing the running process. A stale writer must not win.
        const committed = await options.save({ ...result.state, report: lastReport }, loaded?.revision ?? null);
        if (!committed) return { ...lastReport, committed: false, reason: 'concurrent_update' };
        state = result.state;
        if (mode === 'guarded') await options.apply(state.active);
        return { ...lastReport, committed: true };
    }

    function refresh({ force = false } = {}) {
        if (running) return running;
        running = perform(force).catch(err => {
            lastAttemptAt = now() - intervalMs + 5 * 60 * 1000;
            throw err;
        }).finally(() => { running = null; });
        return running;
    }

    function start() {
        if (mode === 'off' || timer) return;
        const run = () => refresh().catch(err => options.onError?.(err));
        void run();
        timer = setInterval(run, Math.min(intervalMs, 60 * 60 * 1000));
        timer.unref?.();
    }

    function stop() {
        if (timer) clearInterval(timer);
        timer = null;
    }

    function status() {
        return { mode, running: !!running, ...publicModelRegistryStatus(state, options.defaults), report: lastReport };
    }

    return { refresh, start, stop, status, mode };
}

module.exports = { createModelLifecycleRuntime };
