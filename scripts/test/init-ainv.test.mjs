import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANONICAL_LABELS } from '../lib/init-ainv-templates.mjs';
import {
  USAGE,
  HOST_ONLY_SKILLS,
  parseArgs,
  checkHostPreflight,
  discoverAinvSkills,
  runInitAinv,
} from '../init-ainv.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AINV_ROOT = path.resolve(__dirname, '..', '..');

async function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'init-ainv-test-'));
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function createBufferStream() {
  let text = '';
  return {
    write(chunk) {
      text += String(chunk);
    },
    toString() {
      return text;
    },
  };
}

function populateHealthyHome(homeDir, ainvRoot = AINV_ROOT) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ainvRoot, 'ainv.skills.json'), 'utf8'));

  // 1. Upstream mattpocock-skills
  const upstreamDir = path.join(homeDir, '.agents', 'mattpocock-skills');
  for (const dep of manifest.upstream) {
    for (const cat of dep.categories) {
      for (const skillName of cat.include_only || []) {
        const skillDir = path.join(upstreamDir, cat.subpath, skillName);
        fs.mkdirSync(skillDir, { recursive: true });
        fs.writeFileSync(path.join(skillDir, 'SKILL.md'), `---\nname: ${skillName}\ndescription: ok\n---\n`);
      }
    }
  }

  // 2. ~/.gemini/config/skills.json
  const skillsJsonPath = path.join(homeDir, '.gemini', 'config', 'skills.json');
  fs.mkdirSync(path.dirname(skillsJsonPath), { recursive: true });
  fs.writeFileSync(
    skillsJsonPath,
    JSON.stringify({
      entries: [
        { path: '~/.agents/mattpocock-skills/skills/engineering' },
        { path: '~/.agents/mattpocock-skills/skills/productivity' },
        { path: path.join(ainvRoot, 'skills', 'engineering') },
      ],
    })
  );

  // 3. Symlinks locales en ~/.agents/skills
  const symlinkDir = path.join(homeDir, '.agents', 'skills');
  fs.mkdirSync(symlinkDir, { recursive: true });
  const localRoot = path.join(ainvRoot, manifest.local.root);
  for (const cat of manifest.local.categories) {
    const catDir = path.join(localRoot, cat);
    if (!fs.existsSync(catDir)) continue;
    for (const entry of fs.readdirSync(catDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const src = path.join(catDir, entry.name);
      if (!fs.existsSync(path.join(src, 'SKILL.md'))) continue;
      fs.symlinkSync(src, path.join(symlinkDir, entry.name));
    }
  }
}

test('parseArgs analiza flags soportados y rechaza opciones inválidas', () => {
  assert.deepEqual(parseArgs([]), {
    help: false,
    cwd: undefined,
    repo: undefined,
    skillsMode: 'copy',
    withCodingStandards: false,
    skipLabels: false,
    dryRun: false,
    force: false,
  });

  assert.deepEqual(
    parseArgs([
      '--cwd', '/tmp/p',
      '--repo=acme/app',
      '--skills-mode=symlink',
      '--with-coding-standards',
      '--skip-labels',
      '--dry-run',
      '--force',
      '-h',
    ]),
    {
      help: true,
      cwd: '/tmp/p',
      repo: 'acme/app',
      skillsMode: 'symlink',
      withCodingStandards: true,
      skipLabels: true,
      dryRun: true,
      force: true,
    }
  );

  assert.equal(parseArgs(['--skills-mode', 'none']).skillsMode, 'none');
  assert.throws(() => parseArgs(['--skills-mode=invalid']), /Modo de skills inválido/);
  assert.throws(() => parseArgs(['--unknown']), /Opción desconocida/);
  assert.throws(() => parseArgs(['--cwd']), /Falta valor para --cwd/);
  assert.throws(() => parseArgs(['--repo']), /Falta valor para --repo/);
});

test('discoverAinvSkills excluye HOST_ONLY_SKILLS y checkHostPreflight valida el host', async () => {
  assert.equal(HOST_ONLY_SKILLS.has('init-ainv'), true);
  assert.equal(HOST_ONLY_SKILLS.has('to-skill'), true);
  const skills = discoverAinvSkills(AINV_ROOT);
  const names = skills.map((s) => s.name);
  assert.ok(names.includes('roadmap'));
  assert.ok(names.includes('accomplish-milestone'));
  assert.ok(names.includes('ship'));
  assert.ok(names.includes('wrap-up'));
  assert.ok(names.includes('issue-grouping'));
  assert.ok(names.includes('registrar-nota'));
  assert.ok(names.includes('notas-a-tickets'));
  assert.equal(names.includes('init-ainv'), false);
  assert.equal(names.includes('to-skill'), false);

  await withTempDir((homeDir) => {
    const broken = checkHostPreflight({ homeDir, ainvRoot: AINV_ROOT });
    assert.equal(broken.ok, false);
    assert.ok(broken.missing.length > 0);
    assert.match(broken.suggestion, /npm run sync:skills/);

    populateHealthyHome(homeDir);
    const healthy = checkHostPreflight({ homeDir, ainvRoot: AINV_ROOT });
    assert.equal(healthy.ok, true);
    assert.deepEqual(healthy.missing, []);

    // skills.json con entrada irrelevante debe fallar el pre-vuelo
    const skillsJsonPath = path.join(homeDir, '.gemini', 'config', 'skills.json');
    fs.writeFileSync(skillsJsonPath, JSON.stringify({ entries: [{ path: '/tmp/otro-repo/skills' }] }));
    const stale = checkHostPreflight({ homeDir, ainvRoot: AINV_ROOT });
    assert.equal(stale.ok, false);
    assert.ok(stale.missing.some((m) => m.includes('skills.json')));
  });
});

test('runInitAinv inicializa proyecto nuevo en modo copy y es idempotente', async () => {
  await withTempDir(async (tmp) => {
    const homeDir = path.join(tmp, 'home');
    const projectDir = path.join(tmp, 'new-app');
    fs.mkdirSync(projectDir, { recursive: true });
    populateHealthyHome(homeDir);

    const createdLabels = [];
    const stdout1 = createBufferStream();
    const stderr1 = createBufferStream();

    const code1 = await runInitAinv(['--cwd', projectDir, '--with-coding-standards'], {
      homeDir,
      ainvRoot: AINV_ROOT,
      detectRepo: async () => ({
        owner: 'acme',
        repo: 'new-app',
        nameWithOwner: 'acme/new-app',
        url: 'https://github.com/acme/new-app',
      }),
      createLabel: (payload) => createdLabels.push(payload),
      stdout: stdout1,
      stderr: stderr1,
    });

    assert.equal(code1, 0);
    assert.equal(stderr1.toString(), '');

    const tracker = fs.readFileSync(path.join(projectDir, 'docs', 'agents', 'issue-tracker.md'), 'utf8');
    assert.match(tracker, /acme\/new-app/);
    assert.equal(fs.existsSync(path.join(projectDir, 'docs', 'agents', 'triage-labels.md')), true);
    assert.equal(fs.existsSync(path.join(projectDir, 'CODING_STANDARDS.md')), true);
    const agents1 = fs.readFileSync(path.join(projectDir, 'AGENTS.md'), 'utf8');
    assert.match(agents1, /<!-- ainv:start -->/);
    assert.match(agents1, /CODING_STANDARDS\.md/);

    for (const expected of [
      'roadmap/SKILL.md',
      'accomplish-milestone/SKILL.md',
      'ship/SKILL.md',
      'wrap-up/SKILL.md',
      'issue-grouping/SKILL.md',
      'notas-a-tickets/SKILL.md',
      'registrar-nota/SKILL.md',
      'registrar-nota/PROTOCOL.md',
    ]) {
      assert.equal(
        fs.existsSync(path.join(projectDir, '.agents', 'skills', expected)),
        true,
        `Falta .agents/skills/${expected}`
      );
    }
    assert.equal(fs.existsSync(path.join(projectDir, '.agents', 'skills', 'init-ainv')), false);
    assert.equal(fs.existsSync(path.join(projectDir, '.agents', 'skills', 'to-skill')), false);

    assert.equal(createdLabels.length, CANONICAL_LABELS.length);
    assert.deepEqual(
      createdLabels.map((l) => l.name),
      CANONICAL_LABELS.map((l) => l.name)
    );
    assert.ok(createdLabels.every((l) => l.repoSlug === 'acme/new-app'));

    // Segunda corrida idempotente
    const stdout2 = createBufferStream();
    const stderr2 = createBufferStream();
    const code2 = await runInitAinv(['--cwd', projectDir, '--with-coding-standards'], {
      homeDir,
      ainvRoot: AINV_ROOT,
      detectRepo: async () => ({
        owner: 'acme',
        repo: 'new-app',
        nameWithOwner: 'acme/new-app',
        url: 'https://github.com/acme/new-app',
      }),
      createLabel: () => {},
      stdout: stdout2,
      stderr: stderr2,
    });

    assert.equal(code2, 0);
    assert.equal(stderr2.toString(), '');
    const agents2 = fs.readFileSync(path.join(projectDir, 'AGENTS.md'), 'utf8');
    assert.equal(agents2, agents1);
    assert.equal((agents2.match(/<!-- ainv:start -->/g) || []).length, 1);
    assert.match(stdout2.toString(), /\[unchanged\] AGENTS\.md/);
    assert.match(stdout2.toString(), /\[unchanged\] docs\/agents\/issue-tracker\.md/);
    assert.match(stdout2.toString(), /\[unchanged\] \.agents\/skills\/roadmap/);
  });
});

test('runInitAinv preserva archivos y skills preexistentes en proyecto legado y respeta --force', async () => {
  await withTempDir(async (tmp) => {
    const homeDir = path.join(tmp, 'home');
    const projectDir = path.join(tmp, 'legacy-app');
    populateHealthyHome(homeDir);

    fs.mkdirSync(path.join(projectDir, '.agents', 'skills', 'mi-skill-propio'), { recursive: true });
    fs.mkdirSync(path.join(projectDir, '.agents', 'skills', 'ship'), { recursive: true });
    fs.mkdirSync(path.join(projectDir, 'docs', 'agents'), { recursive: true });

    const originalAgents = '# Mi Proyecto Legado\n\nReglas críticas existentes.\n';
    const customTracker = '# Tracker custom\n';
    const customShip = '# Ship custom\n';
    const customOwnSkill = '# Skill propio\n';

    fs.writeFileSync(path.join(projectDir, 'AGENTS.md'), originalAgents);
    fs.writeFileSync(path.join(projectDir, 'docs', 'agents', 'issue-tracker.md'), customTracker);
    fs.writeFileSync(path.join(projectDir, '.agents', 'skills', 'ship', 'SKILL.md'), customShip);
    fs.writeFileSync(path.join(projectDir, '.agents', 'skills', 'mi-skill-propio', 'SKILL.md'), customOwnSkill);
    fs.writeFileSync(
      path.join(projectDir, 'package.json'),
      JSON.stringify({ name: 'legacy-app', scripts: { test: 'vitest' } })
    );

    const stdout = createBufferStream();
    const stderr = createBufferStream();
    const code = await runInitAinv(['--cwd', projectDir, '--repo', 'acme/legacy'], {
      homeDir,
      ainvRoot: AINV_ROOT,
      createLabel: () => {},
      stdout,
      stderr,
    });

    assert.equal(code, 0);
    assert.equal(stderr.toString(), '');

    const mergedAgents = fs.readFileSync(path.join(projectDir, 'AGENTS.md'), 'utf8');
    assert.ok(mergedAgents.startsWith(originalAgents));
    assert.match(mergedAgents, /<!-- ainv:start -->/);
    assert.match(mergedAgents, /`npm test`/);

    assert.equal(
      fs.readFileSync(path.join(projectDir, '.agents', 'skills', 'mi-skill-propio', 'SKILL.md'), 'utf8'),
      customOwnSkill
    );
    assert.equal(
      fs.readFileSync(path.join(projectDir, '.agents', 'skills', 'ship', 'SKILL.md'), 'utf8'),
      customShip
    );
    assert.equal(
      fs.readFileSync(path.join(projectDir, 'docs', 'agents', 'issue-tracker.md'), 'utf8'),
      customTracker
    );
    assert.equal(fs.existsSync(path.join(projectDir, 'docs', 'agents', 'triage-labels.md')), true);
    assert.equal(fs.existsSync(path.join(projectDir, '.agents', 'skills', 'roadmap', 'SKILL.md')), true);
    assert.equal(fs.existsSync(path.join(projectDir, '.agents', 'skills', 'registrar-nota', 'PROTOCOL.md')), true);
    assert.match(stdout.toString(), /\[preserve\] docs\/agents\/issue-tracker\.md/);
    assert.match(stdout.toString(), /\[preserve\] \.agents\/skills\/ship/);

    // Re-ejecución con --force
    const stdoutForce = createBufferStream();
    const codeForce = await runInitAinv(['--cwd', projectDir, '--repo', 'acme/legacy', '--force'], {
      homeDir,
      ainvRoot: AINV_ROOT,
      createLabel: () => {},
      stdout: stdoutForce,
      stderr: createBufferStream(),
    });

    assert.equal(codeForce, 0);
    assert.match(
      fs.readFileSync(path.join(projectDir, 'docs', 'agents', 'issue-tracker.md'), 'utf8'),
      /acme\/legacy/
    );
    assert.notEqual(
      fs.readFileSync(path.join(projectDir, '.agents', 'skills', 'ship', 'SKILL.md'), 'utf8'),
      customShip
    );
    assert.equal(
      fs.readFileSync(path.join(projectDir, '.agents', 'skills', 'mi-skill-propio', 'SKILL.md'), 'utf8'),
      customOwnSkill
    );
    assert.ok(fs.readFileSync(path.join(projectDir, 'AGENTS.md'), 'utf8').startsWith(originalAgents));
  });
});

test('runInitAinv soporta modos symlink y none', async () => {
  await withTempDir(async (tmp) => {
    const homeDir = path.join(tmp, 'home');
    const symDir = path.join(tmp, 'sym-app');
    const noneDir = path.join(tmp, 'none-app');
    fs.mkdirSync(symDir, { recursive: true });
    fs.mkdirSync(noneDir, { recursive: true });
    populateHealthyHome(homeDir);

    const codeSym = await runInitAinv(['--cwd', symDir, '--repo', 'acme/sym', '--skills-mode=symlink', '--skip-labels'], {
      homeDir,
      ainvRoot: AINV_ROOT,
      stdout: createBufferStream(),
      stderr: createBufferStream(),
    });
    assert.equal(codeSym, 0);
    const roadmapLink = path.join(symDir, '.agents', 'skills', 'roadmap');
    assert.equal(fs.lstatSync(roadmapLink).isSymbolicLink(), true);
    assert.equal(
      path.resolve(path.dirname(roadmapLink), fs.readlinkSync(roadmapLink)),
      path.join(AINV_ROOT, 'skills', 'engineering', 'roadmap')
    );

    const stdoutSym2 = createBufferStream();
    const codeSym2 = await runInitAinv(['--cwd', symDir, '--repo', 'acme/sym', '--skills-mode=symlink', '--skip-labels'], {
      homeDir,
      ainvRoot: AINV_ROOT,
      stdout: stdoutSym2,
      stderr: createBufferStream(),
    });
    assert.equal(codeSym2, 0);
    assert.match(stdoutSym2.toString(), /\[unchanged\] \.agents\/skills\/roadmap/);

    const codeNone = await runInitAinv(['--cwd', noneDir, '--repo', 'acme/none', '--skills-mode=none', '--skip-labels'], {
      homeDir,
      ainvRoot: AINV_ROOT,
      stdout: createBufferStream(),
      stderr: createBufferStream(),
    });
    assert.equal(codeNone, 0);
    assert.equal(fs.existsSync(path.join(noneDir, '.agents', 'skills')), false);
  });
});

test('runInitAinv --dry-run no escribe archivos ni invoca createLabel', async () => {
  await withTempDir(async (tmp) => {
    const homeDir = path.join(tmp, 'home');
    const projectDir = path.join(tmp, 'dry-app');
    fs.mkdirSync(projectDir, { recursive: true });
    populateHealthyHome(homeDir);

    let labelCalls = 0;
    const stdout = createBufferStream();
    const stderr = createBufferStream();

    const code = await runInitAinv(
      ['--cwd', projectDir, '--dry-run', '--repo', 'acme/preview', '--with-coding-standards'],
      {
        homeDir,
        ainvRoot: AINV_ROOT,
        createLabel: () => {
          labelCalls += 1;
        },
        stdout,
        stderr,
      }
    );

    assert.equal(code, 0);
    assert.equal(stderr.toString(), '');
    assert.equal(labelCalls, 0);
    assert.deepEqual(fs.readdirSync(projectDir), []);

    const out = stdout.toString();
    assert.match(out, /\[DRY-RUN\]/);
    assert.match(out, /acme\/preview/);
    assert.match(out, /\.agents\/skills\/roadmap/);
    assert.match(out, /docs\/agents\/issue-tracker\.md/);
    assert.match(out, /CODING_STANDARDS\.md/);
    assert.match(out, /nota-revision/);

    // Sin remoto detectado en --dry-run, igual debe previsualizar las 8 etiquetas
    const stdoutNoRepo = createBufferStream();
    const codeNoRepo = await runInitAinv(['--cwd', projectDir, '--dry-run'], {
      homeDir,
      ainvRoot: AINV_ROOT,
      detectRepo: async () => {
        throw new Error('no git remote');
      },
      createLabel: () => {
        labelCalls += 1;
      },
      stdout: stdoutNoRepo,
      stderr: createBufferStream(),
    });
    assert.equal(codeNoRepo, 0);
    assert.equal(labelCalls, 0);
    assert.match(stdoutNoRepo.toString(), /\[dry-run\] nota-revision/);
  });
});

test('runInitAinv maneja --help y errores de detectRepo sin efectos secundarios', async () => {
  let called = false;
  const helpOut = createBufferStream();
  const helpCode = await runInitAinv(['--help'], {
    detectRepo: async () => {
      called = true;
    },
    createLabel: () => {
      called = true;
    },
    stdout: helpOut,
    stderr: createBufferStream(),
  });
  assert.equal(helpCode, 0);
  assert.equal(called, false);
  assert.equal(helpOut.toString(), USAGE);

  await withTempDir(async (projectDir) => {
    const errStream = createBufferStream();
    const failCode = await runInitAinv(['--cwd', projectDir], {
      ainvRoot: AINV_ROOT,
      homeDir: path.join(projectDir, 'empty-home'),
      detectRepo: async () => {
        throw new Error('gh no autenticado');
      },
      stdout: createBufferStream(),
      stderr: errStream,
    });
    assert.equal(failCode, 1);
    assert.match(errStream.toString(), /gh no autenticado/);
    assert.deepEqual(fs.readdirSync(projectDir), []);
  });
});
