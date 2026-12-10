'use strict';
const { performance } = require('node:perf_hooks');

// Durations are process-local. Persisted UTC fields remain interoperable with
// older versions; monotonic anchors must never be written to the database.
function createQuotaClock({ wallNow = Date.now, monoNow = () => performance.now() } = {}) {
    const minutes = new WeakMap(), observations = new WeakMap();
    function minuteAge(bucket) {
        const mono = monoNow();
        if (!minutes.has(bucket)) {
            // On load, a future/invalid timestamp keeps existing consumption
            // for at most one full minute, rather than hours or an instant reset.
            const age = Number.isFinite(bucket.minuteStart)
                ? Math.min(60000, Math.max(0, wallNow() - bucket.minuteStart)) : 0;
            minutes.set(bucket, mono - age);
        }
        return Math.max(0, mono - minutes.get(bucket));
    }
    function refreshMinute(bucket) {
        let age = minuteAge(bucket);
        if (age >= 60000) {
            bucket.minuteTokens = 0;
            minutes.set(bucket, monoNow());
            age = 0;
        }
        // A wall-clock projection for persistence, never for elapsed time in
        // this process. Saving usage must not re-open the wall-clock bug.
        bucket.minuteStart = wallNow() - age;
        return bucket;
    }
    function observeRemote(bucket) {
        observations.set(bucket, { stamp: bucket.remoteObservedAt, start: monoNow() });
    }
    function remoteAge(bucket) {
        let observation = observations.get(bucket);
        if (!observation || observation.stamp !== bucket.remoteObservedAt) {
            const at = Date.parse(bucket.remoteObservedAt || '');
            if (!Number.isFinite(at)) return Infinity;
            observation = { stamp: bucket.remoteObservedAt, start: monoNow() - Math.max(0, wallNow() - at) };
            observations.set(bucket, observation);
        }
        return Math.max(0, monoNow() - observation.start);
    }
    return { refreshMinute, remainingMinute: bucket => Math.max(0, 60000 - minuteAge(bucket)), observeRemote, remoteAge };
}
module.exports = { createQuotaClock };
