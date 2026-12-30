'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_CONFIG, parseChecklist, classifyIssue, buildRoadmapModel } = require('../src');

test('DEFAULT_CONFIG usa únicamente ready-for-human como etiqueta de Puerta Humana y nota-revision para Bandejas de Notas', () => {
    assert.deepEqual(DEFAULT_CONFIG.humanGateLabels, ['ready-for-human']);
    assert.equal(DEFAULT_CONFIG.reviewNotesLabel, 'nota-revision');
});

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

test('classifyIssue distingue frontera, bloqueado, puerta humana, progreso, triage, contenedor y cerrados', () => {
    const closedDone = { number: 1, state: 'CLOSED', stateReason: 'COMPLETED', labels: [] };
    const closedAbs = { number: 2, state: 'CLOSED', stateReason: 'NOT_PLANNED', labels: [] };
    const customOnlyGate = {
        number: 45,
        state: 'OPEN',
        labels: [{ name: 'type:accounting-gate' }],
    };
    const gate = {
        number: 46,
        state: 'OPEN',
        labels: [{ name: 'ready-for-human' }],
        blocking: [{ number: 130, state: 'OPEN', title: 'Ticket bloqueado' }],
    };
    const inProgress = {
        number: 47,
        state: 'OPEN',
        labels: [{ name: 'in-progress' }],
    };
    const triage = {
        number: 48,
        state: 'OPEN',
        labels: [{ name: 'needs-triage' }],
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
    const container = { number: 61, state: 'OPEN', labels: [{ name: 'spec' }] };

    assert.equal(classifyIssue(closedDone).category, 'closed');
    assert.equal(classifyIssue(closedAbs).category, 'closed-not-planned');
    assert.equal(classifyIssue(customOnlyGate).category, 'frontier');
    assert.equal(
        classifyIssue(customOnlyGate, [], { humanGateLabels: ['ready-for-human', 'type:accounting-gate'] }).category,
        'human-gate'
    );
    assert.equal(classifyIssue(gate).category, 'human-gate');
    assert.equal(classifyIssue(inProgress).category, 'in-progress');
    assert.equal(classifyIssue(triage).category, 'needs-triage');
    assert.equal(classifyIssue(blocked).category, 'blocked');
    assert.equal(classifyIssue(frontier).category, 'frontier');
    assert.equal(classifyIssue(container, [frontier]).category, 'container');
});

test('buildRoadmapModel arma árbol multi-nivel sin ciclos, preserva ancestros y etiqueta Puertas Humanas', () => {
    const data = {
        repository: { nameWithOwner: 'acme/demo' },
        milestones: [
            { number: 1, title: '01 · Núcleo', state: 'OPEN' },
            { number: 2, title: '02 · Interfaz', state: 'OPEN' },
        ],
        issues: [
            {
                number: 10, title: '[Spec] Núcleo', state: 'OPEN', milestone: { number: 1, title: '01 · Núcleo' },
                labels: [{ name: 'spec' }], parentNumber: null, blockedBy: [], blocking: [], body: '',
            },
            {
                number: 11, title: 'Base', state: 'CLOSED', stateReason: 'COMPLETED',
                milestone: { number: 1, title: '01 · Núcleo' },
                labels: [], parentNumber: 10, blockedBy: [], blocking: [], body: '',
            },
            {
                number: 12, title: 'Parser', state: 'OPEN',
                milestone: { number: 1, title: '01 · Núcleo' },
                labels: [{ name: 'ready-for-agent' }], parentNumber: 10,
                blockedBy: [{ number: 11, state: 'CLOSED' }], blocking: [{ number: 13, state: 'OPEN' }],
                body: '- [ ] T1 Leer\n- [ ] T2 Validar',
            },
            {
                number: 13, title: 'CLI', state: 'OPEN',
                milestone: { number: 1, title: '01 · Núcleo' },
                labels: [{ name: 'ready-for-agent' }], parentNumber: 10,
                blockedBy: [{ number: 12, state: 'OPEN' }], blocking: [], body: '',
            },
            {
                number: 20, title: 'Decisión de UX', state: 'OPEN',
                milestone: { number: 2, title: '02 · Interfaz' },
                labels: [{ name: 'ready-for-human' }],
                parentNumber: null, blockedBy: [], blocking: [{ number: 13, state: 'OPEN' }], body: '',
            },
        ],
    };

    const model = buildRoadmapModel(data, { showClosed: false, searchText: '' });
    assert.equal(model.summary.frontierCount, 1);
    assert.equal(model.frontierGroups[0].items[0].issue.number, 12);
    assert.equal(model.summary.humanGatesCount, 1);
    assert.equal(model.frontierGroups[2].label, 'Puertas Humanas');
    assert.equal(model.frontierGroups[2].items[0].issue.number, 20);

    const ms1 = model.milestoneNodes.find((m) => m.milestone.number === 1);
    assert.equal(ms1.closedCount, 1);
    assert.equal(ms1.totalCount, 4);
    assert.equal(ms1.percent, 25);
    assert.equal(ms1.children[0].issue.number, 10);
    assert.equal(ms1.children[0].children.length, 2);

    const filtered = buildRoadmapModel(data, { showClosed: false, searchText: 'Parser' });
    assert.equal(filtered.milestoneNodes.length, 1);
    assert.equal(filtered.milestoneNodes[0].children[0].issue.number, 10);
    assert.equal(filtered.milestoneNodes[0].children[0].children[0].issue.number, 12);
});

test('classifyIssue y buildRoadmapModel separan Bandejas de Notas (nota-revision) de Frontera Activa y Milestones', () => {
    const openTray = {
        number: 1,
        title: 'Notas de revisión: Evolución de ainv',
        state: 'OPEN',
        milestone: { number: 1, title: '01 · Núcleo' },
        labels: [{ name: 'nota-revision' }, { name: 'ready-for-agent' }, { name: 'in-progress' }],
        parentNumber: null,
        blockedBy: [],
        blocking: [],
        body: '- [ ] [N-01] Pendiente\n- [x] [N-02] Procesada',
    };
    const closedTray = {
        number: 99,
        title: 'Notas cerradas',
        state: 'CLOSED',
        stateReason: 'COMPLETED',
        milestone: null,
        labels: [{ name: 'nota-revision' }],
        parentNumber: null,
        blockedBy: [],
        blocking: [],
        body: '- [x] [N-01] Listo',
    };
    const ticket = {
        number: 4,
        title: 'Ticket normal',
        state: 'OPEN',
        milestone: { number: 1, title: '01 · Núcleo' },
        labels: [{ name: 'ready-for-agent' }],
        parentNumber: null,
        blockedBy: [],
        blocking: [],
        body: '',
    };

    const meta = classifyIssue(openTray);
    assert.equal(meta.category, 'review-notes');
    assert.equal(meta.checklistTotal, 2);
    assert.equal(meta.checklistDone, 1);
    assert.equal(meta.checklistPending, 1);

    const model = buildRoadmapModel(
        {
            repository: { nameWithOwner: 'acme/demo' },
            milestones: [{ number: 1, title: '01 · Núcleo', state: 'OPEN' }],
            issues: [openTray, closedTray, ticket],
        },
        { showClosed: true, searchText: '' }
    );

    const frontierGroup = model.frontierGroups.find((g) => g.id === 'frontier');
    const reviewNotesGroup = model.frontierGroups.find((g) => g.id === 'review-notes');
    assert.ok(reviewNotesGroup);
    assert.equal(reviewNotesGroup.label, 'Bandejas de Notas');
    assert.deepEqual(reviewNotesGroup.items.map((i) => i.issue.number), [1]);
    assert.deepEqual(frontierGroup.items.map((i) => i.issue.number), [4]);
    assert.equal(model.summary.reviewNotesCount, 1);
    assert.equal(model.summary.reviewNotesPendingCount, 1);
    assert.equal(model.issueMap.has(1), true);
    assert.equal(model.metaMap.get(1).category, 'review-notes');

    const milestoneIssueNumbers = model.milestoneNodes.flatMap((m) => m.children.map((c) => c.issue.number));
    assert.equal(milestoneIssueNumbers.includes(1), false);
    assert.equal(milestoneIssueNumbers.includes(99), false);

    const childTray = {
        ...openTray,
        number: 100,
        parentNumber: 4,
    };
    const nestedModel = buildRoadmapModel(
        {
            repository: { nameWithOwner: 'acme/demo' },
            milestones: [{ number: 1, title: '01 · Núcleo', state: 'OPEN' }],
            issues: [ticket, childTray],
        },
        { showClosed: true, searchText: '' }
    );
    assert.deepEqual(nestedModel.milestoneNodes[0].children[0].children, []);

    const custom = classifyIssue(
        { ...ticket, labels: [{ name: 'custom-notes' }] },
        [],
        { reviewNotesLabel: 'custom-notes' }
    );
    assert.equal(custom.category, 'review-notes');
});

test('classifyIssue y buildRoadmapModel mantienen Spec/contenedor con todos los sub-issues cerrados fuera de Frontera Activa', () => {
    const specBySummary = {
        number: 2,
        title: 'Fase 1',
        state: 'OPEN',
        labels: [{ name: 'spec' }, { name: 'ready-for-agent' }],
        parentNumber: null,
        subIssuesSummary: { total: 4, completed: 4 },
        blockedBy: [],
        blocking: [],
        body: '',
    };

    const metaSummary = classifyIssue(specBySummary);
    assert.equal(metaSummary.category, 'container');
    assert.equal(metaSummary.isReadyToClose, true);

    const closedChild = {
        number: 3,
        title: 'T1',
        state: 'CLOSED',
        stateReason: 'COMPLETED',
        labels: [],
        parentNumber: 2,
        blockedBy: [],
        blocking: [],
        body: '',
    };
    const metaChildren = classifyIssue(
        { ...specBySummary, subIssuesSummary: { total: 0, completed: 0 } },
        [closedChild]
    );
    assert.equal(metaChildren.category, 'container');
    assert.equal(metaChildren.isReadyToClose, true);

    const model = buildRoadmapModel({
        repository: { nameWithOwner: 'acme/demo' },
        milestones: [],
        issues: [specBySummary],
    });
    const frontierGroup = model.frontierGroups.find((g) => g.id === 'frontier');
    assert.deepEqual(frontierGroup.items, []);
});
