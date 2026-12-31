'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXT_ROOT = path.resolve(__dirname, '..');

function makeIntegrationModel(overrides = {}) {
    const refs = overrides.refs !== undefined
        ? overrides.refs
        : [
            { id: 'working-tree', label: 'Working tree (sin commitear)', ref: 'working-tree', kind: 'working-tree', issueNumber: null },
            { id: 'head', label: 'HEAD (feat/fase-2-t14)', ref: 'HEAD', kind: 'head', issueNumber: null },
            { id: 'base', label: 'Base (origin/main)', ref: 'origin/main', kind: 'base', issueNumber: null },
            { id: 'commit:aaa1111', label: 'aaa1111 — #14 Comparador', ref: 'aaa1111000', kind: 'ticket', issueNumber: 14 },
            { id: 'commit:bbb2222', label: 'bbb2222 — #13 Panel', ref: 'bbb2222000', kind: 'ticket', issueNumber: 13 },
        ];

    const summary = {
        currentBranch: 'feat/fase-2-t14',
        baseBranch: 'main',
        baseRef: 'origin/main',
        hasRemoteBase: true,
        aheadCount: 2,
        behindCount: 0,
        workingTreeCount: 1,
        dirty: true,
        pendingShipTickets: [],
        pendingCommitCount: 2,
        totalCommits: 5,
        truncated: false,
        maxCommits: 100,
        recentIntegrated: [],
        ...(overrides.summary || {}),
    };

    return {
        stages: overrides.stages || [],
        refs,
        summary,
    };
}

function makeCompareModel(overrides = {}) {
    return {
        refA: 'origin/main',
        refB: 'HEAD',
        useWorkingTree: false,
        groups: [
            {
                key: 'ticket:14',
                kind: 'ticket',
                issueNumber: 14,
                issue: { number: 14, title: 'Comparador histórico' },
                meta: null,
                milestone: null,
                label: '#14 Comparador histórico',
                isRetro: false,
                commits: [
                    { sha: 'aaa1111000', shortSha: 'aaa1111', subject: 'feat: add compare view (#14)', author: 'dev', authorDate: '2026-12-30' },
                ],
            },
            {
                key: 'maintenance',
                kind: 'maintenance',
                issueNumber: null,
                issue: null,
                meta: null,
                milestone: null,
                label: 'Mantenimiento / Retro',
                isRetro: true,
                commits: [
                    { sha: 'bbb2222000', shortSha: 'bbb2222', subject: 'docs: retro notes', author: 'dev', authorDate: '2026-12-29' },
                ],
            },
        ],
        files: [
            { path: 'extensions/roadmap/src/integrationCompare.js', status: 'A', additions: 120, deletions: 0, isBinary: false },
            { path: 'extensions/roadmap/src/integrationPanel.js', status: 'M', additions: 30, deletions: 4, isBinary: false },
            { path: 'assets/logo.png', status: 'M', additions: 0, deletions: 0, isBinary: true },
        ],
        totals: { files: 3, additions: 150, deletions: 4 },
        ...overrides,
    };
}

// --- Pure module constraints ---

test('integrationCompare y gitContentProvider no tienen require("vscode") a nivel de módulo', () => {
    for (const file of ['integrationCompare.js', 'gitContentProvider.js']) {
        const src = fs.readFileSync(path.join(EXT_ROOT, 'src', file), 'utf8');
        assert.doesNotMatch(src, /require\(['"]vscode['"]\)/, `${file} no debe importar vscode`);
    }
});

// --- resolveDefaultComparePair ---

test('resolveDefaultComparePair prioriza baseRef..HEAD cuando aheadCount > 0', () => {
    const { resolveDefaultComparePair } = require('../src/integrationCompare');
    const model = makeIntegrationModel({ summary: { aheadCount: 3, dirty: true, baseRef: 'origin/main' } });

    assert.deepEqual(resolveDefaultComparePair(model), {
        refA: 'origin/main',
        refB: 'HEAD',
        useWorkingTree: false,
    });
});

test('resolveDefaultComparePair usa HEAD..working-tree cuando dirty y aheadCount === 0', () => {
    const { resolveDefaultComparePair } = require('../src/integrationCompare');
    const model = makeIntegrationModel({ summary: { aheadCount: 0, dirty: true, baseRef: 'origin/main' } });

    assert.deepEqual(resolveDefaultComparePair(model), {
        refA: 'HEAD',
        refB: 'working-tree',
        useWorkingTree: true,
    });
});

test('resolveDefaultComparePair cae a los dos refs más recientes distintos o null si no alcanzan', () => {
    const { resolveDefaultComparePair } = require('../src/integrationCompare');

    const fallbackModel = makeIntegrationModel({
        summary: { aheadCount: 0, dirty: false, baseRef: '' },
        refs: [
            { id: 'c1', label: 'aaa1111 — latest', ref: 'aaa1111000', kind: 'ticket', issueNumber: 14 },
            { id: 'c2', label: 'bbb2222 — prev', ref: 'bbb2222000', kind: 'ticket', issueNumber: 13 },
        ],
    });
    assert.deepEqual(resolveDefaultComparePair(fallbackModel), {
        refA: 'bbb2222000',
        refB: 'aaa1111000',
        useWorkingTree: false,
    });

    const dupModel = makeIntegrationModel({
        summary: { aheadCount: 0, dirty: false, baseRef: '' },
        refs: [
            { id: 'c1', label: 'only', ref: 'aaa1111000', kind: 'ticket', issueNumber: 14 },
            { id: 'c1b', label: 'dup', ref: 'aaa1111000', kind: 'ticket', issueNumber: 14 },
        ],
    });
    assert.equal(resolveDefaultComparePair(dupModel), null);
    assert.equal(resolveDefaultComparePair(null), null);
    assert.equal(resolveDefaultComparePair({ refs: [], summary: {} }), null);
});

// --- resolveCompareRequest ---

test('resolveCompareRequest resuelve sentinel working-tree, rechaza refs iguales y refs inseguras/no permitidas', () => {
    const { resolveCompareRequest } = require('../src/integrationCompare');
    const model = makeIntegrationModel();

    assert.deepEqual(resolveCompareRequest(model, { refA: 'HEAD', refB: 'working-tree' }), {
        ok: true,
        refA: 'HEAD',
        refB: 'working-tree',
        gitRefA: 'HEAD',
        gitRefB: 'HEAD',
        useWorkingTree: true,
        error: null,
    });

    assert.deepEqual(resolveCompareRequest(model, { refA: 'origin/main', refB: 'HEAD' }), {
        ok: true,
        refA: 'origin/main',
        refB: 'HEAD',
        gitRefA: 'origin/main',
        gitRefB: 'HEAD',
        useWorkingTree: false,
        error: null,
    });

    const same = resolveCompareRequest(model, { refA: 'HEAD', refB: 'HEAD' });
    assert.equal(same.ok, false);
    assert.match(same.error, /distint/i);

    const wtLeft = resolveCompareRequest(model, { refA: 'working-tree', refB: 'HEAD' });
    assert.equal(wtLeft.ok, false);
    assert.match(wtLeft.error, /working tree/i);

    const dashRef = resolveCompareRequest(model, { refA: '--exec=evil', refB: 'HEAD' });
    assert.equal(dashRef.ok, false);

    const dotsRef = resolveCompareRequest(model, { refA: 'origin/main..HEAD', refB: 'HEAD' });
    assert.equal(dotsRef.ok, false);

    const unknownRef = resolveCompareRequest(model, { refA: 'origin/nonexistent', refB: 'HEAD' });
    assert.equal(unknownRef.ok, false);
    assert.match(unknownRef.error, /no permitid/i);

    const missing = resolveCompareRequest(model, {});
    assert.equal(missing.ok, false);
});

// --- buildCompareSectionHtml ---

test('buildCompareSectionHtml renderiza selectores, totales, grupos #N y Mantenimiento/Retro, openDiff y escapa XSS', () => {
    const { buildCompareSectionHtml } = require('../src/integrationCompare');
    const model = makeIntegrationModel();
    const compareModel = makeCompareModel({
        groups: [
            {
                key: 'ticket:14',
                kind: 'ticket',
                issueNumber: 14,
                issue: { number: 14, title: '<script>xss()</script>' },
                meta: null,
                milestone: null,
                label: '#14 <script>xss()</script>',
                isRetro: false,
                commits: [
                    { sha: 'aaa1111000', shortSha: 'aaa1111', subject: 'feat: <b>compare</b> (#14)', author: 'dev', authorDate: '2026-12-30' },
                ],
            },
            {
                key: 'maintenance',
                kind: 'maintenance',
                issueNumber: null,
                issue: null,
                meta: null,
                milestone: null,
                label: 'Mantenimiento / Retro',
                isRetro: true,
                commits: [
                    { sha: 'bbb2222000', shortSha: 'bbb2222', subject: 'docs: retro notes', author: 'dev', authorDate: '2026-12-29' },
                ],
            },
        ],
        files: [
            { path: 'src/<img src=x onerror=alert(1)>.js', status: 'A', additions: 42, deletions: 0, isBinary: false },
            { path: 'assets/icon.png', status: 'M', additions: 0, deletions: 0, isBinary: true },
        ],
        totals: { files: 2, additions: 42, deletions: 0 },
    });

    const refs = [
        ...model.refs,
        { id: 'xss', label: 'bad <tag>', ref: 'ccc3333000', kind: 'maintenance', issueNumber: null },
    ];

    const html = buildCompareSectionHtml({
        compareModel,
        refs,
        refA: 'origin/main',
        refB: 'HEAD',
        useWorkingTree: false,
        error: null,
        loading: false,
    });

    // Selectors & buttons
    assert.match(html, /id="compareRefA"/);
    assert.match(html, /id="compareRefB"/);
    assert.match(html, /data-action="swapCompare"/);
    assert.match(html, /data-action="compare"/);
    assert.match(html, /value="origin\/main" selected/);
    assert.match(html, /value="HEAD" selected/);

    // Totals
    assert.match(html, /2 archivos/);
    assert.match(html, /\+42/);
    assert.match(html, /-0/);

    // Grouped commits
    assert.match(html, /data-action="openIssue"/);
    assert.match(html, /data-number="14"/);
    assert.match(html, /Mantenimiento \/ Retro/);
    assert.match(html, /aaa1111/);
    assert.match(html, /bbb2222/);

    // File list & openDiff attrs
    assert.match(html, /data-action="openDiff"/);
    assert.match(html, /data-status="A"/);
    assert.match(html, /data-ref-a="origin\/main"/);
    assert.match(html, /data-ref-b="HEAD"/);
    assert.match(html, /data-use-wt="false"/);
    assert.match(html, /\bbin\b/i);

    // XSS escaping
    assert.doesNotMatch(html, /<script>xss\(\)<\/script>/);
    assert.doesNotMatch(html, /<img src=x onerror=alert\(1\)>/);
    assert.doesNotMatch(html, /bad <tag>/);
    assert.match(html, /&lt;script&gt;xss\(\)&lt;\/script&gt;/);
    assert.match(html, /bad &lt;tag&gt;/);
});

test('buildCompareSectionHtml renderiza estados loading, error y vacío', () => {
    const { buildCompareSectionHtml } = require('../src/integrationCompare');

    const loadingHtml = buildCompareSectionHtml({ refs: [], loading: true });
    assert.match(loadingHtml, /Comparando/i);

    const errHtml = buildCompareSectionHtml({ refs: [], error: 'Error <fatal>' });
    assert.match(errHtml, /Error &lt;fatal&gt;/);
    assert.doesNotMatch(errHtml, /Error <fatal>/);

    const emptyHtml = buildCompareSectionHtml({
        compareModel: { refA: 'origin/main', refB: 'HEAD', useWorkingTree: false, groups: [], files: [], totals: { files: 0, additions: 0, deletions: 0 } },
        refs: makeIntegrationModel().refs,
        refA: 'origin/main',
        refB: 'HEAD',
        useWorkingTree: false,
    });
    assert.match(emptyHtml, /Sin cambios|No hay cambios/i);
});

// --- gitContentProvider ---

test('gitContentProvider hace roundtrip de URI virtual, bloquea path traversal y delega readFileAtRef', async () => {
    const {
        GIT_SCHEME,
        formatGitVirtualUriString,
        parseGitVirtualUriQuery,
        createGitContentProvider,
    } = require('../src/gitContentProvider');

    assert.equal(GIT_SCHEME, 'roadmap-git');

    const uriStr = formatGitVirtualUriString({
        ref: 'origin/main',
        filePath: 'extensions/roadmap/src/my file.js',
        repoRoot: '/tmp/repo with spaces',
    });
    assert.ok(uriStr.startsWith('roadmap-git:'));

    const parsedUrl = new URL(uriStr);
    const parsedQuery = parseGitVirtualUriQuery(parsedUrl.search);
    assert.deepEqual(parsedQuery, {
        ref: 'origin/main',
        filePath: 'extensions/roadmap/src/my file.js',
        repoRoot: '/tmp/repo with spaces',
    });

    assert.throws(() => formatGitVirtualUriString({
        ref: 'HEAD',
        filePath: '../../etc/passwd',
        repoRoot: '/tmp/repo',
    }));
    assert.throws(() => parseGitVirtualUriQuery('ref=HEAD&path=..%2Fsecret&root=%2Ftmp'));

    const calls = [];
    const provider = createGitContentProvider(async (args) => {
        calls.push(args);
        if (args.filePath === 'missing.js') return '';
        return 'file content v1';
    });

    const content = await provider.provideTextDocumentContent({ query: parsedUrl.search.slice(1) });
    assert.equal(content, 'file content v1');
    assert.deepEqual(calls[0], {
        cwd: '/tmp/repo with spaces',
        ref: 'origin/main',
        filePath: 'extensions/roadmap/src/my file.js',
    });

    const emptyUri = formatGitVirtualUriString({ ref: 'HEAD', filePath: 'missing.js', repoRoot: '/tmp/repo' });
    const missingContent = await provider.provideTextDocumentContent({ query: new URL(emptyUri).search.slice(1) });
    assert.equal(missingContent, '');

    // Empty sentinel returns '' without calling readFileAtRef
    const emptySentinel = await provider.provideTextDocumentContent({ query: 'empty=1&path=deleted.js' });
    assert.equal(emptySentinel, '');
    assert.equal(calls.length, 2);
});

// --- integrationPanel integration ---

test('integrationPanel incluye la sección del comparador y cables de mensajes compare/swapCompare/openDiff', () => {
    const { buildIntegrationPanelHtml } = require('../src/integrationPanel');
    const integrationModel = makeIntegrationModel();
    const compareModel = makeCompareModel();

    const html = buildIntegrationPanelHtml({
        integrationModel,
        filter: { milestone: '', issueNumber: null, onlyPending: false },
        state: {
            gitState: { isGitRepo: true, baseBranch: 'main' },
            compare: {
                refA: 'origin/main',
                refB: 'HEAD',
                useWorkingTree: false,
                model: compareModel,
                loading: false,
                error: null,
            },
        },
        nonce: 'cmp-nonce',
    });

    assert.match(html, /Comparador/i);
    assert.match(html, /id="compareRefA"/);
    assert.match(html, /id="compareRefB"/);
    assert.match(html, /data-action="swapCompare"/);
    assert.match(html, /data-action="openDiff"/);
    assert.match(html, /emitCompare\('compare'\)/);
    assert.match(html, /emitCompare\('swapCompare'\)/);
    assert.match(html, /action: 'openDiff'/);
});
