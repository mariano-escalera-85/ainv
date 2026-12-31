'use strict';

const treeModel = require('./treeModel');
const settings = require('./settings');
const githubReadClient = require('./githubReadClient');
const gitReadClient = require('./gitReadClient');
const integrationModel = require('./integrationModel');
const markdownFormatter = require('./markdownFormatter');

module.exports = {
    ...treeModel,
    ...settings,
    ...githubReadClient,
    ...gitReadClient,
    ...integrationModel,
    ...markdownFormatter,
};
