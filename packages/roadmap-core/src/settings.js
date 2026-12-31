'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_CONFIG } = require('./treeModel');

const STRING_KEYS = ['repository', 'baseBranch', 'inProgressLabel', 'blockedLabel', 'readyForAgentLabel', 'reviewNotesLabel'];
const NON_EMPTY_STRING_KEYS = [
    'implementCommandTemplate',
    'grillCommandTemplate',
    'triageCommandTemplate',
    'notesToTicketsCommandTemplate',
];
const BOOLEAN_KEYS = ['showClosed', 'showChecklists'];
const POSITIVE_INT_KEYS = ['integrationMaxCommits'];
const STRING_ARRAY_KEYS = ['humanGateLabels', 'triageLabels'];

function cloneDefaults() {
    return {
        ...DEFAULT_CONFIG,
        repository: '',
        humanGateLabels: [...DEFAULT_CONFIG.humanGateLabels],
        triageLabels: [...DEFAULT_CONFIG.triageLabels],
    };
}

function stripJsonc(raw) {
    const src = String(raw);
    let withoutComments = '';
    let i = 0;
    let inString = false;

    while (i < src.length) {
        const ch = src[i];
        const next = src[i + 1];

        if (inString) {
            withoutComments += ch;
            if (ch === '\\' && next !== undefined) {
                withoutComments += next;
                i += 2;
                continue;
            }
            if (ch === '"') {
                inString = false;
            }
            i += 1;
            continue;
        }

        if (ch === '"') {
            inString = true;
            withoutComments += ch;
            i += 1;
            continue;
        }

        if (ch === '/' && next === '/') {
            i += 2;
            while (i < src.length && src[i] !== '\n') {
                i += 1;
            }
            continue;
        }

        if (ch === '/' && next === '*') {
            i += 2;
            while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
                i += 1;
            }
            i += 2;
            continue;
        }

        withoutComments += ch;
        i += 1;
    }

    // Remove trailing commas outside strings before } or ]
    let result = '';
    i = 0;
    inString = false;
    while (i < withoutComments.length) {
        const ch = withoutComments[i];
        const next = withoutComments[i + 1];

        if (inString) {
            result += ch;
            if (ch === '\\' && next !== undefined) {
                result += next;
                i += 2;
                continue;
            }
            if (ch === '"') {
                inString = false;
            }
            i += 1;
            continue;
        }

        if (ch === '"') {
            inString = true;
            result += ch;
            i += 1;
            continue;
        }

        if (ch === ',') {
            let j = i + 1;
            while (j < withoutComments.length && /\s/.test(withoutComments[j])) {
                j += 1;
            }
            if (withoutComments[j] === '}' || withoutComments[j] === ']') {
                i += 1;
                continue;
            }
        }

        result += ch;
        i += 1;
    }

    return result;
}

function parseJsonc(raw) {
    return JSON.parse(stripJsonc(raw));
}

function extractRoadmapConfig(settingsObj) {
    if (!settingsObj || typeof settingsObj !== 'object' || Array.isArray(settingsObj)) {
        return {};
    }

    const overrides = {};

    for (const key of STRING_KEYS) {
        const val = settingsObj[`roadmap.${key}`];
        if (typeof val === 'string') {
            overrides[key] = val.trim();
        }
    }

    for (const key of NON_EMPTY_STRING_KEYS) {
        const val = settingsObj[`roadmap.${key}`];
        if (typeof val === 'string' && val.trim().length > 0) {
            overrides[key] = val.trim();
        }
    }

    for (const key of BOOLEAN_KEYS) {
        const val = settingsObj[`roadmap.${key}`];
        if (typeof val === 'boolean') {
            overrides[key] = val;
        }
    }

    for (const key of POSITIVE_INT_KEYS) {
        const val = settingsObj[`roadmap.${key}`];
        if (typeof val === 'number' && Number.isFinite(val) && Number.isInteger(val) && val >= 1) {
            overrides[key] = val;
        }
    }

    for (const key of STRING_ARRAY_KEYS) {
        const val = settingsObj[`roadmap.${key}`];
        if (Array.isArray(val) && val.every((item) => typeof item === 'string' && item.trim().length > 0)) {
            overrides[key] = val.map((item) => item.trim());
        }
    }

    return overrides;
}

function loadProjectRoadmapConfig(projectDir) {
    const defaults = cloneDefaults();
    if (!projectDir) {
        return defaults;
    }
    const settingsPath = path.join(projectDir, '.vscode', 'settings.json');
    if (!fs.existsSync(settingsPath)) {
        return defaults;
    }
    try {
        const raw = fs.readFileSync(settingsPath, 'utf8');
        const parsed = parseJsonc(raw);
        return {
            ...defaults,
            ...extractRoadmapConfig(parsed),
        };
    } catch {
        return defaults;
    }
}

module.exports = {
    stripJsonc,
    parseJsonc,
    extractRoadmapConfig,
    loadProjectRoadmapConfig,
};
