'use strict';
const { createRepository, createMemoryAdapter, createGroupRuntime } = require('..');
const { DEFAULT_POLICY } = require('../src/nyra/group-governance');

async function main() {
    const repository = createRepository(createMemoryAdapter());
    const group = '120000000000000@g.us', owner = '5511999999999@s.whatsapp.net';
    await repository.update(`group:${group}`, 'governance', 'policy', () => ({
        policy: { ...DEFAULT_POLICY, mode: 'active', audience: 'mentioned' }, history: []
    }));
    const runtime = createGroupRuntime({ repository, ownerId: owner, enabled: true, debounceMs: 0,
        respond: async context => {
            console.log('Context:', JSON.stringify({ kind: context.environment.kind, text: context.event.text }));
            return 'Offline demonstration: message received. No model was called.';
        }
    });
    const socket = { sendMessage: async (_group, payload) => {
        console.log('Delivery:', payload.text);
        return { key: { id: 'synthetic-receipt-1' } };
    } };
    await runtime.handle({ key: { id: 'synthetic-input-1', remoteJid: group, participant: owner },
        message: { conversation: 'Nyra, oi!' } }, socket);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
