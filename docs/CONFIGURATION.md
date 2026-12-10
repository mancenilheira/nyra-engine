# Configuration and implementation limits

[Documentation index](../README.md)

These are defaults and bounds in the checked-in code, not recommended service quotas. Most modules receive options directly. No `.env` loader or production configuration is included.

## State, dialogue and scheduling

| Setting | Current value | Source |
| --- | --- | --- |
| Serialized repository payload | At most 240,000 bytes | `runtime-store` |
| Scope/kind/ID component | At most 256 characters | `runtime-store` |
| Update retries | Four attempts by default | `runtime-store` |
| Adapter list | At most 100 rows in current adapters | `runtime-store` |
| Dialogue lanes | Eight; 30-minute TTL | `group-dialogue` |
| Dialogue lane | At most 24,000 serialized bytes | `group-dialogue` |
| Recent literal events | Move eight to summary after exceeding 16 | `group-dialogue` |
| Literal summary segment | At most 24 records, also subject to byte cap | `group-dialogue` |
| Prompt evidence budget | 20,000 bytes by default | `dialogueEvidence` |
| Nearby cross-speaker evidence | Up to six records / 6,000 bytes / two minutes | `nearbyDialogue` |
| Group debounce | 650 ms by default | `createGroupRuntime` |
| Incoming group text and quoted text | Sliced to 4,000 characters during event parsing | `eventFromMessage` |
| Fragment burst | Same actor, quote and media; 1,500 ms window; at most 16 fragments / 4,000 characters | `group-runtime` |
| Queued group work | Reject when 24 items are already queued | `group-runtime` |
| Stale queued work | Skip after 45 seconds | `group-runtime` |
| Sticker progress delay | 2,000 ms by default | `createGroupRuntime` |

The context caps may evict information. They are not a durability or full-history guarantee. The clocks, queues and caches also have different scopes; inspect them before running several replicas.

The input slice is especially important: a condition beyond character 4,000 can be lost before dialogue storage. This release does not claim arbitrary-length group input preservation. Integrators should reject, split or explicitly disclose oversized inputs before invoking this parser.

## Tasks and evidence

| Setting | Current value |
| --- | --- |
| Task goal | Non-empty; at most 3,000 characters |
| Plan size | One to eight steps |
| Step dependencies | Indices of earlier steps only |
| Task calls | Default eight, capped at twelve |
| Step attempts | At most two |
| Task lifetime | 24 hours from creation |
| Approval TTL | Default five minutes; maximum five minutes |
| Tool timeout | Default 12 seconds; configured range 1 to 120,000 ms |
| Daily tool-call budget | Default 80; repository-backed |
| Writes | Forbidden unless the task permits writes and has valid plan-bound approval |
| Journal | At most 24 events; 180,000-byte record budget |
| Journal text | Input 1,600 characters; output 1,800; hashes retained |
| Journal receipts | Up to four per event |
| Journal feedback link | Same actor, within 30 minutes |

These limits are enforced at different points. A reservation can be consumed even if a subsequent claim loses a race. This conservative accounting favors an upper bound over reclaiming every unused allowance.

## Provider reservations

The generic provider budget uses UTC day/month keys. It rejects clock rollback, corrupt counters, disabled accounts and active cooldowns. `dailyCalls`, `dailyUnits` and units per reservation must be finite and positive. Monthly and per-minute bounds are optional; a finite per-minute value cannot exceed 60 in this implementation.

`fail` disables accounts for HTTP 401, 403 or 404. HTTP 402 and 429 set a 24-hour cooldown; other statuses use five minutes. This is a conservative local policy, not a reading of the provider's actual reset time.

### Cloudflare review adapter

Disabled by default. An eligible account needs a token, a 32-hex account ID and `freeConfirmed: true`. The default model is `@cf/qwen/qwen3-30b-a3b-fp8`. Current defaults reserve 100 neurons per attempted review with 60 calls and 6,000 neurons per day; configured caps are 80 calls and 8,000 neurons.

The estimate comes from a dated tariff assumption embedded in the source. **It is not a current pricing guarantee.** Recheck the provider's model, pricing and tokenization assumptions before enabling it. Merely editing the model name can invalidate the reservation bound.

### Exa search adapter

Disabled by default. Current defaults are 40 calls across the configured search budget, 20 per account per day and 6,000,000 locally accounted monthly micro-units per account. At most two distinct keys enter the Exa slot list. Stable account labels keep key rotation from resetting accounting; unknown accounts share a ceiling.

These internal accounting units and caps are not free-credit promises. Tavily and Exa are retrieval integrations; neither is automatically activated by importing the package.

### Model lifecycle

Modes are `off`, `observe` and `guarded`; default `observe`. Discovery defaults to daily with a minimum configured interval of one hour. Guarded reconciliation allows at most three probes per refresh. Error retry scheduling uses a five-minute delay. Callback implementations own network credentials, persistence and capability qualification.

## Locale and identity

Pass a timezone explicitly where supported. Some inherited modules default to Brazilian zones. Portuguese control phrases, aliases and social heuristics remain in the runtime. `Operador` is a display label; authority depends on trusted transport identity.

Do not expose configuration mutation to untrusted model output. Use the public demo as a test fixture, not as a secure deployment configuration.
