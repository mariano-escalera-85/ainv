'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRepoSlug, normalizeIssueNode } = require('../src');

test('parseRepoSlug normaliza owner/repo con espacios y rechaza formatos inválidos', () => {
    assert.deepEqual(parseRepoSlug('  mariano-escalera-85/ainv  '), {
        owner: 'mariano-escalera-85',
        repo: 'ainv',
        nameWithOwner: 'mariano-escalera-85/ainv',
        url: 'https://github.com/mariano-escalera-85/ainv',
    });

    for (const bad of ['', '   ', 'solo-uno', 'a/b/c', '/repo', 'owner/']) {
        assert.throws(
            () => parseRepoSlug(bad),
            /Formato de repositorio inválido/
        );
    }
});

test('normalizeIssueNode normaliza nodos completos y aplica defaults cuando faltan campos opcionales', () => {
    const full = normalizeIssueNode({
        number: 5,
        title: 'CLI de solo lectura',
        state: 'OPEN',
        stateReason: null,
        url: 'https://github.com/acme/demo/issues/5',
        body: 'Contenido',
        updatedAt: '2026-12-29T00:00:00Z',
        milestone: { number: 2, title: '02 · Paridad', state: 'OPEN' },
        labels: { nodes: [{ name: 'ready-for-agent', color: '0e8a16' }] },
        assignees: { nodes: [{ login: 'mariano' }] },
        parent: { number: 2 },
        subIssuesSummary: { total: 3, completed: 1 },
        blockedBy: { nodes: [{ number: 4, state: 'CLOSED', title: 'T2' }] },
        blocking: { nodes: [{ number: 6, state: 'OPEN', title: 'T4' }] },
    });

    assert.deepEqual(full, {
        number: 5,
        title: 'CLI de solo lectura',
        state: 'OPEN',
        stateReason: null,
        url: 'https://github.com/acme/demo/issues/5',
        body: 'Contenido',
        updatedAt: '2026-12-29T00:00:00Z',
        milestone: { number: 2, title: '02 · Paridad', state: 'OPEN' },
        labels: [{ name: 'ready-for-agent', color: '0e8a16' }],
        assignees: ['mariano'],
        parentNumber: 2,
        subIssuesSummary: { total: 3, completed: 1 },
        blockedBy: [{ number: 4, state: 'CLOSED', title: 'T2' }],
        blocking: [{ number: 6, state: 'OPEN', title: 'T4' }],
    });

    const minimal = normalizeIssueNode({
        number: 10,
        title: 'Minimal',
        state: 'CLOSED',
        url: 'https://github.com/acme/demo/issues/10',
    });

    assert.deepEqual(minimal, {
        number: 10,
        title: 'Minimal',
        state: 'CLOSED',
        stateReason: null,
        url: 'https://github.com/acme/demo/issues/10',
        body: '',
        updatedAt: null,
        milestone: null,
        labels: [],
        assignees: [],
        parentNumber: null,
        subIssuesSummary: { total: 0, completed: 0 },
        blockedBy: [],
        blocking: [],
    });
});
