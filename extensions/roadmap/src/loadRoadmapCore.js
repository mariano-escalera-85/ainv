'use strict';

const fs = require('node:fs');
const path = require('node:path');

function resolveRoadmapCorePath() {
    const vendored = path.join(__dirname, '..', 'vendor', 'roadmap-core');
    if (fs.existsSync(path.join(vendored, 'src', 'index.js'))) {
        return vendored;
    }
    return path.resolve(__dirname, '..', '..', '..', 'packages', 'roadmap-core');
}

const core = require(resolveRoadmapCorePath());

module.exports = {
    ...core,
    resolveRoadmapCorePath,
};
