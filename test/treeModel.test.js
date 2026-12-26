'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseChecklist, classifyIssue, buildRoadmapModel } = require('../src/treeModel');

test('parseChecklist extrae items ignorando bloques de código', () => {
    const body = [
        '## Checklist',
        '- [ ] T1 Descubrimiento',
        '- [x] T2 Modelo delgado',
        '```markdown',
        '- [ ] esto no es checklist real',
        '```',
        '  * [X] T3 Estrategia',
    ].join('\n');

    const items = parseChecklist(body);
    assert.equal(items.length, 3);
    assert.deepEqual(
        items.map((i) => ({ text: i.text, checked: i.checked, lineIndex: i.lineIndex })),
        [
            { text: 'T1 Descubrimiento', checked: false, lineIndex: 1 },
            { text: 'T2 Modelo delgado', checked: true, lineIndex: 2 },
            { text: 'T3 Estrategia', checked: true, lineIndex: 6 },
        ]
    );
});

test('classifyIssue distingue frontera, bloqueado, puerta humana, contenedor y cerrados', () => {
    const closedDone = { number: 1, state: 'CLOSED', stateReason: 'COMPLETED', labels: [] };
    const closedAbs = { number: 2, state: 'CLOSED', stateReason: 'NOT_PLANNED', labels: [] };
    const gate = {
        number: 46,
        state: 'OPEN',
        labels: [{ name: 'ready-for-human' }, { name: 'type:accounting-gate' }],
        blocking: [{ number: 130, state: 'OPEN', title: 'Finiquito' }],
    };
    const blocked = {
        number: 130,
        state: 'OPEN',
        labels: [{ name: 'ready-for-agent' }],
        blockedBy: [{ number: 46, state: 'OPEN', title: 'Puerta' }],
    };
    const frontier = {
        number: 132,
        state: 'OPEN',
        labels: [{ name: 'ready-for-agent' }],
        blockedBy: [{ number: 124, state: 'CLOSED', title: 'Listo' }],
    };
    const container = { number: 61, state: 'OPEN', labels: [{ name: 'type:spec' }] };

    assert.equal(classifyIssue(closedDone).category, 'closed');
    assert.equal(classifyIssue(closedAbs).category, 'closed-not-planned');
    assert.equal(classifyIssue(gate).category, 'human-gate');
    assert.equal(classifyIssue(blocked).category, 'blocked');
    assert.equal(classifyIssue(frontier).category, 'frontier');
    assert.equal(classifyIssue(container, [frontier]).category, 'container');
});

test('buildRoadmapModel arma árbol multi-nivel sin ciclos y preserva ancestros en búsqueda', () => {
    const data = {
        repository: { nameWithOwner: 'acme/demo' },
        milestones: [
            { number: 6, title: 'Ola C — Extraordinarias', state: 'OPEN' },
            { number: 9, title: 'Ola R — Re-arquitectura', state: 'OPEN' },
        ],
        issues: [
            {
                number: 61, title: '[Spec] Ola C', state: 'OPEN', milestone: { number: 6, title: 'Ola C — Extraordinarias' },
                labels: [{ name: 'type:spec' }], parentNumber: null, blockedBy: [], blocking: [], body: '',
            },
            {
                number: 126, title: 'Vacaciones', state: 'CLOSED', stateReason: 'COMPLETED',
                milestone: { number: 6, title: 'Ola C — Extraordinarias' },
                labels: [], parentNumber: 61, blockedBy: [], blocking: [], body: '',
            },
            {
                number: 132, title: 'Asimilados', state: 'OPEN',
                milestone: { number: 6, title: 'Ola C — Extraordinarias' },
                labels: [{ name: 'ready-for-agent' }], parentNumber: 61,
                blockedBy: [{ number: 126, state: 'CLOSED' }], blocking: [{ number: 127, state: 'OPEN' }],
                body: '- [ ] T1 Descubrimiento\n- [ ] T2 Modelo',
            },
            {
                number: 127, title: 'Aguinaldo', state: 'OPEN',
                milestone: { number: 6, title: 'Ola C — Extraordinarias' },
                labels: [{ name: 'ready-for-agent' }], parentNumber: 61,
                blockedBy: [{ number: 132, state: 'OPEN' }], blocking: [], body: '',
            },
            {
                number: 53, title: '[Spec] Ola R', state: 'OPEN', milestone: { number: 9, title: 'Ola R — Re-arquitectura' },
                labels: [{ name: 'type:spec' }], parentNumber: null, blockedBy: [], blocking: [], body: '',
            },
            {
                number: 58, title: '[Spec][R-E4]', state: 'OPEN', milestone: { number: 9, title: 'Ola R — Re-arquitectura' },
                labels: [{ name: 'type:spec' }], parentNumber: 53, blockedBy: [], blocking: [], body: '',
            },
            {
                number: 108, title: 'Retirar CompatibilidadLegada', state: 'OPEN',
                milestone: { number: 9, title: 'Ola R — Re-arquitectura' },
                labels: [], parentNumber: 58, blockedBy: [{ number: 68, state: 'OPEN' }], blocking: [], body: '',
            },
            {
                number: 68, title: 'Puerta contable #68', state: 'OPEN',
                milestone: { number: 9, title: 'Ola R — Re-arquitectura' },
                labels: [{ name: 'ready-for-human' }, { name: 'type:accounting-gate' }],
                parentNumber: null, blockedBy: [], blocking: [{ number: 108, state: 'OPEN' }], body: '',
            },
        ],
    };

    const model = buildRoadmapModel(data, { showClosed: false, searchText: '' });
    assert.equal(model.summary.frontierCount, 1);
    assert.equal(model.frontierGroups[0].items[0].issue.number, 132);
    assert.equal(model.summary.humanGatesCount, 1);
    assert.equal(model.frontierGroups[2].items[0].issue.number, 68);

    const olaC = model.milestoneNodes.find((m) => m.milestone.number === 6);
    assert.equal(olaC.closedCount, 1);
    assert.equal(olaC.totalCount, 4);
    assert.equal(olaC.percent, 25);
    assert.equal(olaC.children[0].issue.number, 61);
    assert.equal(olaC.children[0].children.length, 2); // #132 y #127 (cerrado #126 oculto)

    const filtered = buildRoadmapModel(data, { showClosed: false, searchText: 'Asimilados' });
    assert.equal(filtered.milestoneNodes.length, 1);
    assert.equal(filtered.milestoneNodes[0].children[0].issue.number, 61);
    assert.equal(filtered.milestoneNodes[0].children[0].children[0].issue.number, 132);
});
