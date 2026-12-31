'use strict';

const fs = require('node:fs');
const path = require('node:path');

const GIT_SCHEME = 'roadmap-git';
const WORKING_TREE_REF = 'working-tree';

function resolveContainedPath(repoRoot, filePath) {
    if (!repoRoot || !filePath) return null;
    const rootResolved = path.resolve(repoRoot);
    const diskPath = path.resolve(rootResolved, filePath);
    if (!diskPath.startsWith(rootResolved + path.sep)) {
        return null;
    }
    return diskPath;
}

async function defaultReadWorkingTreeFile({ cwd, filePath }) {
    const diskPath = resolveContainedPath(cwd, filePath);
    if (!diskPath) {
        return '';
    }
    try {
        const realRoot = fs.realpathSync(cwd);
        const realPath = fs.realpathSync(diskPath);
        if (!realPath.startsWith(realRoot + path.sep)) {
            return '';
        }
        if (!fs.statSync(realPath).isFile()) {
            return '';
        }
        return fs.readFileSync(realPath, 'utf8');
    } catch {
        return '';
    }
}

function normalizeVirtualFilePath(filePath) {
    if (typeof filePath !== 'string' || !filePath || filePath.includes('\0')) {
        throw new Error('La ruta de archivo virtual es inválida.');
    }
    const normalized = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized) {
        throw new Error('La ruta de archivo virtual está vacía.');
    }
    const segments = normalized.split('/');
    for (const seg of segments) {
        if (seg === '..') {
            throw new Error(`La ruta de archivo virtual no permite traversal: "${filePath}".`);
        }
    }
    return normalized;
}

function formatGitVirtualUriString({ ref, filePath, repoRoot = '' } = {}) {
    const cleanRef = typeof ref === 'string' ? ref.trim() : '';
    if (!cleanRef || cleanRef.includes('\0')) {
        throw new Error('La referencia para la URI virtual es inválida.');
    }
    const cleanPath = normalizeVirtualFilePath(filePath);
    const cleanRoot = typeof repoRoot === 'string' ? repoRoot : '';
    if (cleanRoot.includes('\0')) {
        throw new Error('La raíz de repositorio para la URI virtual es inválida.');
    }

    const encodedDisplayPath = cleanPath.split('/').map(encodeURIComponent).join('/');
    const params = new URLSearchParams({
        ref: cleanRef,
        path: cleanPath,
        root: cleanRoot,
    });
    return `${GIT_SCHEME}:/${encodedDisplayPath}?${params.toString()}`;
}

function parseGitVirtualUriQuery(query) {
    const raw = typeof query === 'string' ? query.replace(/^\?/, '') : '';
    const params = new URLSearchParams(raw);
    const empty = params.get('empty') === '1';
    if (empty) {
        const rawPath = params.get('path') || '';
        const filePath = rawPath ? normalizeVirtualFilePath(rawPath) : '';
        return {
            ref: '',
            filePath,
            repoRoot: params.get('root') || '',
        };
    }

    const ref = (params.get('ref') || '').trim();
    const rawPath = params.get('path') || '';
    const repoRoot = params.get('root') || '';

    if (ref.includes('\0') || repoRoot.includes('\0')) {
        throw new Error('Parámetros de URI virtual inválidos.');
    }
    const filePath = rawPath ? normalizeVirtualFilePath(rawPath) : '';
    return { ref, filePath, repoRoot };
}

function createGitContentProvider(readFileAtRef, options = {}) {
    if (typeof readFileAtRef !== 'function') {
        throw new TypeError('readFileAtRef debe ser una función.');
    }
    const readWorkingTreeFile = (options && typeof options.readWorkingTreeFile === 'function')
        ? options.readWorkingTreeFile
        : defaultReadWorkingTreeFile;
    return {
        async provideTextDocumentContent(uri) {
            const query = uri && typeof uri.query === 'string' ? uri.query : '';
            let parsed;
            try {
                parsed = parseGitVirtualUriQuery(query);
            } catch {
                return '';
            }
            if (!parsed.ref || !parsed.filePath) {
                return '';
            }
            if (parsed.ref === WORKING_TREE_REF) {
                if (!resolveContainedPath(parsed.repoRoot, parsed.filePath)) {
                    return '';
                }
                const wtContent = await readWorkingTreeFile({
                    cwd: parsed.repoRoot,
                    filePath: parsed.filePath,
                });
                return wtContent == null ? '' : String(wtContent);
            }
            const content = await readFileAtRef({
                cwd: parsed.repoRoot,
                ref: parsed.ref,
                filePath: parsed.filePath,
            });
            return content == null ? '' : String(content);
        },
    };
}

module.exports = {
    GIT_SCHEME,
    normalizeVirtualFilePath,
    formatGitVirtualUriString,
    parseGitVirtualUriQuery,
    createGitContentProvider,
};
