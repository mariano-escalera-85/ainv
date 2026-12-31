'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXT_ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, 'package.json'), 'utf8'));

test('package.json declara comando, menú y configuración para Bandejas de Notas', () => {
    const cmd = pkg.contributes.commands.find((c) => c.command === 'roadmap.copyNotesToTicketsCmd');
    assert.ok(cmd, 'Falta comando roadmap.copyNotesToTicketsCmd');

    const ctxMenu = pkg.contributes.menus['view/item/context'];
    const inlineNotes = ctxMenu.find(
        (m) => m.command === 'roadmap.copyNotesToTicketsCmd' && m.when === 'viewItem == issueReviewNotes' && m.group === 'inline@1'
    );
    assert.ok(inlineNotes, 'Falta acción inline /tickets-from-notes para issueReviewNotes');

    const props = pkg.contributes.configuration.properties;
    assert.equal(props['roadmap.reviewNotesLabel'].default, 'nota-revision');
    assert.equal(props['roadmap.notesToTicketsCommandTemplate'].default, '/tickets-from-notes');
});

test('issuePresentation muestra Bandeja de Notas y conteo de pendientes', () => {
    const { statusLabelForCategory, buildIssueDescription } = require('../src/issuePresentation');
    assert.equal(statusLabelForCategory('review-notes'), 'Bandeja de Notas');

    const onePending = buildIssueDescription({
        issue: { number: 1, milestone: null },
        meta: {
            category: 'review-notes',
            checklistPending: 1,
            checklistDone: 0,
            checklistTotal: 1,
            openBlocking: [],
            openBlockers: [],
            subTotal: 0,
            subDone: 0,
        },
    }, { compact: true });
    assert.equal(onePending, '1 pendiente (0/1)');

    const twoPending = buildIssueDescription({
        issue: { number: 2, milestone: null },
        meta: {
            category: 'review-notes',
            checklistPending: 2,
            checklistDone: 1,
            checklistTotal: 3,
            openBlocking: [],
            openBlockers: [],
            subTotal: 0,
            subDone: 0,
        },
    }, { compact: true });
    assert.equal(twoPending, '2 pendientes (1/3)');
});

test('buildPreviewHtml renderiza estado Bandeja de Notas y acción Copiar /tickets-from-notes', () => {
    const { buildPreviewHtml } = require('../src/issuePreview');
    const html = buildPreviewHtml({
        issue: {
            number: 1,
            title: 'Notas de revisión',
            state: 'OPEN',
            body: '- [ ] [N-01] Idea',
            labels: [{ name: 'nota-revision', color: 'fbca04' }],
            url: 'https://github.com/acme/demo/issues/1',
        },
        meta: {
            category: 'review-notes',
            labels: ['nota-revision'],
            isInProgress: false,
            checklistPending: 1,
            checklistDone: 0,
            checklistTotal: 1,
            openBlocking: [],
            openBlockers: [],
        },
        details: null,
        model: { issueMap: new Map(), metaMap: new Map() },
    });

    assert.match(html, /cat-review-notes/);
    assert.match(html, /Bandeja de Notas/);
    assert.match(html, /data-action="copyNotesToTickets"/);
    assert.match(html, /Copiar \/tickets-from-notes/);
});

test('issuePresentation indica Listo para cerrar cuando un contenedor alcanzó 100%', () => {
    const { buildIssueDescription } = require('../src/issuePresentation');
    const desc = buildIssueDescription({
        issue: { number: 2, milestone: null },
        meta: {
            category: 'container',
            isReadyToClose: true,
            openBlocking: [],
            openBlockers: [],
            subTotal: 4,
            subDone: 4,
            checklistTotal: 0,
            checklistDone: 0,
        },
    });
    assert.equal(desc, 'Listo para cerrar · 4/4');
});
