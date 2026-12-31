'use strict';

const GIT_SCHEME = 'roadmap-git';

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
        if (rawPath) {
            normalizeVirtualFilePath(rawPath);
        }
        return {
            ref: '',
            filePath: rawPath ? normalizeVirtualFilePath(rawPath) : '',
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

function createGitContentProvider(readFileAtRef) {
    if (typeof readFileAtRef !== 'function') {
        throw new TypeError('readFileAtRef debe ser una función.');
    }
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
