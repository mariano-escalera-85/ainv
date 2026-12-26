'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRefreshScheduler } = require('../src/refreshScheduler');

test('createRefreshScheduler dispara tras cooldown y omite dentro del cooldown', () => {
    let now = 100000;
    let calls = [];
    const scheduler = createRefreshScheduler({
        getCooldownMs: () => 30000,
        isLoading: () => false,
        onTrigger: (reason) => calls.push(reason),
        nowFn: () => now,
    });

    assert.equal(scheduler.requestRefresh({ reason: 'focus' }), 'triggered');
    scheduler.markRefreshed(now);

    now += 10000;
    assert.equal(scheduler.requestRefresh({ reason: 'focus' }), 'skipped');

    now += 25000;
    assert.equal(scheduler.requestRefresh({ reason: 'focus' }), 'triggered');
    assert.deepEqual(calls, ['focus', 'focus']);
});

test('createRefreshScheduler omite cuando isLoading es true', () => {
    let calls = 0;
    const scheduler = createRefreshScheduler({
        getCooldownMs: () => 0,
        isLoading: () => true,
        onTrigger: () => { calls += 1; },
        nowFn: () => 1000,
    });

    assert.equal(scheduler.requestRefresh({ reason: 'focus' }), 'skipped');
    assert.equal(calls, 0);
});

test('createRefreshScheduler colapsa ráfagas git con debounce en un solo disparo', () => {
    let scheduledFn = null;
    let cleared = 0;
    let calls = [];

    const scheduler = createRefreshScheduler({
        getCooldownMs: () => 30000,
        isLoading: () => false,
        onTrigger: (reason) => calls.push(reason),
        nowFn: () => 50000,
        setTimeoutFn: (fn) => {
            scheduledFn = fn;
            return 1;
        },
        clearTimeoutFn: () => {
            cleared += 1;
        },
    });

    assert.equal(scheduler.requestRefresh({ reason: 'git', debounceMs: 1500 }), 'scheduled');
    assert.equal(scheduler.requestRefresh({ reason: 'git', debounceMs: 1500 }), 'scheduled');
    assert.equal(cleared, 1);
    assert.equal(calls.length, 0);

    scheduledFn();
    assert.deepEqual(calls, ['git']);
});
