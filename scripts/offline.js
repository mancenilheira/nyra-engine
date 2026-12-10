'use strict';
// Imported before each suite: a fixture must inject its own transport.
const deny = () => { throw new Error('Offline suite attempted real network access'); };
globalThis.fetch = deny;
for (const name of ['http', 'https']) {
    const mod = require(`node:${name}`);
    mod.request = deny;
    mod.get = deny;
}
for (const name of ['connect', 'createConnection']) require('node:net')[name] = deny;
require('node:tls').connect = deny;
