# API contracts

[Documentation index](../README.md) | [All module exports](MODULES.md)

The API is experimental. The root `index.js` exports storage helpers and selected factories. Other modules are imported by path. The generated inventory describes actual exports; it does not guarantee compatibility across future 0.x releases.

## Repository

```js
const { createRepository, createMemoryAdapter } = require('..');
const repository = createRepository(createMemoryAdapter());
const initial = await repository.read('room-a', 'state', 'current');
// { revision: 0, payload: null }
await repository.cas('room-a', 'state', 'current', initial.revision, { count: 1 });
await repository.update('room-a', 'state', 'current', old => ({ count: old.count + 1 }));
```

| Method | Result and contract |
| --- | --- |
| `read(scope, kind, id)` | Row containing `revision` and `payload`; missing rows start at revision zero |
| `cas(scope, kind, id, revision, payload)` | New row on matching revision, `null` on conflict |
| `update(scope, kind, id, transform, attempts=4)` | Retries a pure transform; throws when conflict attempts are exhausted |
| `list(scope, kind)` | Adapter-provided bounded list; current adapters return at most 100 records |

The adapter must preserve atomicity for CAS. An asynchronous read followed by an unconditional write is not an equivalent implementation. `clone` uses JSON serialization, so values must be JSON-compatible; this is not a general object store for functions, typed arrays or arbitrary class instances.

Payloads are limited to 240,000 serialized bytes. Keys reject control characters and components longer than 256 characters. Payload validation rejects prototype-related property names. These checks do not replace database authorization.

## Group runtime

```js
const { createGroupRuntime } = require('..');
const runtime = createGroupRuntime({
  repository,
  ownerId: 'IDENTITY_FROM_TRUSTED_TRANSPORT',
  botIds: () => [],
  enabled: true,
  debounceMs: 650,
  now: Date.now,
  respond: async context => 'A response supplied by the integration'
});
```

| Input | Responsibility |
| --- | --- |
| `repository` | State persistence and atomic revisions |
| `ownerId`, `botIds` | Verified identity references supplied by trusted application code |
| `interpretOrder`, `interpretIntent` | Optional interpretation callbacks; their output is still validated by runtime logic |
| `respond` | Final response generation; provider invocation and review wiring belong here |
| `analyze` | Optional media-analysis integration |
| `tools`, `renderSticker`, `download` | Explicit capabilities; no renderer is bundled |
| `now`, `timeZone` | Clock and presentation context |
| `enabled` | Explicit runtime activation; does not bypass group policy |

The returned object exposes `handle(message, socket)`, `governance` and `stats()`. Stats describe process-local work and cached media references. A socket normally supplies `sendMessage`; metadata questions may call `groupMetadata`.

The response context includes the current event, actor, policy, lane, available tools, time and relevant evidence. Do not leak the whole private state into a group prompt. See [the working offline example](../examples/group.js) and [the regression suite](../tools/nyra-group-screenshot-regression-test.js).

## Response contracts

`group-response` exports system/message builders, completion options, parsing, draft review and repair helpers. Structured social responses use `act` and `reply`; allowed acts are `acknowledge`, `answer`, `clarify`, `banter`, `boundary` and `repair`. The act is descriptive, not permission to execute a tool.

`parseGroupResponse` rejects invalid JSON, unknown fields, unsupported acts, missing/empty text and overlong replies. `groupDraftReview` applies heuristics to detect known attribution, constraint and voice problems. Neither function proves that a statement is true. The caller must enforce call budgets and decide what to do when generation or review fails.

## Task engine

Import `createTaskEngine` from `src/nyra/task-engine`. Tools expose `effect: 'read' | 'write'`, `validate(args)` and `execute(args, context)`.

| Method | Purpose |
| --- | --- |
| `create(scope, goal, plan, constraints)` | Validate and persist a new plan |
| `get(scope, id)` / `list(scope)` | Retrieve scoped task records |
| `revise(scope, id, expectedHash, goal, plan)` | Replace a ready plan before any execution; clears approval |
| `approve(scope, id, expectedHash, ttlMs)` | Attach expiring approval to the exact plan |
| `cancel(scope, id)` | Cancel further work and clear approval |
| `runNext(scope, id)` | Claim and execute one eligible step |
| `recover(scope, id)` | Mark expired executing leases as failed reads or uncertain writes |
| `hash(task)` | Digest of execution-relevant plan fields |

Execution context includes `scope`, `taskId`, `operationId`, `signal`, `now` and completed `priorResults`. Tools should honor cancellation and use operation IDs for downstream idempotency. A cancelled or timed-out promise cannot physically undo a remote side effect.

## Memory ledger

`createMemoryLedger({ repository, now, verifyEvidence })` returns `record`, `forget` and `recall`. The verifier defaults to rejecting evidence; integrations must provide a meaningful check.

Memory kinds are `fact`, `preference`, `episode`, `hypothesis`, `procedure` and `constraint`. Evidence identifies a user message, tool receipt or document. Superseding a record marks it superseded and invalidates dependent records; forgetting removes selected records and their descendants while retaining tombstones.

The canonical scope and internal scopes are protected from ordinary ledger writes. `stageMemoryCandidate` locates a literal quote in a supplied user message and stages a candidate. It does not establish the truth of the proposal or automatically approve it. Recall is bounded and lexical in this implementation, not a bundled vector database.

## Experience journal

`createExperienceJournal({ repository, now })` returns `record`, `evidence`, `findEvidence` and `observeOutcome`.

A record requires scope, ID, actor, input, output and `delivered: true`. A conflicting reuse of an ID is rejected. Saved fields include text hashes, bounded text, origin, receipts and an unevaluated outcome. Repeated identical delivery records are idempotent. A possible user correction remains unverified feedback until another mechanism evaluates it.

## Learning gate

`evaluateLesson(lesson, cases, { approvedBy, now })` evaluates a supplied validation artifact. `hasApprovedEvaluation` checks it; `revokeLesson` invalidates it. The gate binds approval to lesson content and rejects overlap with known training examples.

It expects at least three distinct held-out cases, no declared critical failures, non-regression and at least one improvement. Conditional lessons need relevant, irrelevant and counterevidence cases. The approval marker must come from an authenticated operator workflow. The gate does not run an independent judge or train model weights.

## Provider budget

`createProviderBudget({ repository, now })` returns `reserve(options)` and `fail(provider, account, status)`. Reservations track calls, abstract units, monthly units and recent starts per provider/account identity. Units are defined by the caller, not automatically inferred from a bill.

Reserve before the network call. A timeout still consumes the reservation because the provider may have accepted the request. Do not rotate account labels when rotating a key; doing so would fragment accounting.

## Model lifecycle runtime

Import `createModelLifecycleRuntime` from `src/nyra/model-lifecycle-runtime`. Its callbacks are `load`, `save`, `discover`, `qualify`, `probe`, optional `validate`, `apply` and `onError`.

It returns `refresh`, `start`, `stop`, `status` and `mode`. The refresh operation is shared while already running. State is persisted before it is applied; a failed revision-aware save must not win. Stop the scheduler when disposing an integration.

## Error handling

Machine-readable error strings distinguish invalid input, authorization, conflicts, budgets and ambiguous effects. Examples include `runtime_revision_conflict`, `task_not_authorized`, `task_claim_conflict`, `provider_clock_rollback`, `provider_budget_exhausted` and `experience_id_conflict`.

Do not catch every error and convert it into success text. Log a sanitized code and stage, preserve an uncertain result, and decide whether retry is safe. [Configuration](CONFIGURATION.md) lists current limits and [security guidance](../SECURITY.md) describes trust boundaries.
