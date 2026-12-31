'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    buildRoadmapModel,
    buildIntegrationModel,
    applyCommandTemplate,
    formatRoadmapMarkdown,
    formatIntegrationMarkdown,
} = require('../src');

test('applyCommandTemplate sustituye placeholders y usa fallback si la plantilla está vacía', () => {
    const issue = {
        number: 42,
        title: 'Agregar parser',
        url: 'https://github.com/acme/demo/issues/42',
    };

    assert.equal(
        applyCommandTemplate('/implement #{number}', issue),
        '/implement #42'
    );
    assert.equal(
        applyCommandTemplate('  /review #{number} "{title}" ({url})  ', issue),
        '/review #42 "Agregar parser" (https://github.com/acme/demo/issues/42)'
    );
    assert.equal(
        applyCommandTemplate('   ', issue, '/custom #{number}'),
        '/custom #42'
    );
    assert.equal(
        applyCommandTemplate(null, issue),
        '/implement #42'
    );
});

test('formatRoadmapMarkdown renderiza todas las secciones, escapa tablas y es determinista', () => {
    const data = {
        repository: { nameWithOwner: 'acme/demo' },
        fetchedAt: '2026-12-29T12:34:56.789Z',
        milestones: [
            { number: 1, title: '01 · Núcleo | Base', state: 'OPEN' },
            { number: 2, title: '02 · Interfaz', state: 'OPEN' },
        ],
        issues: [
            {
                number: 10,
                title: 'Spec base',
                state: 'OPEN',
                milestone: { number: 1, title: '01 · Núcleo | Base' },
                labels: [{ name: 'spec' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '',
            },
            {
                number: 11,
                title: 'Completado previo',
                state: 'CLOSED',
                stateReason: 'COMPLETED',
                milestone: { number: 1, title: '01 · Núcleo | Base' },
                labels: [],
                parentNumber: 10,
                blockedBy: [],
                blocking: [],
                body: '',
            },
            {
                number: 12,
                title: 'Implementar núcleo',
                state: 'OPEN',
                milestone: { number: 1, title: '01 · Núcleo | Base' },
                labels: [{ name: 'ready-for-agent' }],
                parentNumber: 10,
                blockedBy: [{ number: 11, state: 'CLOSED' }],
                blocking: [{ number: 13, state: 'OPEN' }],
                body: '- [x] Paso 1\n- [ ] Paso 2',
            },
            {
                number: 15,
                title: 'Trabajando en parser',
                state: 'OPEN',
                milestone: { number: 1, title: '01 · Núcleo | Base' },
                labels: [{ name: 'in-progress' }],
                parentNumber: 10,
                blockedBy: [],
                blocking: [],
                body: '',
            },
            {
                number: 20,
                title: 'Definir API pública',
                state: 'OPEN',
                milestone: { number: 2, title: '02 · Interfaz' },
                labels: [{ name: 'ready-for-human' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [
                    { number: 13, state: 'OPEN' },
                    { number: 14, state: 'OPEN' },
                ],
                body: '',
            },
            {
                number: 21,
                title: 'Revisar reporte ambiguo',
                state: 'OPEN',
                milestone: null,
                labels: [{ name: 'needs-triage' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '',
            },
            {
                number: 1,
                title: 'Notas de revisión: Sesión',
                state: 'OPEN',
                milestone: null,
                labels: [{ name: 'nota-revision' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '- [ ] [N-01] Pendiente\n- [x] [N-02] Procesada',
            },
        ],
    };

    const model = buildRoadmapModel(data, { showClosed: false, searchText: '' });
    const out1 = formatRoadmapMarkdown(model);
    const out2 = formatRoadmapMarkdown(model);

    assert.equal(out1, out2);
    assert.equal(out1.includes('2026-12-29T12:34:56.789Z'), false);

    assert.match(out1, /^# Roadmap · acme\/demo/m);
    assert.match(
        out1,
        /\*\*Resumen:\*\* 6 abiertos \(1\/7 cerrados\) · 1 listo · 1 en progreso · 1 puerta humana · 1 por clasificar · 1 nota pendiente/
    );

    assert.match(out1, /## Frontera Activa/);
    assert.match(out1, /- \*\*#12\*\* Implementar núcleo — 01 · Núcleo \| Base · `ready-for-agent` · 1\/2 tareas · desbloquea #13/);

    assert.match(out1, /## En Progreso/);
    assert.match(out1, /- \*\*#15\*\* Trabajando en parser — 01 · Núcleo \| Base/);

    assert.match(out1, /## Puertas Humanas/);
    assert.match(out1, /- \*\*#20\*\* Definir API pública — desbloquea #13, #14 · 02 · Interfaz/);

    assert.match(out1, /## Por Clasificar \(Triage\)/);
    assert.match(out1, /- \*\*#21\*\* Revisar reporte ambiguo/);

    assert.match(out1, /## Bandejas de Notas/);
    assert.match(out1, /- \*\*#1\*\* Notas de revisión: Sesión — 1 pendiente \(1\/2\)/);

    assert.match(out1, /## Progreso por Milestone/);
    assert.match(out1, /\| 01 · Núcleo \\\| Base \| 1\/4 \(25%\) \| 1 \| 0 \|/);
    assert.match(out1, /\| 02 · Interfaz \| 0\/1 \(0%\) \| 0 \| 0 \|/);

    assert.match(out1, /## Próximos comandos sugeridos/);
    assert.match(out1, /- `\/implement #12` — Implementar núcleo/);
    assert.match(out1, /- `\/grill-with-docs #20` — Definir API pública \(desbloquea #13, #14\)/);
    assert.match(out1, /- `\/tickets-from-notes` — procesar 1 nota pendiente \(#1\)/);
    assert.match(out1, /- `\/triage #21` — Revisar reporte ambiguo/);
});

test('formatRoadmapMarkdown maneja secciones vacías, filtro activo, bandeja sin pendientes y plantillas custom', () => {
    const data = {
        repository: { nameWithOwner: 'acme/empty' },
        milestones: [],
        issues: [
            {
                number: 7,
                title: 'Bandeja vacía de pendientes',
                state: 'OPEN',
                milestone: null,
                labels: [{ name: 'nota-revision' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '- [x] [N-01] Todo listo',
            },
        ],
    };

    const options = {
        searchText: 'Bandeja',
        notesToTicketsCommandTemplate: '/elevar-notas',
    };
    const model = buildRoadmapModel(data, options);
    const md = formatRoadmapMarkdown(model, options);

    assert.match(md, /\*\*Filtro:\*\* `Bandeja`/);
    assert.match(md, /## Frontera Activa\n- _\(Sin tickets listos en la Frontera Activa\)_/);
    assert.match(md, /## En Progreso\n- _\(Ninguno\)_/);
    assert.match(md, /## Puertas Humanas\n- _\(Ninguna\)_/);
    assert.equal(md.includes('## Por Clasificar (Triage)'), false);
    assert.match(md, /- \*\*#7\*\* Bandeja vacía de pendientes — 0 pendientes \(1\/1\)/);
    assert.match(md, /## Progreso por Milestone\n- _\(Sin milestones activos\)_/);
    assert.equal(md.includes('/tickets-from-notes'), false);
    assert.equal(md.includes('/elevar-notas'), false);
    assert.match(md, /## Próximos comandos sugeridos\n- _\(Sin comandos sugeridos por ahora\)_/);

    const customData = {
        repository: { nameWithOwner: 'acme/custom' },
        milestones: [],
        issues: [
            {
                number: 9,
                title: 'Listo custom',
                state: 'OPEN',
                milestone: null,
                labels: [{ name: 'agent-ok' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '',
            },
            {
                number: 8,
                title: 'Bandeja con nota',
                state: 'OPEN',
                milestone: null,
                labels: [{ name: 'notas-custom' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '- [ ] [N-01] Revisar',
            },
        ],
    };
    const customOptions = {
        readyForAgentLabel: 'agent-ok',
        reviewNotesLabel: 'notas-custom',
        implementCommandTemplate: '/run-task #{number}',
        notesToTicketsCommandTemplate: '/elevar-notas',
    };
    const customModel = buildRoadmapModel(customData, customOptions);
    const customMd = formatRoadmapMarkdown(customModel, customOptions);

    assert.match(customMd, /- \*\*#9\*\* Listo custom — `agent-ok`/);
    assert.match(customMd, /- `\/run-task #9` — Listo custom/);
    assert.match(customMd, /- `\/elevar-notas` — procesar 1 nota pendiente \(#8\)/);
});

test('formatRoadmapMarkdown incluye sección Cerrados solo cuando showClosed es true', () => {
    const data = {
        repository: { nameWithOwner: 'acme/closed-check' },
        milestones: [{ number: 1, title: '01 · Base', state: 'CLOSED' }],
        issues: [
            {
                number: 3,
                title: 'Ticket completado',
                state: 'CLOSED',
                stateReason: 'COMPLETED',
                milestone: { number: 1, title: '01 · Base' },
                labels: [],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '',
            },
            {
                number: 4,
                title: 'Ticket absorbido',
                state: 'CLOSED',
                stateReason: 'NOT_PLANNED',
                milestone: null,
                labels: [],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '',
            },
            {
                number: 1,
                title: 'Bandeja cerrada',
                state: 'CLOSED',
                stateReason: 'COMPLETED',
                milestone: null,
                labels: [{ name: 'nota-revision' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '',
            },
        ],
    };

    const hiddenModel = buildRoadmapModel(data, { showClosed: false, searchText: '' });
    const hiddenMd = formatRoadmapMarkdown(hiddenModel, { showClosed: false, searchText: '' });
    assert.equal(hiddenMd.includes('## Cerrados'), false);

    const shownModel = buildRoadmapModel(data, { showClosed: true, searchText: '' });
    const shownMd = formatRoadmapMarkdown(shownModel, { showClosed: true, searchText: '' });
    assert.match(shownMd, /## Cerrados/);
    assert.match(shownMd, /- \*\*#3\*\* Ticket completado — 01 · Base · Completado/);
    assert.match(shownMd, /- \*\*#4\*\* Ticket absorbido — Cerrado \(no planeado\)/);
    assert.equal(shownMd.includes('Bandeja cerrada'), false);

    const filteredModel = buildRoadmapModel(data, { showClosed: true, searchText: '#3' });
    const filteredMd = formatRoadmapMarkdown(filteredModel, { showClosed: true, searchText: '#3' });
    assert.match(filteredMd, /- \*\*#3\*\* Ticket completado — 01 · Base · Completado/);
    assert.equal(filteredMd.includes('#4'), false);
});

test('formatIntegrationMarkdown renderiza rama, ahead/behind, working tree, pendientes por #N y recientes de forma determinista', () => {
    const roadmapModel = buildRoadmapModel({
        repository: { nameWithOwner: 'acme/demo' },
        milestones: [
            { number: 1, title: '01 · Base', state: 'CLOSED' },
            { number: 2, title: '02 · Línea', state: 'OPEN' },
        ],
        issues: [
            {
                number: 10,
                title: 'Núcleo Git',
                state: 'CLOSED',
                stateReason: 'COMPLETED',
                milestone: { number: 1, title: '01 · Base', state: 'CLOSED' },
                labels: [],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '',
            },
            {
                number: 11,
                title: 'Flag --git en CLI',
                state: 'OPEN',
                milestone: { number: 2, title: '02 · Línea' },
                labels: [{ name: 'in-progress' }],
                parentNumber: null,
                blockedBy: [],
                blocking: [],
                body: '',
            },
        ],
    });

    const gitState = {
        isGitRepo: true,
        repoRoot: '/tmp/demo',
        currentBranch: 'feat/t11',
        isDetached: false,
        baseBranch: 'main',
        baseRef: 'origin/main',
        hasRemoteBase: true,
        aheadCount: 2,
        behindCount: 1,
        branches: [],
        workingTree: {
            dirty: true,
            staged: [{ status: 'M', path: 'src/cli.js' }],
            unstaged: [{ status: 'M', path: 'src/markdownFormatter.js' }],
            untracked: [{ status: '?', path: 'test/extra.test.js' }],
            totalCount: 3,
        },
        commits: [
            {
                sha: 'aaaaaaa111111111111111111111111111111111',
                shortSha: 'aaaaaaa',
                parents: ['bbbbbbb111111111111111111111111111111111'],
                author: 'Dev',
                authorDate: '2026-12-30T10:20:30Z',
                subject: 'feat(cli): add --git flag (#11)',
                body: '',
                refs: 'HEAD -> feat/t11',
                decorations: ['HEAD -> feat/t11'],
                onBaseRef: false,
                onHead: true,
                inBaseLocalOnly: true,
            },
            {
                sha: 'bbbbbbb111111111111111111111111111111111',
                shortSha: 'bbbbbbb',
                parents: ['ccccccc111111111111111111111111111111111'],
                author: 'Dev',
                authorDate: '2026-12-29T09:00:00Z',
                subject: 'test(cli): cover --git output (#11)',
                body: '',
                refs: '',
                decorations: [],
                onBaseRef: false,
                onHead: true,
                inBaseLocalOnly: true,
            },
            {
                sha: 'ccccccc111111111111111111111111111111111',
                shortSha: 'ccccccc',
                parents: ['ddddddd111111111111111111111111111111111'],
                author: 'Dev',
                authorDate: '2026-12-28T08:00:00Z',
                subject: 'feat(core): add git reader (#10)',
                body: '',
                refs: 'origin/main',
                decorations: ['origin/main'],
                onBaseRef: true,
                onHead: true,
                inBaseLocalOnly: false,
            },
            {
                sha: 'ddddddd111111111111111111111111111111111',
                shortSha: 'ddddddd',
                parents: [],
                author: 'Dev',
                authorDate: '2026-12-27T07:00:00Z',
                subject: 'chore: retro ajustes menores',
                body: '',
                refs: '',
                decorations: [],
                onBaseRef: true,
                onHead: true,
                inBaseLocalOnly: false,
            },
        ],
        maxCommits: 100,
        truncated: false,
    };

    const integrationModel = buildIntegrationModel({ gitState, roadmapModel });
    const out1 = formatIntegrationMarkdown(integrationModel);
    const out2 = formatIntegrationMarkdown(integrationModel);

    assert.equal(out1, out2);
    assert.equal(out1.includes('2026-12-30T10:20:30Z'), false);
    assert.equal(out1.includes('2026-12-29T09:00:00Z'), false);

    assert.match(out1, /^## Línea de Integración$/m);
    assert.match(out1, /\*\*Rama:\*\* `feat\/t11` vs `origin\/main` · 2 adelante · 1 atrás/);
    assert.match(out1, /### Working tree/);
    assert.match(out1, /3 archivos modificados/);
    assert.match(out1, /1 staged, 1 unstaged, 1 untracked/);
    assert.match(out1, /### Pendientes de \/ship/);
    assert.match(out1, /- \*\*#11\*\* Flag --git en CLI — 02 · Línea · `feat\/t11` · 2 commits/);
    assert.match(out1, /### Últimos hitos integrados/);
    assert.match(out1, /- \*\*Milestone: 01 · Base\*\* — Cerrado/);
    assert.match(out1, /- \*\*#10\*\* Núcleo Git — 01 · Base · 1 commit · `ccccccc`/);
    assert.match(out1, /- Mantenimiento \/ Retro — 1 commit · `ddddddd`/);
});

test('formatIntegrationMarkdown maneja repo limpio sin pendientes, ventana truncada, commits sin #N y base local', () => {
    const cleanModel = buildIntegrationModel({
        gitState: {
            isGitRepo: true,
            repoRoot: '/tmp/clean',
            currentBranch: 'main',
            isDetached: false,
            baseBranch: 'main',
            baseRef: 'main',
            hasRemoteBase: false,
            aheadCount: 0,
            behindCount: 0,
            branches: [],
            workingTree: {
                dirty: false,
                staged: [],
                unstaged: [],
                untracked: [],
                totalCount: 0,
            },
            commits: [
                {
                    sha: 'eeeeeee111111111111111111111111111111111',
                    shortSha: 'eeeeeee',
                    parents: [],
                    author: 'Dev',
                    authorDate: '2026-12-26T00:00:00Z',
                    subject: 'chore: ajuste local',
                    body: '',
                    refs: 'HEAD -> feat/local',
                    decorations: ['HEAD -> feat/local'],
                    onBaseRef: false,
                    onHead: true,
                    inBaseLocalOnly: true,
                },
            ],
            maxCommits: 50,
            truncated: true,
        },
        roadmapModel: null,
    });

    const md = formatIntegrationMarkdown(cleanModel);
    assert.match(md, /\*\*Rama:\*\* `main` vs `main` \(base local\) · 0 adelante · 0 atrás · ventana: últimos 50 commits/);
    assert.equal(md.includes('### Working tree'), false);
    assert.match(md, /### Pendientes de \/ship\n- _\(Ninguno\)_ · 1 commit sin #N/);
    assert.match(md, /### Últimos hitos integrados\n- _\(Ninguno\)_/);

    const pureCleanModel = buildIntegrationModel({
        gitState: {
            isGitRepo: true,
            repoRoot: '/tmp/pure',
            currentBranch: 'main',
            isDetached: false,
            baseBranch: 'main',
            baseRef: 'origin/main',
            hasRemoteBase: true,
            aheadCount: 0,
            behindCount: 0,
            branches: [],
            workingTree: {
                dirty: false,
                staged: [],
                unstaged: [],
                untracked: [],
                totalCount: 0,
            },
            commits: [],
            maxCommits: 100,
            truncated: false,
        },
        roadmapModel: null,
    });
    const pureMd = formatIntegrationMarkdown(pureCleanModel);
    assert.match(pureMd, /### Pendientes de \/ship\n- _\(Ninguno\)_/);
    assert.equal(pureMd.includes('commit sin #N'), false);
});

test('formatIntegrationMarkdown degrada limpiamente en no-git y en error de lectura', () => {
    const emptyModel = buildIntegrationModel({ gitState: { isGitRepo: false } });
    const nonGitMd = formatIntegrationMarkdown(emptyModel);
    assert.match(nonGitMd, /^## Línea de Integración$/m);
    assert.match(nonGitMd, /no es un repositorio Git/i);

    const errMd = formatIntegrationMarkdown(null, { error: 'No se encontró el CLI "git" en el PATH.' });
    assert.match(errMd, /^## Línea de Integración$/m);
    assert.match(errMd, /No se encontró el CLI "git" en el PATH\./);
});
