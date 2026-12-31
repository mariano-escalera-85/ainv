'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src');
const {
    extractIssueRefs,
    classifyCommitStage,
    isMissingGitRepo,
    buildIntegrationModel,
    buildComparisonModel,
} = require('../src/integrationModel');

function makeRoadmapModel(issues, milestones = []) {
    return core.buildRoadmapModel({
        repository: { nameWithOwner: 'acme/demo', url: 'https://github.com/acme/demo' },
        milestones,
        issues,
    }, { showClosed: true });
}

function makeSampleRoadmap() {
    const ms1 = { number: 1, title: 'M1: Base', state: 'CLOSED' };
    const ms2 = { number: 2, title: 'M2: Línea de Integración', state: 'OPEN' };
    return makeRoadmapModel([
        { number: 2, title: 'Ticket #2 cualquiera', state: 'OPEN', milestone: ms1, labels: [] },
        { number: 9, title: 'Spec: Línea de Integración', state: 'OPEN', milestone: ms2, labels: [], subIssuesSummary: { total: 3, completed: 1 } },
        { number: 10, title: 'T1: Motor puro', state: 'CLOSED', parentNumber: 9, milestone: ms2, labels: [] },
        { number: 11, title: 'T2: CLI --git', state: 'OPEN', parentNumber: 9, milestone: ms2, labels: ['ready-for-agent'] },
        { number: 12, title: 'T3: Vista lateral', state: 'OPEN', parentNumber: 9, milestone: ms2, labels: [] },
        { number: 13, title: 'Mejora independiente', state: 'OPEN', milestone: ms1, labels: [] },
    ], [ms1, ms2]);
}

test('extractIssueRefs deduplica, valida contra issueMap y prioriza hoja sobre Spec padre', () => {
    const model = makeSampleRoadmap();

    // Prioriza #10 sobre Spec #9
    assert.deepEqual(
        extractIssueRefs('feat(core): T1 (#10) part of #9', model.issueMap, model.metaMap),
        [10]
    );
    // Múltiples hojas sobre Spec #9
    assert.deepEqual(
        extractIssueRefs('feat: T1 #10 y T2 #11 (refs #9)', model.issueMap, model.metaMap),
        [10, 11]
    );
    // Solo Spec #9: lo conserva
    assert.deepEqual(
        extractIssueRefs('docs(spec): actualizar alcance #9', model.issueMap, model.metaMap),
        [9]
    );
    // Ignora #999 inexistente, palabras como foo#11 y entidades HTML &#39;
    assert.deepEqual(
        extractIssueRefs('fix: foo#11 &#10; (#999) y #11 real #11', model.issueMap, model.metaMap),
        [11]
    );
    // Spec cerrada con hijo cerrado sigue priorizando hoja vía parentNumber
    const closedRoadmap = makeRoadmapModel([
        { number: 5, title: 'Spec cerrada', state: 'CLOSED', subIssuesSummary: { total: 1, completed: 1 } },
        { number: 6, title: 'Hoja cerrada', state: 'CLOSED', parentNumber: 5 },
    ]);
    assert.deepEqual(
        extractIssueRefs('chore: cierre (#5, #6)', closedRoadmap.issueMap, closedRoadmap.metaMap),
        [6]
    );
    // Sin issueMap devuelve todas las referencias detectadas deduplicadas
    assert.deepEqual(extractIssueRefs('refs #10, #12, #10'), [10, 12]);
});

test('classifyCommitStage clasifica published, local y branch', () => {
    assert.equal(classifyCommitStage({ onBaseRef: true, onHead: true, inBaseLocalOnly: false }), 'published');
    assert.equal(classifyCommitStage({ onBaseRef: false, onHead: true, inBaseLocalOnly: true }), 'local');
    assert.equal(classifyCommitStage({ onBaseRef: false, onHead: true, inBaseLocalOnly: false }), 'local');
    assert.equal(classifyCommitStage({ onBaseRef: false, onHead: false, inBaseLocalOnly: false }), 'branch');
});

test('buildIntegrationModel degrada limpiamente sin repositorio Git', () => {
    const model = buildIntegrationModel({ gitState: { isGitRepo: false }, roadmapModel: makeSampleRoadmap() });
    assert.equal(model.stages.length, 0);
    assert.equal(model.refs.length, 0);
    assert.equal(model.summary.totalCommits, 0);
    assert.equal(model.summary.dirty, false);
    assert.deepEqual(model.summary.pendingShipTickets, []);
});

test('buildIntegrationModel cubre flujo directo en rama base con working tree y Mantenimiento / Retro', () => {
    const roadmapModel = makeSampleRoadmap();
    const gitState = {
        isGitRepo: true,
        repoRoot: '/repo',
        currentBranch: 'main',
        isDetached: false,
        baseBranch: 'main',
        baseRef: 'origin/main',
        hasRemoteBase: true,
        aheadCount: 3,
        behindCount: 0,
        branches: [
            { name: 'main', fullName: 'main', isRemote: false, isCurrent: true, isBase: true },
            { name: 'main', fullName: 'origin/main', isRemote: true, isCurrent: false, isBase: true },
        ],
        workingTree: {
            dirty: true,
            staged: [],
            unstaged: [{ status: 'M', path: 'src/cli.js' }],
            untracked: [{ status: '?', path: 'test/cli.test.js' }],
            totalCount: 2,
        },
        commits: [
            {
                sha: 'aaa1111111', shortSha: 'aaa1111', parents: ['bbb2222222'],
                author: 'Dev', authorDate: '2026-12-31T10:00:00Z',
                subject: 'feat(cli): add --git flag (#11)', body: 'Part of #9',
                refs: 'HEAD -> main', decorations: ['HEAD -> main'],
                onBaseRef: false, onHead: true, inBaseLocalOnly: true,
            },
            {
                sha: 'bbb2222222', shortSha: 'bbb2222', parents: ['ccc3333333'],
                author: 'Dev', authorDate: '2026-12-31T09:50:00Z',
                subject: 'test(cli): cover --git output (#11)', body: '',
                refs: '', decorations: [],
                onBaseRef: false, onHead: true, inBaseLocalOnly: true,
            },
            {
                sha: 'ccc3333333', shortSha: 'ccc3333', parents: ['ddd4444444'],
                author: 'Dev', authorDate: '2026-12-31T09:40:00Z',
                subject: 'chore(retro): tighten guards', body: '',
                refs: '', decorations: [],
                onBaseRef: false, onHead: true, inBaseLocalOnly: true,
            },
            {
                sha: 'ddd4444444', shortSha: 'ddd4444', parents: ['eee5555555'],
                author: 'Dev', authorDate: '2026-12-31T09:00:00Z',
                subject: 'feat(core): motor puro (#10)', body: 'Part of #9',
                refs: 'origin/main', decorations: ['origin/main'],
                onBaseRef: true, onHead: true, inBaseLocalOnly: false,
            },
            {
                sha: 'eee5555555', shortSha: 'eee5555', parents: [],
                author: 'Dev', authorDate: '2026-12-30T10:00:00Z',
                subject: 'feat: cierre base (#13)', body: '',
                refs: '', decorations: [],
                onBaseRef: true, onHead: true, inBaseLocalOnly: false,
            },
        ],
        maxCommits: 100,
        truncated: false,
    };

    const integration = buildIntegrationModel({ gitState, roadmapModel });

    // Etapa 0: working tree
    assert.equal(integration.stages[0].stageKind, 'working-tree');
    assert.equal(integration.stages[0].integrationStage, 'in-work');

    // Etapa 1: dos commits consecutivos de #11 agrupados en un solo bloque local
    assert.equal(integration.stages[1].stageKind, 'ticket');
    assert.equal(integration.stages[1].integrationStage, 'local');
    assert.equal(integration.stages[1].issueNumber, 11);
    assert.equal(integration.stages[1].commits.length, 2);

    // Etapa 2: Mantenimiento / Retro
    assert.equal(integration.stages[2].stageKind, 'maintenance');
    assert.equal(integration.stages[2].isRetro, true);
    assert.equal(integration.stages[2].integrationStage, 'local');
    assert.match(integration.stages[2].label, /Mantenimiento \/ Retro/);

    // Etapa 3: #10 publicado
    assert.equal(integration.stages[3].stageKind, 'ticket');
    assert.equal(integration.stages[3].integrationStage, 'published');
    assert.equal(integration.stages[3].issueNumber, 10);

    // Marcador de Milestone cerrado (M1: Base) antes del commit publicado #13
    const msMarker = integration.stages.find((s) => s.stageKind === 'milestone-marker');
    assert.ok(msMarker);
    assert.equal(msMarker.milestone.number, 1);

    // Resumen
    assert.equal(integration.summary.dirty, true);
    assert.equal(integration.summary.workingTreeCount, 2);
    assert.equal(integration.summary.pendingCommitCount, 3);
    assert.equal(integration.summary.pendingShipTickets.length, 1);
    assert.equal(integration.summary.pendingShipTickets[0].issueNumber, 11);
    assert.equal(integration.summary.pendingShipTickets[0].commitCount, 2);
    assert.ok(integration.summary.recentIntegrated.some((item) => item.issueNumber === 10));

    // Refs seleccionables para comparación
    const refIds = integration.refs.map((r) => r.id);
    assert.ok(refIds.includes('working-tree'));
    assert.ok(refIds.includes('head'));
    assert.ok(refIds.includes('base'));
});

test('buildIntegrationModel usa respaldo por nombre de rama sin falsos positivos y separa ramas feature', () => {
    const roadmapModel = makeSampleRoadmap();
    const gitState = {
        isGitRepo: true,
        repoRoot: '/repo',
        currentBranch: 'feat/fase-2-t10',
        isDetached: false,
        baseBranch: 'main',
        baseRef: 'origin/main',
        hasRemoteBase: true,
        aheadCount: 1,
        behindCount: 0,
        branches: [],
        workingTree: { dirty: false, staged: [], unstaged: [], untracked: [], totalCount: 0 },
        commits: [
            {
                sha: '1111111111', shortSha: '1111111', parents: ['3333333333'],
                author: 'Dev', authorDate: '2026-12-31T11:00:00Z',
                subject: 'wip: avance sin mención explícita', body: '',
                refs: 'HEAD -> feat/fase-2-t10', decorations: ['HEAD -> feat/fase-2-t10'],
                onBaseRef: false, onHead: true, inBaseLocalOnly: true,
            },
            {
                sha: '2222222222', shortSha: '2222222', parents: ['3333333333'],
                author: 'Dev', authorDate: '2026-12-31T10:30:00Z',
                subject: 'feat: otro avance', body: '',
                refs: 'feat/12-vista-lateral', decorations: ['feat/12-vista-lateral'],
                onBaseRef: false, onHead: false, inBaseLocalOnly: false,
            },
            {
                sha: '2222222223', shortSha: '2222223', parents: ['3333333333'],
                author: 'Dev', authorDate: '2026-12-31T10:15:00Z',
                subject: 'chore: ajuste sin ticket', body: '',
                refs: 'feat/fase-2-demo', decorations: ['feat/fase-2-demo'],
                onBaseRef: false, onHead: false, inBaseLocalOnly: false,
            },
            {
                sha: '4444444444', shortSha: '4444444', parents: ['3333333333', '5555555555'],
                author: 'Dev', authorDate: '2026-12-31T10:10:00Z',
                subject: 'Merge branch feat/13-fix', body: '',
                refs: 'origin/main', decorations: ['origin/main'],
                onBaseRef: true, onHead: true, inBaseLocalOnly: false,
            },
            {
                sha: '3333333333', shortSha: '3333333', parents: [],
                author: 'Dev', authorDate: '2026-12-31T09:00:00Z',
                subject: 'chore: init', body: '',
                refs: '', decorations: [],
                onBaseRef: true, onHead: true, inBaseLocalOnly: false,
            },
        ],
        maxCommits: 100,
        truncated: false,
    };

    const integration = buildIntegrationModel({ gitState, roadmapModel });

    // Respaldo de rama feat/fase-2-t10 -> #10 (local)
    assert.equal(integration.stages[0].stageKind, 'ticket');
    assert.equal(integration.stages[0].issueNumber, 10);
    assert.equal(integration.stages[0].integrationStage, 'local');
    assert.equal(integration.stages[0].branchName, 'feat/fase-2-t10');

    // Respaldo de rama feat/12-vista-lateral -> #12 (branch)
    assert.equal(integration.stages[1].stageKind, 'ticket');
    assert.equal(integration.stages[1].issueNumber, 12);
    assert.equal(integration.stages[1].integrationStage, 'branch');

    // Rama feat/fase-2-demo NO debe correlacionarse con #2 -> Mantenimiento / Retro
    assert.equal(integration.stages[2].stageKind, 'maintenance');
    assert.equal(integration.stages[2].issueNumber, null);
    assert.equal(integration.stages[2].integrationStage, 'branch');

    // Merge commit mantiene stageKind: 'merge'
    assert.equal(integration.stages[3].stageKind, 'merge');
    assert.equal(integration.stages[3].integrationStage, 'published');
});

test('buildComparisonModel agrupa commits intermedios por #N y Mantenimiento / Retro con totales', () => {
    const roadmapModel = makeSampleRoadmap();
    const diffResult = {
        refA: 'origin/main',
        refB: 'HEAD',
        useWorkingTree: false,
        commits: [
            { sha: 'a1', shortSha: 'a1', parents: [], author: 'D', authorDate: '', subject: 'feat: part A (#11)', body: 'Part of #9', refs: '', decorations: [] },
            { sha: 'a2', shortSha: 'a2', parents: [], author: 'D', authorDate: '', subject: 'chore(retro): notes', body: '', refs: '', decorations: [] },
            { sha: 'a3', shortSha: 'a3', parents: [], author: 'D', authorDate: '', subject: 'test: part B (#11)', body: '', refs: '', decorations: [] },
        ],
        files: [
            { path: 'src/cli.js', status: 'M', additions: 15, deletions: 3, isBinary: false },
            { path: 'test/cli.test.js', status: 'A', additions: 40, deletions: 0, isBinary: false },
        ],
        totals: { files: 2, additions: 55, deletions: 3 },
    };

    const cmp = buildComparisonModel({ diffResult, roadmapModel });
    assert.equal(cmp.refA, 'origin/main');
    assert.equal(cmp.refB, 'HEAD');
    assert.equal(cmp.useWorkingTree, false);
    assert.equal(cmp.groups.length, 2);

    const g11 = cmp.groups.find((g) => g.issueNumber === 11);
    assert.ok(g11);
    assert.equal(g11.kind, 'ticket');
    assert.equal(g11.commits.length, 2);

    const gMaint = cmp.groups.find((g) => g.kind === 'maintenance');
    assert.ok(gMaint);
    assert.equal(gMaint.isRetro, true);
    assert.equal(gMaint.commits.length, 1);

    assert.deepEqual(cmp.totals, { files: 2, additions: 55, deletions: 3 });
    assert.equal(cmp.files.length, 2);
});

test('isMissingGitRepo detecta ausencia o estado vacío de repositorio Git', () => {
    assert.equal(isMissingGitRepo(null), true);
    assert.equal(isMissingGitRepo({}), true);
    assert.equal(isMissingGitRepo({
        summary: { currentBranch: '', baseRef: '', dirty: false, totalCommits: 0 },
    }), true);
    assert.equal(isMissingGitRepo({
        summary: { currentBranch: 'main', baseRef: '', dirty: false, totalCommits: 0 },
    }), false);
    assert.equal(isMissingGitRepo({
        summary: { currentBranch: '', baseRef: 'origin/main', dirty: false, totalCommits: 0 },
    }), false);
    assert.equal(isMissingGitRepo({
        summary: { currentBranch: '', baseRef: '', dirty: true, totalCommits: 0 },
    }), false);
    assert.equal(isMissingGitRepo({
        summary: { currentBranch: '', baseRef: '', dirty: false, totalCommits: 1 },
    }), false);
});

test('buildIntegrationModel propaga branchName y respaldo #N en commits anteriores de ramas feature no-HEAD', () => {
    const roadmapModel = makeSampleRoadmap();
    const gitState = {
        isGitRepo: true,
        repoRoot: '/repo',
        currentBranch: 'main',
        isDetached: false,
        baseBranch: 'main',
        baseRef: 'origin/main',
        hasRemoteBase: true,
        aheadCount: 1,
        behindCount: 0,
        branches: [
            { name: 'main', fullName: 'main', isRemote: false, isCurrent: true, isBase: true, tipSha: 'm_local' },
            { name: 'main', fullName: 'origin/main', isRemote: true, isCurrent: false, isBase: true, tipSha: 'm_base' },
            { name: 'feat/12-vista-lateral', fullName: 'feat/12-vista-lateral', isRemote: false, isCurrent: false, isBase: false, tipSha: 'f_tip' },
        ],
        workingTree: { dirty: false, staged: [], unstaged: [], untracked: [], totalCount: 0 },
        commits: [
            {
                sha: 'f_tip', shortSha: 'f_tip', parents: ['f_mid'],
                author: 'Dev', authorDate: '2026-12-31T12:00:00Z',
                subject: 'feat: cierre de vista lateral', body: '',
                refs: 'feat/12-vista-lateral', decorations: ['feat/12-vista-lateral'],
                onBaseRef: false, onHead: false, inBaseLocalOnly: false,
            },
            {
                sha: 'f_mid', shortSha: 'f_mid', parents: ['m_local'],
                author: 'Dev', authorDate: '2026-12-31T11:30:00Z',
                subject: 'refactor: helper interno sin numero', body: '',
                refs: '', decorations: [],
                onBaseRef: false, onHead: false, inBaseLocalOnly: false,
            },
            {
                sha: 'm_local', shortSha: 'm_local', parents: ['m_base'],
                author: 'Dev', authorDate: '2026-12-31T11:00:00Z',
                subject: 'chore: commit local en main', body: '',
                refs: 'HEAD -> main', decorations: ['HEAD -> main'],
                onBaseRef: false, onHead: true, inBaseLocalOnly: true,
            },
            {
                sha: 'm_base', shortSha: 'm_base', parents: [],
                author: 'Dev', authorDate: '2026-12-31T10:00:00Z',
                subject: 'chore: init', body: '',
                refs: 'origin/main', decorations: ['origin/main'],
                onBaseRef: true, onHead: true, inBaseLocalOnly: false,
            },
        ],
        maxCommits: 100,
        truncated: false,
    };

    const integration = buildIntegrationModel({ gitState, roadmapModel });

    // Ambos commits de feat/12-vista-lateral heredan branchName y respaldo #12, agrupándose en una sola etapa branch.
    const branchStage = integration.stages.find((s) => s.branchName === 'feat/12-vista-lateral');
    assert.ok(branchStage);
    assert.equal(branchStage.stageKind, 'ticket');
    assert.equal(branchStage.issueNumber, 12);
    assert.equal(branchStage.integrationStage, 'branch');
    assert.equal(branchStage.commits.length, 2);
    assert.equal(branchStage.commits[0].branchName, 'feat/12-vista-lateral');
    assert.equal(branchStage.commits[1].branchName, 'feat/12-vista-lateral');
    assert.equal(branchStage.commits[1].issueNumber, 12);

    // El commit local en main (onHead: true) NO debe heredar la rama no-HEAD.
    const localMainStage = integration.stages.find((s) => s.headSha === 'm_local');
    assert.ok(localMainStage);
    assert.equal(localMainStage.integrationStage, 'local');
    assert.equal(localMainStage.branchName, null);
    assert.equal(localMainStage.issueNumber, null);

    // El commit base (onBaseRef: true) tampoco debe heredar la rama feature.
    const baseStage = integration.stages.find((s) => s.headSha === 'm_base');
    assert.ok(baseStage);
    assert.equal(baseStage.integrationStage, 'published');
    assert.equal(baseStage.branchName, 'main');
});

test('buildIntegrationModel conserva refs para más de 30 etapas cargadas sin truncar en 30', () => {
    const roadmapModel = makeSampleRoadmap();
    const commits = [];
    const total = 40;
    for (let i = total; i >= 1; i -= 1) {
        const sha = `sha${String(i).padStart(4, '0')}000`;
        const parent = i > 1 ? [`sha${String(i - 1).padStart(4, '0')}000`] : [];
        // Alternar #10 y #11 para evitar que se agrupen en menos de 40 etapas.
        const num = i % 2 === 0 ? 10 : 11;
        commits.push({
            sha,
            shortSha: sha.slice(0, 7),
            parents: parent,
            author: 'Dev',
            authorDate: `2026-12-31T10:${String(i).padStart(2, '0')}:00Z`,
            subject: `feat: step ${i} (#${num})`,
            body: '',
            refs: i === total ? 'HEAD -> main, origin/main' : '',
            decorations: i === total ? ['HEAD -> main', 'origin/main'] : [],
            onBaseRef: true,
            onHead: true,
            inBaseLocalOnly: false,
        });
    }

    const integration = buildIntegrationModel({
        gitState: {
            isGitRepo: true,
            repoRoot: '/repo',
            currentBranch: 'main',
            isDetached: false,
            baseBranch: 'main',
            baseRef: 'origin/main',
            hasRemoteBase: true,
            aheadCount: 0,
            behindCount: 0,
            branches: [],
            workingTree: { dirty: false, staged: [], unstaged: [], untracked: [], totalCount: 0 },
            commits,
            maxCommits: 100,
            truncated: false,
        },
        roadmapModel,
    });

    assert.equal(integration.stages.length, total);
    const stageRefs = integration.refs.filter((r) => r.id.startsWith('commit:'));
    assert.equal(stageRefs.length, total);
});

test('src/index.js re-exporta gitReadClient e integrationModel', () => {
    assert.equal(typeof core.runGit, 'function');
    assert.equal(typeof core.validateRef, 'function');
    assert.equal(typeof core.detectBaseBranch, 'function');
    assert.equal(typeof core.readGitState, 'function');
    assert.equal(typeof core.readGitDiffBetween, 'function');
    assert.equal(typeof core.readGitFileAtRef, 'function');
    assert.equal(typeof core.extractIssueRefs, 'function');
    assert.equal(typeof core.classifyCommitStage, 'function');
    assert.equal(typeof core.isMissingGitRepo, 'function');
    assert.equal(typeof core.buildIntegrationModel, 'function');
    assert.equal(typeof core.buildComparisonModel, 'function');
});
