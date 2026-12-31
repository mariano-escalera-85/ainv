'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXT_ROOT = path.resolve(__dirname, '..');

function makeSampleModel(overrides = {}) {
    const stages = overrides.stages || [
        {
            id: 'working-tree',
            stageKind: 'working-tree',
            integrationStage: 'in-work',
            issueNumber: 13,
            issue: { number: 13, title: 'Panel Webview', state: 'OPEN', milestone: { number: 2, title: 'Fase 2', state: 'OPEN' } },
            meta: { category: 'in-progress', isInProgress: true, isReviewNotes: false, isReadyForAgent: false },
            milestone: { number: 2, title: 'Fase 2', state: 'OPEN' },
            branchName: 'feat/fase-2-t13',
            isRetro: false,
            commits: [],
            headSha: null,
            baseSha: 'aaa1111',
            label: 'Working tree (cambios sin commitear)',
            summary: '2 archivos modificados',
            workingTree: {
                dirty: true,
                staged: [{ status: 'M', path: 'src/a.js' }],
                unstaged: [{ status: 'M', path: 'src/b.js' }],
                untracked: [],
                totalCount: 2,
            },
        },
        {
            id: 'ticket:13:aaa1111',
            stageKind: 'ticket',
            integrationStage: 'local',
            issueNumber: 13,
            issue: { number: 13, title: 'Panel Webview', state: 'OPEN', milestone: { number: 2, title: 'Fase 2', state: 'OPEN' } },
            meta: { category: 'in-progress', isInProgress: true, isReviewNotes: false, isReadyForAgent: false },
            milestone: { number: 2, title: 'Fase 2', state: 'OPEN' },
            branchName: 'feat/fase-2-t13',
            isRetro: false,
            commits: [
                { sha: 'aaa1111000', shortSha: 'aaa1111', subject: 'feat: svg lanes (#13)', author: 'dev', authorDate: '2026-12-30' },
                { sha: 'bbb2222000', shortSha: 'bbb2222', subject: 'test: panel tests (#13)', author: 'dev', authorDate: '2026-12-30' },
            ],
            headSha: 'aaa1111000',
            baseSha: 'ccc3333000',
            label: '#13 Panel Webview',
            summary: '2 commits',
        },
        {
            id: 'maintenance:ccc3333:ccc3333',
            stageKind: 'maintenance',
            integrationStage: 'local',
            issueNumber: null,
            issue: null,
            meta: null,
            milestone: null,
            branchName: 'feat/fase-2-t13',
            isRetro: true,
            commits: [
                { sha: 'ccc3333000', shortSha: 'ccc3333', subject: 'docs: retro fase 2', author: 'dev', authorDate: '2026-12-30' },
            ],
            headSha: 'ccc3333000',
            baseSha: 'ddd4444000',
            label: 'Mantenimiento / Retro',
            summary: '1 commit',
        },
        {
            id: 'merge:ddd4444:ddd4444',
            stageKind: 'merge',
            integrationStage: 'published',
            issueNumber: null,
            issue: null,
            meta: null,
            milestone: null,
            branchName: 'main',
            isRetro: false,
            commits: [
                { sha: 'ddd4444000', shortSha: 'ddd4444', subject: 'merge: integrate #12', author: 'dev', authorDate: '2026-12-29' },
            ],
            headSha: 'ddd4444000',
            baseSha: 'eee5555000',
            label: 'merge: integrate #12',
            summary: 'merge: integrate #12',
        },
        {
            id: 'ticket:12:eee5555',
            stageKind: 'ticket',
            integrationStage: 'published',
            issueNumber: 12,
            issue: { number: 12, title: 'Vista lateral', state: 'CLOSED', milestone: { number: 2, title: 'Fase 2', state: 'OPEN' } },
            meta: { category: 'closed', isInProgress: false, isReviewNotes: false, isReadyForAgent: false },
            milestone: { number: 2, title: 'Fase 2', state: 'OPEN' },
            branchName: 'feat/fase-2-t12',
            isRetro: false,
            commits: [
                { sha: 'eee5555000', shortSha: 'eee5555', subject: 'feat: tree view (#12)', author: 'dev', authorDate: '2026-12-29' },
            ],
            headSha: 'eee5555000',
            baseSha: 'fff6666000',
            label: '#12 Vista lateral',
            summary: '1 commit',
        },
        {
            id: 'milestone:1',
            stageKind: 'milestone-marker',
            integrationStage: 'published',
            issueNumber: null,
            issue: null,
            meta: null,
            milestone: { number: 1, title: 'Fase 1', state: 'CLOSED' },
            branchName: 'main',
            isRetro: false,
            commits: [],
            headSha: 'fff6666000',
            baseSha: 'fff6666000',
            label: 'Milestone: Fase 1',
            summary: 'Cerrado',
        },
    ];

    const summary = {
        currentBranch: 'feat/fase-2-t13',
        baseBranch: 'main',
        baseRef: 'origin/main',
        hasRemoteBase: true,
        aheadCount: 3,
        behindCount: 1,
        workingTreeCount: 2,
        dirty: true,
        pendingShipTickets: [
            { issueNumber: 13, title: 'Panel Webview', milestone: { number: 2, title: 'Fase 2', state: 'OPEN' }, commitCount: 2, branchName: 'feat/fase-2-t13' },
        ],
        pendingCommitCount: 3,
        totalCommits: 5,
        truncated: false,
        maxCommits: 100,
        recentIntegrated: [],
        ...(overrides.summary || {}),
    };

    return {
        stages,
        refs: overrides.refs || [],
        summary,
    };
}

// --- integrationGraph tests ---

test('integrationGraph no importa vscode a nivel de módulo', () => {
    const src = fs.readFileSync(path.join(EXT_ROOT, 'src', 'integrationGraph.js'), 'utf8');
    assert.doesNotMatch(src, /require\(['"]vscode['"]\)/);
});

test('assignBranchLanes reserva carril 0 para baseBranch y asigna carriles 1..K a ramas feature', () => {
    const { assignBranchLanes } = require('../src/integrationGraph');
    const model = makeSampleModel();
    const layout = assignBranchLanes(model.stages, { baseBranch: 'main' });

    assert.equal(layout.lanes[0].index, 0);
    assert.equal(layout.lanes[0].name, 'main');
    assert.equal(layout.lanes[0].isBase, true);

    const t13Lane = layout.lanes.find((l) => l.name === 'feat/fase-2-t13');
    const t12Lane = layout.lanes.find((l) => l.name === 'feat/fase-2-t12');
    assert.ok(t13Lane && t13Lane.index >= 1, 'feat/fase-2-t13 debe estar en un carril feature >= 1');
    assert.ok(t12Lane && t12Lane.index >= 1, 'feat/fase-2-t12 debe estar en un carril feature >= 1');
    assert.notEqual(t13Lane.index, t12Lane.index, 'Ramas feature distintas deben tener carriles distintos');

    assert.equal(layout.stagePositions.length, model.stages.length);
    // merge and milestone-marker on main stay on lane 0
    const mergePos = layout.stagePositions.find((p) => p.stageKind === 'merge');
    const msPos = layout.stagePositions.find((p) => p.stageKind === 'milestone-marker');
    assert.equal(mergePos.lane, 0);
    assert.equal(msPos.lane, 0);
    // working-tree and ticket:13 share feat/fase-2-t13 lane
    const wtPos = layout.stagePositions.find((p) => p.stageKind === 'working-tree');
    const t13Pos = layout.stagePositions.find((p) => p.id === 'ticket:13:aaa1111');
    assert.equal(wtPos.lane, t13Lane.index);
    assert.equal(t13Pos.lane, t13Lane.index);

    assert.ok(layout.width > 0);
    assert.ok(layout.height > 0);
});

test('assignBranchLanes maneja etapas vacías y ausencia de gitState', () => {
    const { assignBranchLanes } = require('../src/integrationGraph');
    const layout = assignBranchLanes([], null);
    assert.equal(layout.lanes.length, 1);
    assert.equal(layout.lanes[0].index, 0);
    assert.deepEqual(layout.stagePositions, []);
    assert.ok(layout.width > 0);
});

test('renderIntegrationSvg genera SVG nativo accesible con carriles, curvas, nodos semánticos y escape XSS', () => {
    const { assignBranchLanes, renderIntegrationSvg } = require('../src/integrationGraph');
    const model = makeSampleModel();
    model.stages[1].branchName = 'feat/<script>alert(1)</script>';
    const layout = assignBranchLanes(model.stages, { baseBranch: 'main' });
    const svg = renderIntegrationSvg(model.stages, layout);

    assert.match(svg, /^<svg[^>]*viewBox="0 0 \d+ \d+"/);
    assert.match(svg, /role="img"/);
    assert.match(svg, /aria-label="/);
    assert.match(svg, /<title>/);
    // Lane guide lines
    assert.match(svg, /ig-lane-line/);
    // Curve connectors
    assert.match(svg, /<path[^>]*class="ig-connector/);
    // Semantic node classes
    assert.match(svg, /ig-kind-working-tree/);
    assert.match(svg, /ig-kind-ticket/);
    assert.match(svg, /ig-kind-maintenance/);
    assert.match(svg, /ig-is-retro/);
    assert.match(svg, /ig-kind-merge/);
    assert.match(svg, /ig-kind-milestone-marker/);
    // CSS vars compatible with light/dark VS Code themes
    assert.match(svg, /var\(--/);
    // XSS escaping
    assert.doesNotMatch(svg, /<script>alert\(1\)<\/script>/);
    assert.match(svg, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    // No external links
    assert.doesNotMatch(svg, /https?:\/\//);
});

// --- filterIntegrationStages tests ---

test('filterIntegrationStages filtra por milestone, #N, solo pendientes y maneja entradas vacías', () => {
    const { filterIntegrationStages } = require('../src/integrationPanel');
    const model = makeSampleModel();

    assert.deepEqual(filterIntegrationStages(null), []);
    assert.equal(filterIntegrationStages(model, {}).length, model.stages.length);

    const byMilestone = filterIntegrationStages(model, { milestone: 'Fase 2' });
    assert.ok(byMilestone.length > 0);
    assert.ok(byMilestone.every((s) => s.milestone && s.milestone.title === 'Fase 2'));

    const byMilestoneCi = filterIntegrationStages(model, { milestone: 'fase 1' });
    assert.equal(byMilestoneCi.length, 1);
    assert.equal(byMilestoneCi[0].stageKind, 'milestone-marker');

    const byIssue = filterIntegrationStages(model, { issueNumber: 13 });
    assert.equal(byIssue.length, 2); // working-tree (issue 13) + ticket:13
    assert.ok(byIssue.every((s) => s.issueNumber === 13));

    const onlyPending = filterIntegrationStages(model, { onlyPending: true });
    assert.equal(onlyPending.length, 3); // working-tree + ticket:13 + maintenance(local)
    assert.ok(onlyPending.every((s) => s.integrationStage !== 'published'));

    const combined = filterIntegrationStages(model, { milestone: 'Fase 2', onlyPending: true });
    assert.equal(combined.length, 2);

    const none = filterIntegrationStages(model, { issueNumber: 999 });
    assert.deepEqual(none, []);
});

// --- buildIntegrationPanelHtml tests ---

test('integrationPanel no tiene require("vscode") a nivel de módulo', () => {
    const src = fs.readFileSync(path.join(EXT_ROOT, 'src', 'integrationPanel.js'), 'utf8');
    const lines = src.split(/\r?\n/);
    // Only allow require('vscode') inside a method body (indented)
    for (const line of lines) {
        if (/require\(['"]vscode['"]\)/.test(line)) {
            assert.match(line, /^\s{4,}/, `require('vscode') no debe estar a nivel de módulo: ${line}`);
        }
    }
});

test('buildIntegrationPanelHtml emite CSP con nonce, filtros, botón loadMore, tarjetas alineadas y escapa XSS', () => {
    const { buildIntegrationPanelHtml } = require('../src/integrationPanel');
    const model = makeSampleModel({
        summary: {
            truncated: true,
            maxCommits: 100,
            currentBranch: 'feat/<img src=x onerror=alert(1)>',
        },
    });
    model.stages[1].label = '#13 <script>evil()</script>';
    model.stages[1].issue.title = '<script>evil()</script>';
    model.stages[1].commits[0].subject = 'fix <b>bold</b> (#13)';

    const html = buildIntegrationPanelHtml({
        integrationModel: model,
        filter: { milestone: 'Fase 2', issueNumber: null, onlyPending: false },
        state: {
            repo: { nameWithOwner: 'owner/<bad>' },
            gitState: { isGitRepo: true, baseBranch: 'main' },
        },
        nonce: 'test-nonce-123',
    });

    // Strict CSP with nonce
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /default-src 'none'/);
    assert.match(html, /script-src 'nonce-test-nonce-123'/);
    assert.match(html, /<script nonce="test-nonce-123">/);

    // Header details
    assert.match(html, /Línea de Integración/);
    assert.match(html, /↑3/);
    assert.match(html, /↓1/);
    assert.match(html, /2 cambios|2 archivos/);

    // Filters
    assert.match(html, /id="milestoneFilter"/);
    assert.match(html, /id="issueFilter"/);
    assert.match(html, /id="pendingFilter"/);
    assert.match(html, /Solo pendientes de \/ship/);
    assert.match(html, /data-action="clearFilters"/);

    // Load more button
    assert.match(html, /data-action="loadMore"/);
    assert.match(html, /\+100/);

    // SVG lane column and stage cards
    assert.match(html, /<svg[^>]*viewBox=/);
    assert.match(html, /data-stage-kind="working-tree"/);
    assert.match(html, /data-stage-kind="ticket"/);
    assert.match(html, /data-action="openIssue"/);
    assert.match(html, /data-number="13"/);

    // XSS escaping everywhere
    assert.doesNotMatch(html, /<script>evil\(\)<\/script>/);
    assert.doesNotMatch(html, /<img src=x onerror=alert\(1\)>/);
    assert.doesNotMatch(html, /owner\/<bad>/);
    assert.match(html, /&lt;script&gt;evil\(\)&lt;\/script&gt;/);
    assert.match(html, /owner\/&lt;bad&gt;/);

    // Theme variables for VS Code light/dark
    assert.match(html, /--vscode-/);
    assert.match(html, /body\.vscode-light/);
});

test('buildIntegrationPanelHtml renderiza estados loading, error, no-Git y sin coincidencias de filtro', () => {
    const { buildIntegrationPanelHtml } = require('../src/integrationPanel');

    const loadingHtml = buildIntegrationPanelHtml({
        integrationModel: null,
        state: { gitLoading: true },
        nonce: 'n1',
    });
    assert.match(loadingHtml, /Leyendo estado Git|Cargando/i);

    const errHtml = buildIntegrationPanelHtml({
        integrationModel: null,
        state: { integrationError: 'git <boom>' },
        nonce: 'n2',
    });
    assert.match(errHtml, /git &lt;boom&gt;/);
    assert.doesNotMatch(errHtml, /git <boom>/);

    const nonGitHtml = buildIntegrationPanelHtml({
        integrationModel: {
            stages: [],
            refs: [],
            summary: { currentBranch: '', baseBranch: '', baseRef: '', dirty: false, totalCommits: 0, pendingShipTickets: [], truncated: false, maxCommits: 100 },
        },
        state: { gitState: { isGitRepo: false } },
        nonce: 'n3',
    });
    assert.match(nonGitHtml, /no es un repositorio Git/i);

    const emptyFilterHtml = buildIntegrationPanelHtml({
        integrationModel: makeSampleModel(),
        filter: { milestone: '', issueNumber: 999, onlyPending: false },
        state: { gitState: { isGitRepo: true, baseBranch: 'main' } },
        nonce: 'n4',
    });
    assert.match(emptyFilterHtml, /No hay etapas que coincidan/i);
    assert.match(emptyFilterHtml, /#999/);
    assert.match(emptyFilterHtml, /data-action="clearFilters"/);
});

// --- IntegrationPanelManager singleton tests ---

test('IntegrationPanelManager reutiliza un único WebviewPanel en ViewColumn.Beside y delega mensajes', async () => {
    const { IntegrationPanelManager } = require('../src/integrationPanel');

    let createCalls = 0;
    let revealCalls = 0;
    let disposeCalls = 0;
    let messageHandler = null;
    let disposeHandler = null;
    const receivedMessages = [];

    const fakePanel = {
        title: '',
        webview: {
            html: '',
            onDidReceiveMessage(fn) {
                messageHandler = fn;
                return { dispose() {} };
            },
        },
        onDidDispose(fn) {
            disposeHandler = fn;
            return { dispose() {} };
        },
        reveal(col) {
            revealCalls += 1;
            this.lastColumn = col;
        },
        dispose() {
            disposeCalls += 1;
            if (disposeHandler) disposeHandler();
        },
    };

    const fakeVscode = {
        ViewColumn: { Active: 1, Beside: -2 },
        window: {
            createWebviewPanel(viewType, title, column, options) {
                createCalls += 1;
                fakePanel.viewType = viewType;
                fakePanel.title = title;
                fakePanel.lastColumn = column;
                fakePanel.options = options;
                return fakePanel;
            },
        },
    };

    const state = {
        integrationModel: makeSampleModel(),
        integrationFilter: { milestone: '', issueNumber: null, onlyPending: false },
        gitState: { isGitRepo: true, baseBranch: 'main' },
        repo: { nameWithOwner: 'owner/repo' },
    };

    const manager = new IntegrationPanelManager(
        {
            getState: () => state,
            setFilter: (f) => { state.integrationFilter = f; },
            onMessage: async (msg) => { receivedMessages.push(msg); },
        },
        fakeVscode
    );

    await manager.show({ filter: { milestone: 'Fase 2', issueNumber: null, onlyPending: false } });
    assert.equal(createCalls, 1);
    assert.equal(fakePanel.lastColumn, -2); // ViewColumn.Beside
    assert.equal(fakePanel.options.enableScripts, true);
    assert.match(fakePanel.webview.html, /Línea de Integración/);
    assert.equal(state.integrationFilter.milestone, 'Fase 2');

    // Second show reveals instead of creating duplicate
    await manager.show({ filter: { milestone: '', issueNumber: 13, onlyPending: true } });
    assert.equal(createCalls, 1);
    assert.equal(revealCalls, 1);
    assert.equal(state.integrationFilter.issueNumber, 13);

    // Message forwarding
    await messageHandler({ action: 'openIssue', number: 13 });
    await messageHandler({ action: 'loadMore' });
    assert.deepEqual(receivedMessages, [
        { action: 'openIssue', number: 13 },
        { action: 'loadMore' },
    ]);

    // Dispose clears panel; next show creates new one
    manager.dispose();
    assert.equal(disposeCalls, 1);
    await manager.show();
    assert.equal(createCalls, 2);
});
