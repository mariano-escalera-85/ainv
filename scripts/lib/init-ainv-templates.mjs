import fs from 'node:fs';
import path from 'node:path';

export const AINV_START_MARKER = '<!-- ainv:start -->';
export const AINV_END_MARKER = '<!-- ainv:end -->';

export const CANONICAL_LABELS = [
  {
    name: 'needs-triage',
    color: 'd876e3',
    description: 'Recién creado, pendiente de clasificación o contexto',
  },
  {
    name: 'needs-info',
    color: 'fbca04',
    description: 'Falta información antes de poder decidir o especificar',
  },
  {
    name: 'ready-for-agent',
    color: '0e8a16',
    description: 'Especificado y acotado; elegible para /implement',
  },
  {
    name: 'ready-for-human',
    color: 'd93f0b',
    description: 'Requiere decisión o acción manual humana (Puerta Humana)',
  },
  {
    name: 'in-progress',
    color: '1d76db',
    description: 'Trabajo actualmente en curso',
  },
  {
    name: 'spec',
    color: '5319e7',
    description: 'Especificación padre de una fase o iniciativa',
  },
  {
    name: 'blocked',
    color: 'b60205',
    description: 'Bloqueo manual adicional sin arista blocked_by',
  },
  {
    name: 'nota-revision',
    color: 'fbca04',
    description: 'Bandeja append-only de notas de revisión pendientes de elevar a tickets',
  },
];

const TRIAGE_ROLES = new Map([
  ['needs-triage', 'Needs triage'],
  ['needs-info', 'Needs info'],
  ['ready-for-agent', 'Ready for agent'],
  ['ready-for-human', 'Ready for human'],
  ['in-progress', 'In progress'],
]);

function safeReadJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function safeReadText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

function pushUnique(list, value) {
  if (value && !list.includes(value)) {
    list.push(value);
  }
}

export function detectProjectStack(projectDir) {
  const stacks = [];
  const checkCommands = [];

  if (!projectDir || !fs.existsSync(projectDir)) {
    return { stacks, checkCommands };
  }

  const pkgPath = path.join(projectDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    pushUnique(stacks, 'Node.js');
    const pkg = safeReadJson(pkgPath);
    if (pkg && typeof pkg === 'object') {
      const allDeps = {
        ...(pkg.dependencies || {}),
        ...(pkg.devDependencies || {}),
      };
      if (allDeps.typescript) {
        pushUnique(stacks, 'TypeScript');
      }
      const scripts = pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};
      for (const name of ['check', 'test', 'lint', 'typecheck', 'build']) {
        if (typeof scripts[name] === 'string' && scripts[name].trim()) {
          pushUnique(checkCommands, name === 'test' ? 'npm test' : `npm run ${name}`);
        }
      }
    }
  }

  const composerPath = path.join(projectDir, 'composer.json');
  const hasArtisan = fs.existsSync(path.join(projectDir, 'artisan'));
  if (fs.existsSync(composerPath) || hasArtisan) {
    pushUnique(stacks, 'PHP');
    if (hasArtisan) {
      pushUnique(stacks, 'Laravel');
      pushUnique(checkCommands, 'php artisan test');
    }
    if (fs.existsSync(composerPath)) {
      const composer = safeReadJson(composerPath);
      const scripts = composer && typeof composer.scripts === 'object' ? composer.scripts : {};
      for (const name of ['check', 'test', 'lint', 'analyse', 'phpstan']) {
        if (scripts[name]) {
          pushUnique(checkCommands, `composer ${name}`);
        }
      }
    }
  }

  const pyprojectPath = path.join(projectDir, 'pyproject.toml');
  if (fs.existsSync(pyprojectPath)) {
    pushUnique(stacks, 'Python');
    const content = safeReadText(pyprojectPath);
    if (/\bpytest\b/.test(content)) {
      pushUnique(checkCommands, 'pytest');
    }
    if (/\bruff\b/.test(content)) {
      pushUnique(checkCommands, 'ruff check');
    }
  }

  if (fs.existsSync(path.join(projectDir, 'go.mod'))) {
    pushUnique(stacks, 'Go');
    pushUnique(checkCommands, 'go test ./...');
  }

  if (fs.existsSync(path.join(projectDir, 'Cargo.toml'))) {
    pushUnique(stacks, 'Rust');
    pushUnique(checkCommands, 'cargo test');
  }

  const makefilePath = path.join(projectDir, 'Makefile');
  if (fs.existsSync(makefilePath)) {
    pushUnique(stacks, 'Make');
    const content = safeReadText(makefilePath);
    for (const target of ['check', 'test', 'lint']) {
      if (new RegExp(`^${target}:`, 'm').test(content)) {
        pushUnique(checkCommands, `make ${target}`);
      }
    }
  }

  return { stacks, checkCommands };
}

export function renderIssueTrackerDoc({ repoSlug, skillsMode = 'copy' }) {
  const target = repoSlug || '<owner/repo>';
  const protocolPath = skillsMode === 'none'
    ? '~/.agents/skills/registrar-nota/PROTOCOL.md'
    : '.agents/skills/registrar-nota/PROTOCOL.md';

  return `# Issue Tracker: GitHub Issues

Los specs, tickets, bugs y mejoras de este **Proyecto** viven como **GitHub Issues** en \`${target}\`, gestionados mediante el CLI oficial \`gh\`, la **Extensión** \`roadmap\` y los **Skills** \`issue-grouping\`, \`to-spec\`, \`to-tickets\`, \`implement\`, \`ship\` y \`roadmap\`.

## Convenciones Operativas (\`gh\` CLI)

- **Verificar repositorio objetivo (obligatorio al iniciar sesión)**:
  \`\`\`bash
  gh repo view --json nameWithOwner
  \`\`\`
  Debe devolver \`${target}\`.
- **Crear issue**:
  \`\`\`bash
  gh issue create --title "..." --body "$(cat <<'EOF'
  ...
  EOF
  )"
  \`\`\`
- **Leer un issue**:
  \`\`\`bash
  gh issue view <number> --json number,title,body,labels,comments
  \`\`\`
- **Sub-issues (Spec → Tickets)**:
  \`\`\`bash
  gh issue create --parent <parent> --title "..." --body "..."
  # o después de crearlo:
  gh issue edit <parent> --add-sub-issue <child>
  \`\`\`
  Incluye \`Part of #<parent>\` al inicio del cuerpo del ticket hijo como respaldo legible.
- **Dependencias de bloqueo (\`Blocked by\`)**:
  \`\`\`bash
  gh issue create --blocked-by <n1>,<n2> --title "..." --body "..."
  # o después de crearlo:
  gh issue edit <child> --add-blocked-by <blocker>
  \`\`\`
- **Comentar y cerrar un issue**:
  Publica primero el resumen de resolución (\`gh issue comment <number> --body "..."\`) y después cierra (\`gh issue close <number> --reason completed\`).

## Pull Requests como Superficie de Triage

**PRs as a request surface: no.**

## Agrupación en Milestones

- Los tickets ejecutables se agrupan en Milestones ordenados (\`NN · <Grupo>\`) siguiendo el **Skill** \`issue-grouping\`, conservando \`parent\`, \`blockedBy\` y las etiquetas de [triage-labels.md](triage-labels.md).
- El issue **Spec padre** lleva la etiqueta \`spec\` y permanece sin Milestone.
- Cierra un Milestone cuando todos sus tickets estén completados (\`open_issues == 0\` y \`closed_issues > 0\`).

## Bandeja de Notas de Revisión (\`nota-revision\`)

Los hallazgos capturados durante exploración o análisis se almacenan en una **Bandeja de Notas** *append-only* gestionada por \`/registrar-nota\` y \`/notas-a-tickets\` siguiendo \`${protocolPath}\` (incluyendo fallback local offline).

## Referencias para Otros Skills

- **"publish to the issue tracker"** (\`/to-spec\`, \`/to-tickets\`) → \`gh issue create\`, sub-issues / \`blocked-by\` nativos, \`--milestone "NN · <Grupo>"\` y etiqueta \`spec\` al Spec padre.
- **"fetch the relevant ticket"** (\`/implement\`, \`/triage\`) → \`gh issue view <n> --json number,title,body,labels,comments\`.
`;
}

export function renderTriageLabelsDoc() {
  const rows = CANONICAL_LABELS
    .filter((label) => TRIAGE_ROLES.has(label.name))
    .map((label) => `| ${TRIAGE_ROLES.get(label.name)} | \`${label.name}\` | ${label.description}. |`)
    .join('\n');

  const auxBullets = CANONICAL_LABELS
    .filter((label) => !TRIAGE_ROLES.has(label.name))
    .map((label) => `- \`${label.name}\`: ${label.description}.`)
    .join('\n');

  return `# Triage Labels

Los **Skills** de \`mattpocock/skills\` usan cinco roles canónicos de triage. Esta tabla los mapea a las etiquetas estándar en GitHub Issues.

| Rol en mattpocock/skills | Etiqueta en GitHub | Significado |
| :--- | :--- | :--- |
${rows}

Etiquetas auxiliares del flujo de \`roadmap\` e \`issue-grouping\`:

${auxBullets}
`;
}

export function renderCodingStandardsDoc({ projectName }) {
  const label = projectName || 'este Proyecto';
  return `# Coding Standards (revisión)

Criterios de juicio usados por \`code-review\` en \`${label}\`. Las reglas mecánicas viven en el linter, análisis estático y suite de pruebas del repositorio.

## Diseño y simplicidad

- Mantén los cambios acotados al alcance del ticket; evita abstracciones especulativas.
- Prefiere módulos pequeños con límites claros y pruebas sobre sus interfaces públicas.
- Reutiliza fuentes únicas de configuración y constantes en lugar de duplicar literales.

## Vocabulario y contratos

- Mantén consistencia con el dominio del **Proyecto** y con sus documentos de arquitectura (\`GLOSSARY.md\` / ADRs si existen).
- Actualiza documentación y pruebas junto con el comportamiento público que cambie.
`;
}

export function renderAgentsManagedBlock({
  repoSlug,
  skillsMode = 'copy',
  hasCodingStandards = false,
  checkCommands = [],
  skillNames = ['roadmap', 'ship', 'issue-grouping', 'registrar-nota', 'notas-a-tickets'],
}) {
  const target = repoSlug || '<owner/repo>';
  const lines = [
    AINV_START_MARKER,
    '## Navegación (`ainv`)',
    '',
    `- **Issue tracker y triage**: [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) (\`${target}\` vía \`gh\`, \`PRs as a request surface: no\`) · [docs/agents/triage-labels.md](docs/agents/triage-labels.md).`,
  ];

  if (hasCodingStandards) {
    lines.push('- **Estándares de código (revisión)**: [CODING_STANDARDS.md](CODING_STANDARDS.md) *(leído en `code-review`)*.');
  }

  if (skillsMode !== 'none' && skillNames.length > 0) {
    const listed = skillNames.map((name) => `\`/${name}\``).join(', ');
    lines.push(`- **Skills del Proyecto**: [.agents/skills/](.agents/skills/) (${listed}).`);
  }

  lines.push('');
  lines.push('## Checks ejecutables');
  lines.push('');
  if (checkCommands.length > 0) {
    lines.push(checkCommands.map((cmd) => `\`${cmd}\``).join(' · '));
  } else {
    lines.push('_(Ajusta aquí los comandos reales de lint, test y verificación del Proyecto.)_');
  }
  lines.push(AINV_END_MARKER);

  return lines.join('\n');
}

export function renderNewAgentsMd({ projectName, stacks = [], managedBlock }) {
  const title = projectName || 'Proyecto';
  const summary = stacks.length > 0
    ? `**Proyecto** (${stacks.join(', ')}) equipado con el flujo agéntico de \`ainv\`.`
    : '**Proyecto** equipado con el flujo agéntico de `ainv`.';

  return `# ${title}\n\n${summary}\n\n${managedBlock}\n`;
}

export function mergeAgentsMd(existing, managedBlock, meta = {}) {
  if (existing === null || existing === undefined) {
    return {
      status: 'create',
      content: renderNewAgentsMd({
        projectName: meta.projectName,
        stacks: meta.stacks,
        managedBlock,
      }),
    };
  }

  const startIdx = existing.indexOf(AINV_START_MARKER);
  const endIdx = existing.indexOf(AINV_END_MARKER);

  if ((startIdx === -1) !== (endIdx === -1) || (startIdx !== -1 && endIdx < startIdx)) {
    return {
      status: 'conflict',
      content: existing,
    };
  }

  if (startIdx !== -1 && endIdx !== -1) {
    const before = existing.slice(0, startIdx);
    const after = existing.slice(endIdx + AINV_END_MARKER.length);
    const currentBlock = existing.slice(startIdx, endIdx + AINV_END_MARKER.length);
    if (currentBlock === managedBlock) {
      return {
        status: 'unchanged',
        content: existing,
      };
    }
    return {
      status: 'merge',
      content: `${before}${managedBlock}${after}`,
    };
  }

  const trimmedEnd = existing.replace(/\s*$/, '');
  const separator = trimmedEnd.length > 0 ? '\n\n' : '';
  return {
    status: 'merge',
    content: `${trimmedEnd}${separator}${managedBlock}\n`,
  };
}
