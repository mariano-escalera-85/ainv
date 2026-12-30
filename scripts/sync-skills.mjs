#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'ainv.skills.json');

const args = new Set(process.argv.slice(2));
const CHECK_ONLY = args.has('--check');
const UPDATE_UPSTREAM = args.has('--update');
const REPO_ONLY = args.has('--repo-only');

function expandHome(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return path.resolve(p);
}

function toTildePath(absPath) {
  const home = os.homedir();
  const resolved = path.resolve(absPath);
  if (resolved === home) return '~';
  if (resolved.startsWith(`${home}${path.sep}`)) {
    return `~/${path.relative(home, resolved)}`;
  }
  return resolved;
}

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return null;
  const data = {};
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    data[key] = val;
  }
  return data;
}

function scanLocalSkills(manifest, errors) {
  const localRoot = path.join(ROOT, manifest.local.root);
  const skills = [];
  const activeCategories = [];

  for (const category of manifest.local.categories) {
    const catDir = path.join(localRoot, category);
    if (!fs.existsSync(catDir)) continue;

    let hasSkills = false;
    const entries = fs.readdirSync(catDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const skillDir = path.join(catDir, entry.name);
      const skillMd = path.join(skillDir, 'SKILL.md');
      if (!fs.existsSync(skillMd)) {
        errors.push(`Local skill missing SKILL.md: ${skillDir}`);
        continue;
      }
      const content = fs.readFileSync(skillMd, 'utf8');
      const fm = parseFrontmatter(content);
      if (!fm) {
        errors.push(`Local skill missing YAML frontmatter: ${skillMd}`);
        continue;
      }
      if (fm.name !== entry.name) {
        errors.push(`Local skill frontmatter name "${fm.name}" does not match folder "${entry.name}" (${skillMd})`);
      }
      if (!fm.description || !fm.description.trim()) {
        errors.push(`Local skill missing non-empty description: ${skillMd}`);
      }
      hasSkills = true;
      skills.push({ category, name: entry.name, dir: skillDir });
    }

    if (hasSkills) {
      activeCategories.push({ category, dir: catDir, tildePath: toTildePath(catDir) });
    }
  }

  return { skills, activeCategories };
}

function syncUpstream(manifest, errors) {
  const desiredEntries = [];

  for (const dep of manifest.upstream) {
    const installDir = expandHome(dep.installPath);

    if (!fs.existsSync(installDir)) {
      if (CHECK_ONLY) {
        errors.push(`Upstream dependency missing: ${dep.name} (${installDir})`);
        continue;
      }
      console.log(`Cloning ${dep.name} (${dep.repo}#${dep.branch}) -> ${installDir}`);
      fs.mkdirSync(path.dirname(installDir), { recursive: true });
      execFileSync('git', ['clone', '--branch', dep.branch, dep.repo, installDir], { stdio: 'inherit' });
    } else if (UPDATE_UPSTREAM && !CHECK_ONLY) {
      const dirty = execFileSync('git', ['-C', installDir, 'status', '--porcelain'], { encoding: 'utf8' }).trim();
      if (dirty) {
        errors.push(`Upstream ${dep.name} has uncommitted changes; skipping git pull --ff-only (${installDir})`);
      } else {
        console.log(`Updating ${dep.name} via git pull --ff-only...`);
        execFileSync('git', ['-C', installDir, 'pull', '--ff-only'], { stdio: 'inherit' });
      }
    }

    if (fs.existsSync(path.join(installDir, '.git'))) {
      const sha = execFileSync('git', ['-C', installDir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
      console.log(`Upstream ${dep.name}: ${sha} (${dep.installPath})`);
    } else {
      console.log(`Upstream ${dep.name}: present (${dep.installPath})`);
    }

    for (const cat of dep.categories) {
      const catAbs = path.join(installDir, cat.subpath);
      for (const skillName of cat.include_only || []) {
        const skillMd = path.join(catAbs, skillName, 'SKILL.md');
        if (!fs.existsSync(skillMd)) {
          errors.push(`Missing upstream skill ${dep.name}:${cat.subpath}/${skillName} (${skillMd})`);
        }
      }
      const entry = { path: toTildePath(catAbs) };
      if (Array.isArray(cat.include_only)) {
        entry.include_only = [...cat.include_only];
      }
      desiredEntries.push(entry);
    }
  }

  return desiredEntries;
}

function normalizePathForCompare(p) {
  return path.resolve(expandHome(p));
}

function syncAntigravitySkillsJson(manifest, upstreamEntries, activeCategories, errors) {
  const targetFile = expandHome(manifest.targets.antigravitySkillsJson);
  const localEntries = activeCategories.map((c) => ({ path: c.tildePath }));
  const desiredEntries = [...upstreamEntries, ...localEntries];

  const legacyNorm = new Set((manifest.legacyPaths || []).map(normalizePathForCompare));
  const managedNorm = new Set([
    ...desiredEntries.map((e) => normalizePathForCompare(e.path)),
    ...manifest.local.categories.map((cat) => path.resolve(ROOT, manifest.local.root, cat)),
  ]);

  let current = { entries: [] };
  if (fs.existsSync(targetFile)) {
    const raw = fs.readFileSync(targetFile, 'utf8');
    try {
      current = JSON.parse(raw);
    } catch (err) {
      errors.push(`Failed to parse ${targetFile}: ${err.message}`);
      return;
    }
    if (!Array.isArray(current.entries)) {
      errors.push(`Invalid format in ${targetFile}: expected "entries" array`);
      return;
    }
  } else if (CHECK_ONLY) {
    errors.push(`Missing ${targetFile}`);
    return;
  }

  if (CHECK_ONLY) {
    for (const entry of current.entries) {
      if (!entry || typeof entry.path !== 'string') continue;
      if (entry.path.includes('mariano-skills')) {
        errors.push(`Legacy reference found in ${targetFile}: ${entry.path}`);
      }
    }
    const existingByPath = new Map(
      current.entries
        .filter((e) => e && typeof e.path === 'string')
        .map((e) => [normalizePathForCompare(e.path), e]),
    );
    for (const desired of desiredEntries) {
      const key = normalizePathForCompare(desired.path);
      if (!existingByPath.has(key)) {
        errors.push(`Missing entry in ${targetFile}: ${desired.path}`);
      }
    }
    console.log(`Checked ${targetFile} (${current.entries.length} entries).`);
    return;
  }

  if (fs.existsSync(targetFile)) {
    const raw = fs.readFileSync(targetFile, 'utf8');
    fs.writeFileSync(`${targetFile}.bak`, raw);
  }

  const preserved = current.entries.filter((entry) => {
    if (!entry || typeof entry.path !== 'string') return false;
    const norm = normalizePathForCompare(entry.path);
    return !legacyNorm.has(norm) && !managedNorm.has(norm);
  });

  const next = {
    ...current,
    entries: [...desiredEntries, ...preserved],
  };

  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  fs.writeFileSync(targetFile, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`Synced ${targetFile} (${next.entries.length} entries, backup at ${targetFile}.bak).`);
}

function isLegacyTarget(targetPath) {
  return targetPath.includes(`${path.sep}mariano-skills${path.sep}`) || targetPath.endsWith(`${path.sep}mariano-skills`);
}

function syncSymlinks(manifest, localSkills, errors) {
  const localByName = new Map(localSkills.map((s) => [s.name, s]));

  for (const rawDir of manifest.targets.symlinkDirs || []) {
    const dir = expandHome(rawDir);
    if (!fs.existsSync(dir)) continue;

    if (CHECK_ONLY) {
      for (const skill of localSkills) {
        const linkPath = path.join(dir, skill.name);
        if (!fs.existsSync(linkPath)) {
          errors.push(`Missing symlink ${linkPath} -> ${skill.dir}`);
          continue;
        }
        const stat = fs.lstatSync(linkPath);
        if (!stat.isSymbolicLink()) {
          errors.push(`Expected symlink at ${linkPath}, found real file/directory`);
          continue;
        }
        const resolved = path.resolve(dir, fs.readlinkSync(linkPath));
        if (resolved !== path.resolve(skill.dir)) {
          errors.push(`Symlink mismatch at ${linkPath}: points to ${resolved}, expected ${skill.dir}`);
        }
      }
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        const stat = fs.lstatSync(full);
        if (stat.isSymbolicLink()) {
          const target = fs.readlinkSync(full);
          if (isLegacyTarget(target)) {
            errors.push(`Legacy symlink found: ${full} -> ${target}`);
          }
        }
      }
      console.log(`Checked symlinks in ${dir}.`);
      continue;
    }

    // 1. Remove broken symlinks or symlinks pointing into ~/Code/mariano-skills/
    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry);
      const stat = fs.lstatSync(full);
      if (!stat.isSymbolicLink()) continue;
      const target = fs.readlinkSync(full);
      const resolved = path.resolve(dir, target);
      if (isLegacyTarget(resolved) || !fs.existsSync(resolved)) {
        fs.rmSync(full, { force: true });
        console.log(`Removed stale symlink: ${full} -> ${target}`);
      }
    }

    // 2. Ensure symlinks for all local skills without touching unrelated real dirs or symlinks
    for (const skill of localSkills) {
      const linkPath = path.join(dir, skill.name);
      if (fs.existsSync(linkPath) || fs.lstatSync(linkPath, { throwIfNoEntry: false })) {
        const stat = fs.lstatSync(linkPath);
        if (!stat.isSymbolicLink()) {
          errors.push(`Cannot link ${linkPath}: non-symlink already exists`);
          continue;
        }
        const currentTarget = path.resolve(dir, fs.readlinkSync(linkPath));
        if (currentTarget === path.resolve(skill.dir)) {
          continue;
        }
        fs.rmSync(linkPath, { force: true });
      }
      fs.symlinkSync(skill.dir, linkPath);
      console.log(`Linked ${linkPath} -> ${skill.dir}`);
    }

    void localByName;
  }
}

function validateManifest(manifest, errors) {
  if (!manifest || typeof manifest !== 'object') {
    errors.push('Invalid ainv.skills.json: expected JSON object');
    return;
  }
  if (!Array.isArray(manifest.upstream)) {
    errors.push('Invalid ainv.skills.json: expected "upstream" array');
  }
  if (!manifest.local || typeof manifest.local.root !== 'string' || !Array.isArray(manifest.local.categories)) {
    errors.push('Invalid ainv.skills.json: expected "local.root" string and "local.categories" array');
  }
  if (!manifest.targets || typeof manifest.targets.antigravitySkillsJson !== 'string') {
    errors.push('Invalid ainv.skills.json: expected "targets.antigravitySkillsJson" string');
  }
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const errors = [];

  validateManifest(manifest, errors);
  const { skills: localSkills, activeCategories } = errors.length === 0
    ? scanLocalSkills(manifest, errors)
    : { skills: [], activeCategories: [] };
  console.log(`Local skills validated: ${localSkills.map((s) => `${s.category}/${s.name}`).join(', ') || '(none)'}`);

  if (!REPO_ONLY && errors.length === 0) {
    const upstreamEntries = syncUpstream(manifest, errors);
    syncAntigravitySkillsJson(manifest, upstreamEntries, activeCategories, errors);
    syncSymlinks(manifest, localSkills, errors);
  }

  if (errors.length > 0) {
    console.error('\nSkill sync errors:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  if (REPO_ONLY) {
    console.log('\nSkill repo check passed.');
  } else {
    console.log(CHECK_ONLY ? '\nSkill check passed.' : '\nSkill sync complete.');
  }
}

main();
