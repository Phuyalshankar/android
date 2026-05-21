'use strict';

const UniversalUIImporter = require('./UniversalUIImporter');
// Note: InteractionLogicBridge optional छ, यसैले यहाँ include गरिएन

module.exports = {
    UniversalUIImporter,
    
    createImporter: (dolphinInstance) => new UniversalUIImporter(dolphinInstance),
    
    version: '1.0.0',
    description: 'Universal UI Importer for Titan Render Engine'
};