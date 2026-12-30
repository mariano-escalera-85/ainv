import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateSkillDocsAndPaths } from '../lib/skills-manifest.mjs';

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-guardrails-test-'));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('validateSkillDocsAndPaths acepta skills documentados y rutas $SKILL_DIR válidas', () => {
  withTempDir((root) => {
    const skillDir = path.join(root, 'skills', 'engineering', 'demo');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'scripts', 'demo.mjs'), '// ok\n');
    fs.writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      [
        '---',
        'name: demo',
        'description: "Demo"',
        '---',
        '```bash',
        'node "$SKILL_DIR/../../../scripts/demo.mjs" --dry-run',
        '```',
      ].join('\n')
    );
    fs.writeFileSync(
      path.join(root, 'skills', 'README.md'),
      '| [`demo`](engineering/demo/SKILL.md) | `engineering` | `/demo` | Demo |\n'
    );

    const errors = validateSkillDocsAndPaths(root, [{ category: 'engineering', name: 'demo', dir: skillDir }]);
    assert.deepEqual(errors, []);
  });
});

test('validateSkillDocsAndPaths detecta skills sin documentar, enlaces rotos y rutas no portables', () => {
  withTempDir((root) => {
    const demoDir = path.join(root, 'skills', 'engineering', 'demo');
    const orphanDir = path.join(root, 'skills', 'engineering', 'orphan');
    fs.mkdirSync(demoDir, { recursive: true });
    fs.mkdirSync(orphanDir, { recursive: true });
    fs.writeFileSync(
      path.join(demoDir, 'SKILL.md'),
      [
        '---',
        'name: demo',
        'description: "Demo"',
        '---',
        'node "$SKILL_DIR/../../../scripts/missing.mjs"',
        'node scripts/relative.mjs',
        'node packages/roadmap-core/src/cli.js',
      ].join('\n')
    );
    fs.writeFileSync(
      path.join(orphanDir, 'SKILL.md'),
      '---\nname: orphan\ndescription: "Orphan"\n---\n'
    );
    fs.writeFileSync(
      path.join(root, 'skills', 'README.md'),
      [
        '| [`demo`](engineering/demo/SKILL.md) | `engineering` | `/demo` | Demo |',
        '| [`ghost`](engineering/ghost/SKILL.md) | `engineering` | `/ghost` | Ghost |',
      ].join('\n')
    );

    const errors = validateSkillDocsAndPaths(root, [
      { category: 'engineering', name: 'demo', dir: demoDir },
      { category: 'engineering', name: 'orphan', dir: orphanDir },
    ]);

    assert.ok(errors.some((e) => e.includes('orphan') && e.includes('skills/README.md')));
    assert.ok(errors.some((e) => e.includes('engineering/ghost/SKILL.md')));
    assert.ok(errors.some((e) => e.includes('scripts/missing.mjs')));
    assert.ok(errors.some((e) => e.includes('node scripts/relative.mjs')));
    assert.ok(errors.some((e) => e.includes('node packages/roadmap-core/src/cli.js')));
  });
});
