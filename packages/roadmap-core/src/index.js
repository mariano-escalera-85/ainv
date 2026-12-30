'use strict';

const treeModel = require('./treeModel');
const settings = require('./settings');
const githubReadClient = require('./githubReadClient');
const markdownFormatter = require('./markdownFormatter');

module.exports = {
    ...treeModel,
    ...settings,
    ...githubReadClient,
    ...markdownFormatter,
};
