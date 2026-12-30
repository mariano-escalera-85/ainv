import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AINV_START_MARKER,
  AINV_END_MARKER,
  CANONICAL_LABELS,
  detectProjectStack,
  renderIssueTrackerDoc,
  renderTriageLabelsDoc,
  renderCodingStandardsDoc,
  renderAgentsManagedBlock,
  renderNewAgentsMd,
  mergeAgentsMd,
} from '../lib/init-ainv-templates.mjs';

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'init-ainv-tpl-test-'));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('CANONICAL_LABELS define exactamente las 8 etiquetas canónicas', () => {
  assert.equal(CANONICAL_LABELS.length, 8);
  assert.deepEqual(
    CANONICAL_LABELS.map((l) => l.name),
    [
      'needs-triage',
      'needs-info',
      'ready-for-agent',
      'ready-for-human',
      'in-progress',
      'spec',
      'blocked',
      'nota-revision',
    ]
  );

  for (const label of CANONICAL_LABELS) {
    assert.match(label.color, /^[0-9a-f]{6}$/);
    assert.ok(label.description.trim().length > 0);
  }
});

test('detectProjectStack detecta Node/TypeScript, Laravel/PHP y directorio vacío', () => {
  withTempDir((dir) => {
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'demo-ts',
        scripts: {
          check: 'npm run lint && npm test',
          test: 'node --test',
          lint: 'eslint .',
        },
        devDependencies: {
          typescript: '^5.0.0',
        },
      })
    );

    const detected = detectProjectStack(dir);
    assert.ok(detected.stacks.includes('Node.js'));
    assert.ok(detected.stacks.includes('TypeScript'));
    assert.ok(detected.checkCommands.includes('npm run check'));
    assert.ok(detected.checkCommands.includes('npm test'));
    assert.ok(detected.checkCommands.includes('npm run lint'));
  });

  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, 'artisan'), '#!/usr/bin/env php\n');
    fs.writeFileSync(
      path.join(dir, 'composer.json'),
      JSON.stringify({
        scripts: {
          test: 'php artisan test',
        },
      })
    );

    const detected = detectProjectStack(dir);
    assert.ok(detected.stacks.includes('PHP'));
    assert.ok(detected.stacks.includes('Laravel'));
    assert.ok(detected.checkCommands.includes('composer test'));
    assert.ok(detected.checkCommands.includes('php artisan test'));
  });

  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, 'pyproject.toml'), '[tool.pytest.ini_options]\ntestpaths = ["tests"]\n[tool.ruff]\nline-length = 100\n');
    fs.writeFileSync(path.join(dir, 'Makefile'), 'lint:\n\techo lint\ntest:\n\techo test\n');

    const detected = detectProjectStack(dir);
    assert.ok(detected.stacks.includes('Python'));
    assert.ok(detected.stacks.includes('Make'));
    assert.ok(detected.checkCommands.includes('pytest'));
    assert.ok(detected.checkCommands.includes('ruff check'));
    assert.ok(detected.checkCommands.includes('make lint'));
    assert.ok(detected.checkCommands.includes('make test'));
  });

  withTempDir((dir) => {
    const detected = detectProjectStack(dir);
    assert.deepEqual(detected.stacks, []);
    assert.deepEqual(detected.checkCommands, []);
  });
});

test('renderizadores de documentos usan repoSlug y vocabulario canónico sin nombres cliente', () => {
  const tracker = renderIssueTrackerDoc({ repoSlug: 'acme/demo-app' });
  assert.match(tracker, /acme\/demo-app/);
  assert.match(tracker, /PRs as a request surface: no/);
  assert.match(tracker, /\.agents\/skills\/registrar-nota\/PROTOCOL\.md/);

  const trackerNone = renderIssueTrackerDoc({ repoSlug: 'acme/demo-app', skillsMode: 'none' });
  assert.match(trackerNone, /~\/\.agents\/skills\/registrar-nota\/PROTOCOL\.md/);
  assert.equal(trackerNone.includes('.agents/skills/registrar-nota/PROTOCOL.md'), true);
  assert.equal(trackerNone.includes('siguiendo `.agents/skills/registrar-nota/PROTOCOL.md`'), false);

  const labelsDoc = renderTriageLabelsDoc();
  for (const label of CANONICAL_LABELS) {
    assert.match(labelsDoc, new RegExp(`\`${label.name}\``));
  }
  assert.equal(labelsDoc.includes('chc-time-sheet'), false);
  assert.equal(labelsDoc.includes('accounting-gate'), false);

  const standards = renderCodingStandardsDoc({ projectName: 'demo-app' });
  assert.match(standards, /# Coding Standards/);
  assert.match(standards, /demo-app/);
  assert.match(standards, /code-review/);
  assert.equal(standards.includes('chc-time-sheet'), false);
});

test('mergeAgentsMd crea, fusiona, preserva, es idempotente y detecta marcadores corruptos', () => {
  const blockV1 = renderAgentsManagedBlock({
    repoSlug: 'acme/demo',
    skillsMode: 'copy',
    hasCodingStandards: true,
    checkCommands: ['npm run check', 'npm test'],
  });
  assert.ok(blockV1.startsWith(AINV_START_MARKER));
  assert.ok(blockV1.endsWith(AINV_END_MARKER));
  assert.match(blockV1, /docs\/agents\/issue-tracker\.md/);
  assert.match(blockV1, /docs\/agents\/triage-labels\.md/);
  assert.match(blockV1, /CODING_STANDARDS\.md/);
  assert.match(blockV1, /\.agents\/skills\//);
  assert.match(blockV1, /`npm run check`/);

  const blockNoExtras = renderAgentsManagedBlock({
    repoSlug: 'acme/demo',
    skillsMode: 'none',
    hasCodingStandards: false,
    checkCommands: [],
  });
  assert.equal(blockNoExtras.includes('CODING_STANDARDS.md'), false);
  assert.equal(blockNoExtras.includes('.agents/skills/'), false);

  const blockCustomSkills = renderAgentsManagedBlock({
    repoSlug: 'acme/demo',
    skillsMode: 'copy',
    skillNames: ['alpha', 'beta'],
  });
  assert.match(blockCustomSkills, /\/alpha/);
  assert.match(blockCustomSkills, /\/beta/);
  assert.equal(blockCustomSkills.includes('/ship'), false);

  // Proyecto nuevo
  const fresh = renderNewAgentsMd({
    projectName: 'demo',
    stacks: ['Node.js'],
    managedBlock: blockV1,
  });
  assert.match(fresh, /^# demo/m);
  assert.match(fresh, /Node\.js/);
  assert.ok(fresh.includes(AINV_START_MARKER));

  const created = mergeAgentsMd(null, blockV1, { projectName: 'demo', stacks: ['Node.js'] });
  assert.equal(created.status, 'create');
  assert.equal(created.content, fresh);

  // Proyecto legado sin marcadores
  const legacy = '# Mi Proyecto Legado\n\nReglas críticas existentes.\n';
  const merged = mergeAgentsMd(legacy, blockV1);
  assert.equal(merged.status, 'merge');
  assert.ok(merged.content.startsWith(legacy));
  assert.ok(merged.content.includes(blockV1));

  // Idempotencia exacta
  const second = mergeAgentsMd(merged.content, blockV1);
  assert.equal(second.status, 'unchanged');
  assert.equal(second.content, merged.content);

  // Actualización preservando texto antes y después de marcadores
  const withFooter = `${merged.content}\n## Notas del equipo\nNo tocar.\n`;
  const blockV2 = renderAgentsManagedBlock({
    repoSlug: 'acme/demo-v2',
    skillsMode: 'symlink',
    hasCodingStandards: false,
    checkCommands: ['pytest'],
  });
  const updated = mergeAgentsMd(withFooter, blockV2);
  assert.equal(updated.status, 'merge');
  assert.ok(updated.content.startsWith(legacy));
  assert.ok(updated.content.includes('acme/demo-v2'));
  assert.equal(updated.content.includes('acme/demo`'), false);
  assert.ok(updated.content.endsWith('## Notas del equipo\nNo tocar.\n'));

  // Marcador corrupto
  const broken = `# Proyecto\n${AINV_START_MARKER}\nSin cierre\n`;
  const conflict = mergeAgentsMd(broken, blockV1);
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.content, broken);
});
