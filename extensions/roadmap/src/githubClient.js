'use strict';

const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const MAX_BUFFER = 20 * 1024 * 1024;
const GRAPHQL_FEATURES = 'sub_issues,issue_types';

const ROADMAP_QUERY = `
query($owner: String!, $repo: String!, $cursor: String, $includeMilestones: Boolean!) {
  repository(owner: $owner, name: $repo) {
    milestones(first: 50, orderBy: { field: NUMBER, direction: ASC }) @include(if: $includeMilestones) {
      nodes {
        number
        title
        state
        openIssues: issues(states: OPEN) { totalCount }
        closedIssues: issues(states: CLOSED) { totalCount }
      }
    }
    issues(first: 100, after: $cursor, orderBy: { field: CREATED_AT, direction: ASC }) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        number
        title
        state
        stateReason
        url
        body
        updatedAt
        milestone {
          number
          title
          state
        }
        labels(first: 15) {
          nodes {
            name
            color
          }
        }
        assignees(first: 5) {
          nodes {
            login
          }
        }
        parent {
          number
        }
        subIssuesSummary {
          total
          completed
        }
        blockedBy(first: 20) {
          nodes {
            number
            state
            title
          }
        }
        blocking(first: 20) {
          nodes {
            number
            state
            title
          }
        }
      }
    }
  }
}
`;

async function runGh(args, cwd) {
    const { stdout } = await execFileAsync('gh', args, {
        cwd: cwd || process.cwd(),
        maxBuffer: MAX_BUFFER,
        encoding: 'utf8',
    });
    return stdout;
}

function runGhWithStdin(args, input, cwd) {
    return new Promise((resolve, reject) => {
        const proc = spawn('gh', args, {
            cwd: cwd || process.cwd(),
            stdio: ['pipe', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        proc.stdout.on('data', (chunk) => {
            stdout += chunk.toString('utf8');
        });
        proc.stderr.on('data', (chunk) => {
            stderr += chunk.toString('utf8');
        });
        proc.on('error', reject);
        proc.on('close', (code) => {
            if (code === 0) {
                resolve(stdout);
            } else {
                reject(new Error((stderr || stdout || `gh exited with code ${code}`).trim()));
            }
        });
        proc.stdin.end(input, 'utf8');
    });
}

function parseRepoSlug(slug) {
    const clean = String(slug || '').trim();
    const parts = clean.split('/');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error(`Formato de repositorio inválido: "${clean}". Usa owner/repo.`);
    }
    return {
        owner: parts[0],
        repo: parts[1],
        nameWithOwner: `${parts[0]}/${parts[1]}`,
        url: `https://github.com/${parts[0]}/${parts[1]}`,
    };
}

async function detectRepository(cwd) {
    const raw = await runGh(['repo', 'view', '--json', 'nameWithOwner,url'], cwd);
    const parsed = JSON.parse(raw);
    return {
        ...parseRepoSlug(parsed.nameWithOwner),
        url: parsed.url || `https://github.com/${parsed.nameWithOwner}`,
    };
}

function normalizeIssueNode(node) {
    return {
        number: node.number,
        title: node.title,
        state: node.state,
        stateReason: node.stateReason || null,
        url: node.url,
        body: node.body || '',
        updatedAt: node.updatedAt || null,
        milestone: node.milestone || null,
        labels: (node.labels && Array.isArray(node.labels.nodes)) ? node.labels.nodes : [],
        assignees: (node.assignees && Array.isArray(node.assignees.nodes))
            ? node.assignees.nodes.map((a) => a.login)
            : [],
        parentNumber: node.parent ? node.parent.number : null,
        subIssuesSummary: node.subIssuesSummary || { total: 0, completed: 0 },
        blockedBy: (node.blockedBy && Array.isArray(node.blockedBy.nodes)) ? node.blockedBy.nodes : [],
        blocking: (node.blocking && Array.isArray(node.blocking.nodes)) ? node.blocking.nodes : [],
    };
}

async function fetchRoadmapData({ owner, repo, cwd }) {
    const repository = {
        owner,
        repo,
        nameWithOwner: `${owner}/${repo}`,
        url: `https://github.com/${owner}/${repo}`,
    };

    const milestones = [];
    const issues = [];
    let cursor = null;
    let page = 0;

    while (page < 20) {
        const includeMilestones = page === 0;
        const args = [
            'api', 'graphql',
            '-H', `GraphQL-Features: ${GRAPHQL_FEATURES}`,
            '-f', `owner=${owner}`,
            '-f', `repo=${repo}`,
            '-F', `includeMilestones=${includeMilestones ? 'true' : 'false'}`,
            '-f', `query=${ROADMAP_QUERY}`,
        ];
        if (cursor) {
            args.push('-f', `cursor=${cursor}`);
        }

        const raw = await runGh(args, cwd);
        const res = JSON.parse(raw);
        if (res.errors && res.errors.length > 0) {
            throw new Error(res.errors.map((e) => e.message).join(' | '));
        }

        const repoNode = res.data && res.data.repository;
        if (!repoNode) {
            throw new Error(`No se pudo leer el repositorio ${owner}/${repo}.`);
        }

        if (includeMilestones && repoNode.milestones && Array.isArray(repoNode.milestones.nodes)) {
            milestones.push(...repoNode.milestones.nodes);
        }

        const issueConn = repoNode.issues || { nodes: [], pageInfo: { hasNextPage: false } };
        for (const node of issueConn.nodes || []) {
            if (node) {
                issues.push(normalizeIssueNode(node));
            }
        }

        if (!issueConn.pageInfo || !issueConn.pageInfo.hasNextPage || !issueConn.pageInfo.endCursor) {
            break;
        }
        cursor = issueConn.pageInfo.endCursor;
        page += 1;
    }

    return {
        repository,
        milestones,
        issues,
        fetchedAt: new Date().toISOString(),
    };
}

async function fetchIssueDetails({ owner, repo, number, cwd }) {
    const raw = await runGh([
        'issue', 'view', String(number),
        '--repo', `${owner}/${repo}`,
        '--json', 'number,title,body,state,stateReason,url,author,createdAt,labels,assignees,milestone,updatedAt,comments',
    ], cwd);
    return JSON.parse(raw);
}

async function closeIssue({ owner, repo, number, cwd }) {
    await runGh([
        'issue', 'close', String(number),
        '--repo', `${owner}/${repo}`,
        '--reason', 'completed',
    ], cwd);
}

async function reopenIssue({ owner, repo, number, cwd }) {
    await runGh([
        'issue', 'reopen', String(number),
        '--repo', `${owner}/${repo}`,
    ], cwd);
}

async function commentIssue({ owner, repo, number, body, cwd }) {
    await runGh([
        'issue', 'comment', String(number),
        '--repo', `${owner}/${repo}`,
        '--body', body,
    ], cwd);
}

async function toggleLabel({ owner, repo, number, label, hasLabel, cwd }) {
    const flag = hasLabel ? '--remove-label' : '--add-label';
    await runGh([
        'issue', 'edit', String(number),
        '--repo', `${owner}/${repo}`,
        flag, label,
    ], cwd);
}

async function toggleChecklistItem({ owner, repo, number, body, lineIndex, checked, cwd }) {
    const lines = String(body || '').split(/\r?\n/);
    if (lineIndex < 0 || lineIndex >= lines.length) {
        throw new Error(`Índice de línea fuera de rango para checklist en #${number}.`);
    }
    const pattern = /^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/;
    const match = lines[lineIndex].match(pattern);
    if (!match) {
        throw new Error(`La línea seleccionada en #${number} ya no es un ítem de checklist.`);
    }
    lines[lineIndex] = `${match[1]}[${checked ? 'x' : ' '}]${match[3]}`;
    const updatedBody = lines.join('\n');

    await runGhWithStdin([
        'issue', 'edit', String(number),
        '--repo', `${owner}/${repo}`,
        '--body-file', '-',
    ], updatedBody, cwd);
    return updatedBody;
}

module.exports = {
    parseRepoSlug,
    detectRepository,
    fetchRoadmapData,
    fetchIssueDetails,
    closeIssue,
    reopenIssue,
    commentIssue,
    toggleLabel,
    toggleChecklistItem,
};
