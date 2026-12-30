import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export function expandHome(rawPath, homeDir = os.homedir()) {
  if (!rawPath) return rawPath;
  if (rawPath === '~') return homeDir;
  if (rawPath.startsWith('~/')) return path.join(homeDir, rawPath.slice(2));
  return path.resolve(rawPath);
}

export function toTildePath(absPath, homeDir = os.homedir()) {
  const resolved = path.resolve(absPath);
  if (resolved === homeDir) return '~';
  if (resolved.startsWith(`${homeDir}${path.sep}`)) {
    return `~/${path.relative(homeDir, resolved)}`;
  }
  return resolved;
}

export function parseFrontmatter(content) {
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

export function readSkillsManifest(ainvRoot) {
  const manifestPath = path.join(ainvRoot, 'ainv.skills.json');
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

export function scanLocalSkills(ainvRoot, manifest, { errors = null, validate = false } = {}) {
  const localRoot = path.join(ainvRoot, manifest.local.root);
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
        if (validate && errors) {
          errors.push(`Local skill missing SKILL.md: ${skillDir}`);
        }
        continue;
      }

      if (validate && errors) {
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

export function validateSkillDocsAndPaths(ainvRoot, localSkills) {
  const errors = [];
  const skillsRoot = path.join(ainvRoot, 'skills');
  const readmePath = path.join(skillsRoot, 'README.md');

  if (fs.existsSync(readmePath)) {
    const readmeContent = fs.readFileSync(readmePath, 'utf8');
    for (const skill of localSkills) {
      const expectedRef = `${skill.category}/${skill.name}/SKILL.md`;
      if (!readmeContent.includes(expectedRef)) {
        errors.push(`Skill ${skill.category}/${skill.name} is missing from skills/README.md (${expectedRef})`);
      }
    }

    const linkRe = /\]\(([a-z0-9_-]+\/[a-z0-9_-]+\/SKILL\.md)\)/gi;
    let match;
    while ((match = linkRe.exec(readmeContent)) !== null) {
      const rel = match[1];
      const absTarget = path.join(skillsRoot, rel);
      if (!fs.existsSync(absTarget)) {
        errors.push(`Broken skill link in skills/README.md: ${rel}`);
      }
    }
  } else {
    errors.push(`Missing skills/README.md (${readmePath})`);
  }

  const skillDirRefRe = /\$SKILL_DIR\/([^\s"'`)]+)/g;
  const bareNodeRe = /\bnode\s+(?:["']?)((?:scripts|packages)\/[^\s"'`)]+)/g;

  for (const skill of localSkills) {
    const skillMd = path.join(skill.dir, 'SKILL.md');
    if (!fs.existsSync(skillMd)) continue;
    const content = fs.readFileSync(skillMd, 'utf8');
    const relSkillMd = path.relative(ainvRoot, skillMd);

    let refMatch;
    while ((refMatch = skillDirRefRe.exec(content)) !== null) {
      const rawRel = refMatch[1];
      const resolved = path.resolve(skill.dir, rawRel);
      if (!fs.existsSync(resolved)) {
        errors.push(`${relSkillMd}: $SKILL_DIR/${rawRel} points to missing path`);
      }
    }

    let nodeMatch;
    while ((nodeMatch = bareNodeRe.exec(content)) !== null) {
      errors.push(`${relSkillMd}: direct relative invocation "node ${nodeMatch[1]}" must use $SKILL_DIR`);
    }
  }

  return errors;
}
