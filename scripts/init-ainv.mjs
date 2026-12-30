#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import roadmapCore from '../packages/roadmap-core/src/index.js';
import {
  CANONICAL_LABELS,
  detectProjectStack,
  renderIssueTrackerDoc,
  renderTriageLabelsDoc,
  renderCodingStandardsDoc,
  renderAgentsManagedBlock,
  mergeAgentsMd,
} from './lib/init-ainv-templates.mjs';

const { parseRepoSlug, detectRepository } = roadmapCore;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_AINV_ROOT = path.resolve(__dirname, '..');

export const HOST_ONLY_SKILLS = new Set(['init-ainv', 'to-skill']);
const VALID_SKILLS_MODES = new Set(['copy', 'symlink', 'none']);

export const USAGE = [
  'Uso: init-ainv [opciones]',
  '',
  'Equipa un Proyecto (nuevo o legado) con el flujo agéntico, skills y etiquetas canónicas de ainv.',
  '',
  'Opciones:',
  '  --cwd <ruta>                    Directorio raíz del Proyecto (por defecto: directorio actual)',
  '  --repo <owner/repo>             Sobrescribe el repositorio detectado vía gh',
  '  --skills-mode <copy|symlink|none> Cómo provisionar skills en .agents/skills/ (por defecto: copy)',
  '  --with-coding-standards         Genera CODING_STANDARDS.md base si no existe',
  '  --skip-labels                   Omite la creación/actualización de etiquetas en GitHub',
  '  --dry-run                       Previsualiza cambios sin escribir archivos ni mutar GitHub',
  '  --force                         Sobrescribe archivos y skills preexistentes de ainv',
  '  -h, --help                      Muestra esta ayuda',
  '',
].join('\n');

const VALUE_FLAGS = {
  '--cwd': 'cwd',
  '--repo': 'repo',
  '--skills-mode': 'skillsMode',
};

function matchValueFlag(arg) {
  if (Object.hasOwn(VALUE_FLAGS, arg)) {
    return { field: VALUE_FLAGS[arg], flagName: arg, inlineValue: null };
  }
  const eqIdx = arg.indexOf('=');
  if (eqIdx !== -1) {
    const flagName = arg.slice(0, eqIdx);
    if (Object.hasOwn(VALUE_FLAGS, flagName)) {
      return { field: VALUE_FLAGS[flagName], flagName, inlineValue: arg.slice(eqIdx + 1) };
    }
  }
  return null;
}

export function parseArgs(argv = []) {
  const parsed = {
    help: false,
    cwd: undefined,
    repo: undefined,
    skillsMode: 'copy',
    withCodingStandards: false,
    skipLabels: false,
    dryRun: false,
    force: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i]);
    if (arg === '-h' || arg === '--help') {
      parsed.help = true;
      continue;
    }
    if (arg === '--with-coding-standards') {
      parsed.withCodingStandards = true;
      continue;
    }
    if (arg === '--skip-labels') {
      parsed.skipLabels = true;
      continue;
    }
    if (arg === '--dry-run') {
      parsed.dryRun = true;
      continue;
    }
    if (arg === '--force') {
      parsed.force = true;
      continue;
    }

    const matched = matchValueFlag(arg);
    if (matched) {
      let value = matched.inlineValue;
      if (value === null) {
        if (i + 1 >= argv.length) {
          throw new Error(`Falta valor para ${matched.flagName}`);
        }
        value = String(argv[i + 1]);
        i += 1;
      }
      if (!value.trim()) {
        throw new Error(`Falta valor para ${matched.flagName}`);
      }
      parsed[matched.field] = value.trim();
      continue;
    }

    if (arg.startsWith('-')) {
      throw new Error(`Opción desconocida: ${arg}`);
    }
    throw new Error(`Argumento no reconocido: ${arg}`);
  }

  if (!VALID_SKILLS_MODES.has(parsed.skillsMode)) {
    throw new Error(
      `Modo de skills inválido: "${parsed.skillsMode}". Usa copy, symlink o none.`
    );
  }

  return parsed;
}

function expandHome(rawPath, homeDir) {
  if (!rawPath) return rawPath;
  if (rawPath === '~') return homeDir;
  if (rawPath.startsWith('~/')) return path.join(homeDir, rawPath.slice(2));
  return path.resolve(rawPath);
}

function readSkillsManifest(ainvRoot) {
  const manifestPath = path.join(ainvRoot, 'ainv.skills.json');
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

function scanAllLocalSkills(ainvRoot, manifest) {
  const localRoot = path.join(ainvRoot, manifest.local.root);
  const skills = [];

  for (const category of manifest.local.categories) {
    const catDir = path.join(localRoot, category);
    if (!fs.existsSync(catDir)) continue;
    const entries = fs.readdirSync(catDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const skillDir = path.join(catDir, entry.name);
      if (fs.existsSync(path.join(skillDir, 'SKILL.md'))) {
        skills.push({ category, name: entry.name, dir: skillDir });
      }
    }
  }

  return skills;
}

export function discoverAinvSkills(ainvRoot = DEFAULT_AINV_ROOT) {
  const manifest = readSkillsManifest(ainvRoot);
  return scanAllLocalSkills(ainvRoot, manifest).filter((s) => !HOST_ONLY_SKILLS.has(s.name));
}

export function checkHostPreflight({ homeDir = os.homedir(), ainvRoot = DEFAULT_AINV_ROOT } = {}) {
  const manifest = readSkillsManifest(ainvRoot);
  const missing = [];

  const skillsJsonPath = expandHome(manifest.targets.antigravitySkillsJson, homeDir);
  if (!fs.existsSync(skillsJsonPath)) {
    missing.push(`falta ${manifest.targets.antigravitySkillsJson}`);
  } else {
    try {
      const parsed = JSON.parse(fs.readFileSync(skillsJsonPath, 'utf8'));
      if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) {
        missing.push(`${manifest.targets.antigravitySkillsJson} sin entradas válidas`);
      } else {
        const entryPaths = new Set(
          parsed.entries
            .filter((e) => e && typeof e.path === 'string')
            .map((e) => path.resolve(expandHome(e.path, homeDir)))
        );
        for (const dep of manifest.upstream || []) {
          const installDir = expandHome(dep.installPath, homeDir);
          for (const cat of dep.categories || []) {
            const expectedCat = path.resolve(installDir, cat.subpath);
            if (!entryPaths.has(expectedCat)) {
              missing.push(`${manifest.targets.antigravitySkillsJson} no referencia ${dep.name}/${cat.subpath}`);
            }
          }
        }
        const activeLocalCats = (manifest.local.categories || [])
          .map((cat) => path.resolve(ainvRoot, manifest.local.root, cat))
          .filter((dir) => fs.existsSync(dir) && fs.readdirSync(dir, { withFileTypes: true }).some(
            (e) => e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'SKILL.md'))
          ));
        for (const localCat of activeLocalCats) {
          if (!entryPaths.has(localCat)) {
            missing.push(`${manifest.targets.antigravitySkillsJson} no referencia ${localCat}`);
          }
        }
      }
    } catch {
      missing.push(`${manifest.targets.antigravitySkillsJson} inválido`);
    }
  }

  for (const dep of manifest.upstream || []) {
    const installDir = expandHome(dep.installPath, homeDir);
    if (!fs.existsSync(installDir)) {
      missing.push(`falta upstream ${dep.name} (${dep.installPath})`);
      continue;
    }
    for (const cat of dep.categories || []) {
      const catAbs = path.join(installDir, cat.subpath);
      for (const skillName of cat.include_only || []) {
        if (!fs.existsSync(path.join(catAbs, skillName, 'SKILL.md'))) {
          missing.push(`falta skill upstream ${dep.name}/${skillName}`);
        }
      }
    }
  }

  const allLocal = scanAllLocalSkills(ainvRoot, manifest);
  for (const rawDir of manifest.targets.symlinkDirs || []) {
    const dir = expandHome(rawDir, homeDir);
    if (!fs.existsSync(dir)) {
      missing.push(`falta directorio de symlinks ${rawDir}`);
      continue;
    }
    for (const skill of allLocal) {
      const linkPath = path.join(dir, skill.name);
      if (!fs.existsSync(linkPath)) {
        missing.push(`falta symlink global ${rawDir}/${skill.name}`);
      }
    }
  }

  return {
    ok: missing.length === 0,
    missing,
    suggestion: missing.length > 0 ? 'Ejecuta `npm run sync:skills` en ainv.' : '',
  };
}

function dirsEqual(dirA, dirB) {
  const entriesA = fs.readdirSync(dirA).sort();
  const entriesB = fs.readdirSync(dirB).sort();
  if (entriesA.length !== entriesB.length) return false;

  for (let i = 0; i < entriesA.length; i += 1) {
    if (entriesA[i] !== entriesB[i]) return false;
    const pathA = path.join(dirA, entriesA[i]);
    const pathB = path.join(dirB, entriesB[i]);
    const statA = fs.lstatSync(pathA);
    const statB = fs.lstatSync(pathB);

    if (statA.isSymbolicLink() !== statB.isSymbolicLink()) return false;
    if (statA.isSymbolicLink()) {
      if (fs.readlinkSync(pathA) !== fs.readlinkSync(pathB)) return false;
      continue;
    }
    if (statA.isDirectory() !== statB.isDirectory()) return false;
    if (statA.isDirectory()) {
      if (!dirsEqual(pathA, pathB)) return false;
      continue;
    }
    const bufA = fs.readFileSync(pathA);
    const bufB = fs.readFileSync(pathB);
    if (Buffer.compare(bufA, bufB) !== 0) return false;
  }

  return true;
}

function provisionSkills({ projectDir, skills, skillsMode, dryRun, force }) {
  const results = [];
  if (skillsMode === 'none') {
    return results;
  }

  const destRoot = path.join(projectDir, '.agents', 'skills');

  const strategy = skillsMode === 'copy'
    ? {
        matches: (existingStat, srcDir, destPath) =>
          !existingStat.isSymbolicLink() && existingStat.isDirectory() && dirsEqual(srcDir, destPath),
        write: (srcDir, destPath) => fs.cpSync(srcDir, destPath, { recursive: true }),
      }
    : {
        matches: (existingStat, srcDir, destPath) =>
          existingStat.isSymbolicLink()
          && path.resolve(destRoot, fs.readlinkSync(destPath)) === path.resolve(srcDir),
        write: (srcDir, destPath) => fs.symlinkSync(srcDir, destPath),
      };

  for (const skill of skills) {
    const destPath = path.join(destRoot, skill.name);
    const relPath = `.agents/skills/${skill.name}`;
    const existingStat = fs.lstatSync(destPath, { throwIfNoEntry: false });

    if (!existingStat) {
      if (!dryRun) {
        fs.mkdirSync(destRoot, { recursive: true });
        strategy.write(skill.dir, destPath);
      }
      results.push({ status: 'create', path: relPath });
    } else if (strategy.matches(existingStat, skill.dir, destPath)) {
      results.push({ status: 'unchanged', path: relPath });
    } else if (force) {
      if (!dryRun) {
        fs.rmSync(destPath, { recursive: true, force: true });
        strategy.write(skill.dir, destPath);
      }
      results.push({ status: 'overwrite', path: relPath });
    } else {
      results.push({ status: 'preserve', path: relPath });
    }
  }

  return results;
}

function writeManagedFile({ projectDir, relPath, content, dryRun, force }) {
  const absPath = path.join(projectDir, relPath);
  if (!fs.existsSync(absPath)) {
    if (!dryRun) {
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, content);
    }
    return { status: 'create', path: relPath };
  }

  const current = fs.readFileSync(absPath, 'utf8');
  if (current === content) {
    return { status: 'unchanged', path: relPath };
  }
  if (force) {
    if (!dryRun) {
      fs.writeFileSync(absPath, content);
    }
    return { status: 'overwrite', path: relPath };
  }
  return { status: 'preserve', path: relPath };
}

function defaultCreateLabel({ repoSlug, name, color, description, cwd }) {
  execFileSync(
    'gh',
    ['label', 'create', name, '--repo', repoSlug, '--color', color, '--description', description, '--force'],
    { cwd, encoding: 'utf8', stdio: 'pipe' }
  );
}

function formatReport({
  projectName,
  dryRun,
  preflight,
  repoSlug,
  repoWarning,
  stack,
  skillsMode,
  skillResults,
  fileResults,
  labelAction,
}) {
  const lines = [];
  const headerTag = dryRun ? ' [DRY-RUN]' : '';
  lines.push(`# init-ainv · ${projectName}${headerTag}`);
  lines.push('');

  lines.push('## Pre-vuelo global');
  if (preflight.ok) {
    lines.push('- [ok] Host sincronizado con ainv y mattpocock-skills.');
  } else {
    lines.push(`- [warn] Incompleto (${preflight.missing.length}): ${preflight.missing.join('; ')}`);
    lines.push(`- Sugerencia: ${preflight.suggestion}`);
  }

  lines.push('');
  lines.push('## Repositorio y stack');
  lines.push(`- Repositorio: ${repoSlug || '(no detectado)'}`);
  if (repoWarning) {
    lines.push(`- Aviso detección: ${repoWarning}`);
  }
  lines.push(`- Stack: ${stack.stacks.length > 0 ? stack.stacks.join(', ') : '(sin detectar)'}`);
  lines.push(`- Checks: ${stack.checkCommands.length > 0 ? stack.checkCommands.map((c) => `\`${c}\``).join(' · ') : '(ninguno detectado)'}`);

  lines.push('');
  lines.push(`## Skills (.agents/skills/, modo: ${skillsMode})`);
  if (skillsMode === 'none') {
    lines.push('- [skip] Provisión desactivada (--skills-mode=none).');
  } else if (skillResults.length === 0) {
    lines.push('- _(Sin skills para provisionar)_');
  } else {
    for (const r of skillResults) {
      lines.push(`- [${r.status}] ${r.path}`);
    }
  }

  lines.push('');
  lines.push('## Archivos de contrato');
  for (const r of fileResults) {
    lines.push(`- [${r.status}] ${r.path}`);
  }

  lines.push('');
  lines.push('## Etiquetas canónicas (GitHub)');
  if (labelAction === 'skip') {
    lines.push('- [skip] Etiquetas omitidas.');
  } else {
    for (const lbl of CANONICAL_LABELS) {
      lines.push(`- [${labelAction}] ${lbl.name} (#${lbl.color})`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export async function runInitAinv(argv = [], deps = {}) {
  const stdout = deps.stdout || process.stdout;
  const stderr = deps.stderr || process.stderr;
  const homeDir = deps.homeDir || os.homedir();
  const ainvRoot = deps.ainvRoot || DEFAULT_AINV_ROOT;
  const detectRepo = deps.detectRepo || detectRepository;
  const createLabel = deps.createLabel || defaultCreateLabel;

  try {
    const parsed = parseArgs(argv);
    if (parsed.help) {
      stdout.write(USAGE);
      return 0;
    }

    const baseCwd = deps.cwd || process.cwd();
    const projectDir = parsed.cwd ? path.resolve(baseCwd, parsed.cwd) : baseCwd;
    if (!fs.existsSync(projectDir)) {
      throw new Error(`No existe el directorio del Proyecto: ${projectDir}`);
    }

    const projectName = path.basename(projectDir);
    const preflight = checkHostPreflight({ homeDir, ainvRoot });
    const stack = detectProjectStack(projectDir);

    let repo = null;
    let repoWarning = '';
    if (parsed.repo) {
      repo = parseRepoSlug(parsed.repo);
    } else {
      try {
        repo = await detectRepo(projectDir);
      } catch (err) {
        const message = err && err.message ? err.message : String(err);
        if (parsed.skipLabels || parsed.dryRun) {
          repoWarning = message;
        } else {
          throw new Error(
            `No se pudo detectar el repositorio GitHub (${message}). Usa --repo owner/repo, --skip-labels o --dry-run.`
          );
        }
      }
    }

    const repoSlug = repo ? repo.nameWithOwner : '';
    const skills = discoverAinvSkills(ainvRoot);
    const skillResults = provisionSkills({
      projectDir,
      skills,
      skillsMode: parsed.skillsMode,
      dryRun: parsed.dryRun,
      force: parsed.force,
    });

    const fileResults = [];
    fileResults.push(
      writeManagedFile({
        projectDir,
        relPath: 'docs/agents/issue-tracker.md',
        content: renderIssueTrackerDoc({ repoSlug, skillsMode: parsed.skillsMode }),
        dryRun: parsed.dryRun,
        force: parsed.force,
      })
    );
    fileResults.push(
      writeManagedFile({
        projectDir,
        relPath: 'docs/agents/triage-labels.md',
        content: renderTriageLabelsDoc(),
        dryRun: parsed.dryRun,
        force: parsed.force,
      })
    );

    const codingStandardsExists = fs.existsSync(path.join(projectDir, 'CODING_STANDARDS.md'));
    if (parsed.withCodingStandards) {
      fileResults.push(
        writeManagedFile({
          projectDir,
          relPath: 'CODING_STANDARDS.md',
          content: renderCodingStandardsDoc({ projectName }),
          dryRun: parsed.dryRun,
          force: parsed.force,
        })
      );
    }

    const hasCodingStandards = codingStandardsExists || parsed.withCodingStandards;
    const agentsPath = path.join(projectDir, 'AGENTS.md');
    const existingAgents = fs.existsSync(agentsPath) ? fs.readFileSync(agentsPath, 'utf8') : null;
    const managedBlock = renderAgentsManagedBlock({
      repoSlug,
      skillsMode: parsed.skillsMode,
      hasCodingStandards,
      checkCommands: stack.checkCommands,
      skillNames: skills.map((s) => s.name),
    });
    const merged = mergeAgentsMd(existingAgents, managedBlock, {
      projectName,
      stacks: stack.stacks,
    });
    if (!parsed.dryRun && (merged.status === 'create' || merged.status === 'merge')) {
      fs.writeFileSync(agentsPath, merged.content);
    }
    fileResults.push({ status: merged.status, path: 'AGENTS.md' });

    let labelAction = 'skip';
    if (!parsed.skipLabels) {
      if (parsed.dryRun) {
        labelAction = 'dry-run';
      } else if (repoSlug) {
        labelAction = 'apply';
        for (const label of CANONICAL_LABELS) {
          createLabel({
            repoSlug,
            name: label.name,
            color: label.color,
            description: label.description,
            cwd: projectDir,
          });
        }
      }
    }

    stdout.write(
      formatReport({
        projectName,
        dryRun: parsed.dryRun,
        preflight,
        repoSlug,
        repoWarning,
        stack,
        skillsMode: parsed.skillsMode,
        skillResults,
        fileResults,
        labelAction,
      })
    );

    if (merged.status === 'conflict') {
      stderr.write('Aviso: AGENTS.md contiene marcadores <!-- ainv:start --> / <!-- ainv:end --> desbalanceados; no se modificó.\n');
    }

    return 0;
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    stderr.write(`Error: ${message}\n`);
    return 1;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runInitAinv(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
