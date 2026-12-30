'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    buildRoadmapModel,
    applyCommandTemplate,
    formatRoadmapMarkdown,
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
    assert.match(out1, /- `\/notas-a-tickets` — procesar 1 nota pendiente \(#1\)/);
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
    assert.equal(md.includes('/notas-a-tickets'), false);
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
