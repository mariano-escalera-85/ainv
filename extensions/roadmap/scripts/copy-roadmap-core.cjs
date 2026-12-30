'use strict';

const fs = require('node:fs');
const path = require('node:path');

const CORE_ROOT = path.resolve(__dirname, '..', '..', '..', 'packages', 'roadmap-core');

function copyRoadmapCore(destExtDir) {
    const vendorCoreDir = path.join(destExtDir, 'vendor', 'roadmap-core');
    fs.mkdirSync(vendorCoreDir, { recursive: true });
    for (const entry of ['package.json', 'src']) {
        fs.cpSync(path.join(CORE_ROOT, entry), path.join(vendorCoreDir, entry), { recursive: true });
    }
}

module.exports = {
    CORE_ROOT,
    copyRoadmapCore,
};
