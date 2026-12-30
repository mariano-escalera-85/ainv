'use strict';

const { spawn } = require('node:child_process');
const {
    runGh,
    parseRepoSlug,
    detectRepository,
    fetchRoadmapData,
} = require('./loadRoadmapCore');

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
