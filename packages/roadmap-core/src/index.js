'use strict';

const treeModel = require('./treeModel');
const settings = require('./settings');

module.exports = {
    ...treeModel,
    ...settings,
};
