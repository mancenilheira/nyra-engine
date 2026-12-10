'use strict';
const assert = require('node:assert/strict');
const { createRepository, createMemoryAdapter } = require('../src/nyra/runtime-store');
const { createProviderBudget } = require('../src/nyra/provider-budget');
const { createCloudflareReview } = require('../src/nyra/cloudflare-review');
const { createWebSearch } = require('../src/nyra/web-search');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
(async () => {
    const repository = createRepository(createMemoryAdapter());
    let at = Date.UTC(2026, 10, 3);
    const budget = createProviderBudget({ repository, now: () => at });
    const request = { provider: 'test', account: 'account-1', dailyCalls: 2, dailyUnits: 100, units: 50 };
    const concurrent = await Promise.allSettled(Array.from({ length: 4 }, () => budget.reserve(request)));
    assert.equal(concurrent.filter(r => r.status === 'fulfilled').length, 2);
    await assert.rejects(createProviderBudget({ repository, now: () => at }).reserve(request), /exhausted/);
    await budget.reserve({ ...request, account: 'account-2' });
    at -= 86400000; await assert.rejects(budget.reserve(request), /rollback/); at += 86400000;
    await budget.fail('test', 'account-2', 401);
    await assert.rejects(budget.reserve({ ...request, account: 'account-2' }), /cooldown/);

    let calls = 0;
    const input = { userMsg: 'Prefiro X', reply: 'Isso prova que X é melhor.' };
    const accounts = [{ accountId: 'a'.repeat(32), token: 'fixture-only', freeConfirmed: true }];
    const config = { enabled: true, accounts, repository, dailyCalls: 1, now: () => at,
        fetchImpl: async (_, init) => { calls++; assert.equal(JSON.parse(init.body).max_tokens, 512);
            return json({ success: true, result: { response: JSON.stringify({ score: .4, shouldRewrite: true, evidence: ['Isso prova que X é melhor.'], confidence: .8, problems: ['preferencia_como_fato'], rewriteGoal: 'Separar preferência de fato' }) } }); } };
    assert.equal(createCloudflareReview({ ...config, enabled: false }).enabled, false);
    assert.equal(createCloudflareReview({ ...config, accounts: [{ ...accounts[0], freeConfirmed: false }] }).enabled, false);
    const cf = createCloudflareReview(config);
    assert.equal((await cf.reviewResponse(input)).provider, 'cloudflare');
    assert.equal(await cf.reviewResponse(input), null);
    assert.equal(await createCloudflareReview(config).reviewResponse(input), null);
    assert.equal(calls, 1);
    const unsupported = createCloudflareReview({ ...config, accounts: [{ ...accounts[0], accountId: 'b'.repeat(32) }],
        fetchImpl: async () => json({ success: true, result: { response: '{"score":0.2,"shouldRewrite":true,"problems":["invented"],"evidence":["invented quote"],"confidence":1}' } }) });
    assert.equal(await unsupported.reviewResponse(input), null);
    const malformed = createCloudflareReview({ ...config, accounts: [{ ...accounts[0], accountId: 'd'.repeat(32) }],
        fetchImpl: async () => json({ success: true, result: { response: '{}' } }) });
    assert.equal(await malformed.reviewResponse(input), null, 'Empty JSON is not an approving review');
    const failed = { ...config, accounts: [{ ...accounts[0], accountId: 'c'.repeat(32) }],
        fetchImpl: async () => { calls++; return json({}, 429); } };
    assert.equal(await createCloudflareReview(failed).reviewResponse(input), null);
    assert.equal(await createCloudflareReview(failed).reviewResponse(input), null);
    assert.equal(calls, 2, 'provider cooldown persists across restart');

    let exaCalls = 0;
    const exaConfig = { repository, now: () => at, exaEnabled: true, exaKeys: ['fake1', 'fake2'], exaAccountIds: ['one', 'two'],
        dailyExaLimit: 10, dailyExaAccountLimit: 1, monthlyExaAccountMicros: 10000,
        fetchImpl: async () => { exaCalls++; return json({ results: [{ title: 'source', url: 'https://example.org', highlights: ['evidence'] }] }); } };
    assert.ok(await createWebSearch(exaConfig).search('a'));
    assert.ok(await createWebSearch(exaConfig).search('b'));
    assert.equal(await createWebSearch(exaConfig).search('c'), null);
    at += 86400000;
    assert.equal(await createWebSearch(exaConfig).search('monthly limit remains'), null);
    assert.equal(exaCalls, 2);
    at = Date.UTC(2026, 11, 1);
    assert.ok(await createWebSearch(exaConfig).search('new month'));
    const rate = { provider: 'limited', account: 'same-account', dailyCalls: 10, dailyUnits: 1000, units: 100, perMinute: 2 };
    await budget.reserve(rate); await budget.reserve(rate);
    await assert.rejects(createProviderBudget({ repository, now: () => at }).reserve(rate), /rate_limit/);
    at += 60001; await budget.reserve(rate);
    at -= 1; await assert.rejects(budget.reserve(rate), /clock_rollback/); at += 1;
    const exaRateConfig = { ...exaConfig, exaKeys: ['rate-fixture'], exaAccountIds: ['rate-account'], dailyExaAccountLimit: 20, monthlyExaAccountMicros: 6000000 };
    for (let i = 0; i < 4; i++) assert.ok(await createWebSearch(exaRateConfig).search('rate test'));
    const beforeRate = exaCalls;
    assert.equal(await createWebSearch(exaRateConfig).search('blocked burst'), null);
    assert.equal(exaCalls, beforeRate, 'Per-account burst protection survives new client instances');
    at += 1001; assert.ok(await createWebSearch(exaRateConfig).search('after window'));
    const day = Date.UTC(2027, 0, 1);
    at = day + 86399000;
    const dayLimit = { ...rate, provider: 'reset', dailyCalls: 1, perMinute: Infinity };
    await budget.reserve(dayLimit);
    await assert.rejects(budget.reserve(dayLimit), /budget_exhausted/);
    at = day + 86400000;
    await budget.reserve(dayLimit);
    console.log('PASS provider protections: atomic reservations, restart, account isolation, daily/monthly caps, cooldown, review grounding. Real API calls: 0.');
})().catch(error => { console.error(error); process.exitCode = 1; });
