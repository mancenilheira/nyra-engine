# Integration

[Documentation index](../README.md) | [API contracts](API.md)

## Offline entry point

```js
const { createRepository, createMemoryAdapter, createGroupRuntime } = require('./');
const repository = createRepository(createMemoryAdapter());
```

The in-memory adapter is volatile. [examples/group.js](../examples/group.js) configures a synthetic group, supplies a fixed response and captures delivery. Run it with `npm run demo`.

## Transport contract

`createGroupRuntime` begins disabled unless `enabled: true` is explicit. Group policy is separate from that flag. `handle(message, socket)` expects WhatsApp-shaped message keys, actor identifiers, content and references. This package does not establish or authenticate a WhatsApp connection.

Only feed events from a trusted transport. A user-controlled JSON document containing an owner's ID is not an authenticated event. Preserve IDs across retries for deduplication. Supply `sendMessage` on the socket and, when needed, `groupMetadata`.

An ID returned by the socket is a transport receipt. It does not prove that a participant received, read or understood the message. If the underlying service cannot distinguish failed delivery from a lost acknowledgment, retain uncertainty rather than automatically resending.

## Connecting a model

```js
const runtime = createGroupRuntime({
  repository,
  ownerId: verifiedTransportOwnerId,
  enabled: true,
  respond: async context => {
    // Supply an implementation that reserves budget, builds context,
    // calls the provider and validates/reviews the final output.
    return generateReviewedReply(context);
  }
});
```

The identifiers in this snippet are integration placeholders. The example is not a complete provider client. `group-response` supplies prompt construction, parsing and heuristic review; the original bot assembled those components in its application entry point, which is excluded here.

## Storage

Implement the adapter contract described in [API.md](API.md), including atomic compare-and-swap. The existing database adapter assumes the source application's table/RPC contract. Schema installation, migrations, row-level authorization and production access keys are outside this distribution.

Namespace private and group state deliberately. Avoid returning records from another scope through tool callbacks or prompt builders. Choose retention and deletion policies before collecting real conversations.

## Identity and language

`src/nyra/canon.js` is a public demonstration identity with no personal biography. The generic `Operador` label appears in prompts and fixtures. Changing the canon alone will not rename every control alias or translate the Portuguese intent rules.

English-language behavior needs new fixtures and live-model checks; it is not validated by translating documentation. Preserve code identifiers and quoted fixtures when changing prose.

## Deployment checklist

- Authenticate transport events and operator approvals outside the model.
- Configure storage, retention, encryption, backup and secret management.
- Validate write tools and support idempotency using operation IDs.
- Test interrupted sends, lost acknowledgments, restart and uncertain effects.
- Set provider/account budgets and verify current model availability.
- Check cancellation even when a provider or tool ignores an abort signal.
- Evaluate final delivered text with the actual model configuration.
- Audit multi-replica behavior; process-local queues are not distributed locks.

The repository does not ship production infrastructure, a media-rendering worker or audio-sticker support.
