'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_CONFIG, extractRoadmapConfig, loadProjectRoadmapConfig } = require('../src');

function withTempDir(fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roadmap-settings-test-'));
    try {
        return fn(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

test('loadProjectRoadmapConfig devuelve copia fresca de defaults si falta .vscode/settings.json', () => {
    withTempDir((dir) => {
        const cfg = loadProjectRoadmapConfig(dir);
        assert.deepEqual(cfg.humanGateLabels, ['ready-for-human']);
        assert.equal(cfg.repository, '');
        assert.equal(cfg.showClosed, false);
        assert.equal(cfg.showChecklists, true);
        assert.equal(cfg.reviewNotesLabel, 'nota-revision');
        assert.equal(cfg.implementCommandTemplate, '/implement #{number}');
        assert.equal(cfg.grillCommandTemplate, '/grill-with-docs #{number}');
        assert.equal(cfg.triageCommandTemplate, '/triage #{number}');
        assert.equal(cfg.notesToTicketsCommandTemplate, '/tickets-from-notes');
        assert.equal(cfg.baseBranch, '');
        assert.equal(cfg.integrationMaxCommits, 100);

        cfg.humanGateLabels.push('mutated');
        assert.deepEqual(DEFAULT_CONFIG.humanGateLabels, ['ready-for-human']);
    });
});

test('loadProjectRoadmapConfig lee JSONC con comentarios, URLs con // y comas finales', () => {
    withTempDir((dir) => {
        const vscodeDir = path.join(dir, '.vscode');
        fs.mkdirSync(vscodeDir, { recursive: true });
        fs.writeFileSync(
            path.join(vscodeDir, 'settings.json'),
            [
                '{',
                '  // Configuración del editor',
                '  "editor.tabSize": 4,',
                '  /* Bloque multi-línea',
                '     con nota sobre roadmap */',
                '  "some.url": "https://example.com//path/*not-comment*/",',
                '  "roadmap.repository": "mariano-escalera-85/chc-time-sheet",',
                '  "roadmap.humanGateLabels": [',
                '    "ready-for-human",',
                '    "type:accounting-gate",',
                '  ],',
                '  "roadmap.inProgressLabel": "doing",',
                '  "roadmap.blockedLabel": "on-hold",',
                '  "roadmap.triageLabels": ["needs-triage",],',
                '  "roadmap.readyForAgentLabel": "agent-ok",',
                '  "roadmap.reviewNotesLabel": "notas-custom",',
                '  "roadmap.implementCommandTemplate": "  /implement-spec #{number}  ",',
                '  "roadmap.grillCommandTemplate": "/grilling #{number}",',
                '  "roadmap.triageCommandTemplate": "/triage #{number} --fast",',
                '  "roadmap.notesToTicketsCommandTemplate": "/procesar-notas",',
                '  "roadmap.showClosed": true,',
                '  "roadmap.showChecklists": false,',
                '  "roadmap.baseBranch": "  develop  ",',
                '  "roadmap.integrationMaxCommits": 250,',
                '}',
            ].join('\n')
        );

        const cfg = loadProjectRoadmapConfig(dir);
        assert.equal(cfg.repository, 'mariano-escalera-85/chc-time-sheet');
        assert.deepEqual(cfg.humanGateLabels, ['ready-for-human', 'type:accounting-gate']);
        assert.equal(cfg.inProgressLabel, 'doing');
        assert.equal(cfg.blockedLabel, 'on-hold');
        assert.deepEqual(cfg.triageLabels, ['needs-triage']);
        assert.equal(cfg.readyForAgentLabel, 'agent-ok');
        assert.equal(cfg.reviewNotesLabel, 'notas-custom');
        assert.equal(cfg.implementCommandTemplate, '/implement-spec #{number}');
        assert.equal(cfg.grillCommandTemplate, '/grilling #{number}');
        assert.equal(cfg.triageCommandTemplate, '/triage #{number} --fast');
        assert.equal(cfg.notesToTicketsCommandTemplate, '/procesar-notas');
        assert.equal(cfg.showClosed, true);
        assert.equal(cfg.showChecklists, false);
        assert.equal(cfg.baseBranch, 'develop');
        assert.equal(cfg.integrationMaxCommits, 250);
    });
});

test('loadProjectRoadmapConfig degrada a defaults si .vscode/settings.json es inválido', () => {
    withTempDir((dir) => {
        const vscodeDir = path.join(dir, '.vscode');
        fs.mkdirSync(vscodeDir, { recursive: true });
        fs.writeFileSync(path.join(vscodeDir, 'settings.json'), '{ invalid json');

        const cfg = loadProjectRoadmapConfig(dir);
        assert.deepEqual(cfg.humanGateLabels, ['ready-for-human']);
        assert.equal(cfg.showClosed, false);
    });
});

test('loadProjectRoadmapConfig ignora claves roadmap.* con tipos inválidos', () => {
    withTempDir((dir) => {
        const vscodeDir = path.join(dir, '.vscode');
        fs.mkdirSync(vscodeDir, { recursive: true });
        fs.writeFileSync(
            path.join(vscodeDir, 'settings.json'),
            JSON.stringify({
                'roadmap.humanGateLabels': 'no-es-array',
                'roadmap.triageLabels': [123, ''],
                'roadmap.showClosed': 'true',
                'roadmap.showChecklists': 1,
                'roadmap.repository': 42,
                'roadmap.implementCommandTemplate': '   ',
                'roadmap.grillCommandTemplate': '',
                'roadmap.triageCommandTemplate': 99,
                'roadmap.notesToTicketsCommandTemplate': null,
                'roadmap.baseBranch': 123,
                'roadmap.integrationMaxCommits': 0,
            })
        );

        const cfg = loadProjectRoadmapConfig(dir);
        assert.deepEqual(cfg.humanGateLabels, ['ready-for-human']);
        assert.deepEqual(cfg.triageLabels, ['needs-triage', 'needs-info']);
        assert.equal(cfg.showClosed, false);
        assert.equal(cfg.showChecklists, true);
        assert.equal(cfg.reviewNotesLabel, 'nota-revision');
        assert.equal(cfg.repository, '');
        assert.equal(cfg.implementCommandTemplate, '/implement #{number}');
        assert.equal(cfg.grillCommandTemplate, '/grill-with-docs #{number}');
        assert.equal(cfg.triageCommandTemplate, '/triage #{number}');
        assert.equal(cfg.notesToTicketsCommandTemplate, '/tickets-from-notes');
        assert.equal(cfg.baseBranch, '');
        assert.equal(cfg.integrationMaxCommits, 100);
    });
});

test('loadProjectRoadmapConfig ignora integrationMaxCommits no entero o negativo', () => {
    withTempDir((dir) => {
        const vscodeDir = path.join(dir, '.vscode');
        fs.mkdirSync(vscodeDir, { recursive: true });
        for (const bad of [-5, 12.5, '50', null, Number.NaN, Number.POSITIVE_INFINITY]) {
            fs.writeFileSync(
                path.join(vscodeDir, 'settings.json'),
                JSON.stringify({ 'roadmap.integrationMaxCommits': bad })
            );
            const cfg = loadProjectRoadmapConfig(dir);
            assert.equal(cfg.integrationMaxCommits, 100, `valor inválido: ${String(bad)}`);
        }
    });
});

test('extractRoadmapConfig permite baseBranch vacío y descarta integrationMaxCommits no finito', () => {
    assert.deepEqual(extractRoadmapConfig({ 'roadmap.baseBranch': '   ' }), { baseBranch: '' });
    assert.deepEqual(extractRoadmapConfig({ 'roadmap.integrationMaxCommits': Number.NaN }), {});
    assert.deepEqual(extractRoadmapConfig({ 'roadmap.integrationMaxCommits': Number.POSITIVE_INFINITY }), {});
    assert.deepEqual(extractRoadmapConfig({ 'roadmap.integrationMaxCommits': 1 }), { integrationMaxCommits: 1 });
});
