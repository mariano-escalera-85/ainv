'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_CONFIG, loadProjectRoadmapConfig } = require('../src');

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
        assert.equal(cfg.notesToTicketsCommandTemplate, '/notas-a-tickets');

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
        assert.equal(cfg.notesToTicketsCommandTemplate, '/notas-a-tickets');
    });
});
