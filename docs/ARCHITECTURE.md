# Architecture

[Documentation index](../README.md)

## Execution boundaries

The engine is a collection of CommonJS modules. Importing the root exports does not open a network connection or start a bot. Callers provide storage, model functions, tools, transport and clocks. Some module factories can start provider activity when explicitly invoked; tests replace those transports.

| Layer | Modules | Responsibility |
| --- | --- | --- |
| Storage | `runtime-store`, `continuity` | Scoped records, revisions, CAS, compaction coordination |
| Conversation | `group-dialogue`, `group-runtime`, `whatsapp-dispatcher` | Intake, attributed context, queues and delivery |
| Authority | `group-governance`, `command-understanding`, `governance-output` | Owner identity, orders, policy changes and structured decisions |
| Tasks | `assistant-runtime`, `natural-assistant`, `task-engine` | Intent, ambiguity, plans, approval and receipts |
| Memory | `memory-ledger`, `experience-journal`, `compaction` | Evidence, correction, forgetting and bounded history |
| Learning | `core-policy`, `learning-gate` | Conditional lessons, validation and revocation |
| Social behavior | `causal-state`, `trait-policy`, `social-brain`, `group-response` | State signals, prompts and heuristic review |
| Resources | `provider-budget`, `quota-clock`, `model-lifecycle` | Reservations, clock protection and model selection |
| Capabilities | `safe-tools`, `public-tools`, `web-search`, provider clients | Validated operations, retrieval and optional model services |

The modules do not create a single fully assembled agent automatically. The original application supplied additional composition, particularly for the private-chat path and provider SDK integration.

## Group intake and execution

`handle(message, socket)` parses a WhatsApp-shaped event, resolves the actor and consults governance. The transport must already be trusted. Profile names and quoted text are content, not authentication.

Policy checks precede ordinary execution. Incoming message IDs are deduplicated through repository CAS. The runtime identifies quoted messages, direct addresses, media requests, pending questions and eligible continuations. Group and sender references remain attached to the event.

Related fragments can form a bounded burst only when their actor, reply target and media target agree. A topic switch prevents inappropriate merging. Queue capacity and rate checks can reject excess work. Before generation and delivery, the runtime checks current policy and cancellation state again.

The `respond` callback receives context. The integrator decides how to call a model and apply the available response-contract functions. Tools follow their own authorization and receipt path. A successful send is followed by delivery/history persistence; failure to persist after sending must not be treated as a reason to blindly resend.

## Four different identities in one exchange

| Reference | Meaning |
| --- | --- |
| Actor | Who sent the current input |
| Requester | Who asked the engine to act on another message |
| Recipient | Who a generated reply addresses |
| Quoted message | Which prior event supplied the subject |

A verified quoted original can be used as a one-shot reply target. If the original is unavailable, the engine keeps `recipientUnknown` instead of assigning the response to the requester. Prompt projection preserves that uncertainty.

Eligible public messages can enter bounded history with `observedOnly` even when no response is warranted. This supports later cross-speaker references. Observed events cannot by themselves grant continuation permission or authorize a reply merely because they are quoted. Locked mode, owner-only restrictions and ignored-member rules still apply before collection.

## Bounded dialogue state

`group-dialogue` keeps up to eight lanes with a 30-minute TTL. A lane is bounded to 24,000 serialized bytes. When recent events exceed 16 entries, eight are moved into a segment named `summary`; these are still literal records, not generated prose. That segment is limited to 24 records and the combined byte cap.

Eviction increments `omitted`. Evidence projection reports missing records and unavailable quotes. It cannot retrieve evicted content without another source. Nearby cross-speaker retrieval is rule-based and limited to recent records; it is not a general semantic search system.

The compact prompt keeps available human statements and selected recent assistant replies. Before filtering, recipient inference is resolved against original adjacency so that removing an intermediate message does not reassign a reply to a different person.

## Persistent records and concurrency

Records are keyed by `(scope, kind, id)` and contain `revision` and `payload`. CAS either creates a newer revision or returns a conflict. `repository.update` may rerun a transformation, so that transformation must be pure. Sending a message, charging an API or executing a tool inside it would duplicate effects on retry.

`createSerialQueue` orders work within a process. It is not a distributed lock. Multi-replica deployments need an atomic backing adapter and must examine any process-local caches, queues and rate limits. The in-memory adapter cannot provide durability across process restarts.

## Tasks and uncertain effects

Task plans contain up to eight validated steps with dependencies on earlier steps. Write operations are forbidden by default. Approval is bound to the task hash and expires; changing a plan invalidates previous approval.

A step is claimed with CAS before execution. Each attempt has an operation ID and a lease. A failed read can be marked failed. A write whose effect may have started is marked uncertain, including after timeout or interrupted execution. The engine does not promise exactly-once behavior for arbitrary external systems. Integrators should implement idempotency with `operationId` and reconcile uncertain outcomes.

## Evidence and learning

The experience journal admits only records marked delivered by the transport integration. It stores bounded input/output text, hashes, actor, receipts and `delivered_not_evaluated`. Delivery proves neither correctness nor user satisfaction.

Possible corrections are linked to exact messages and same-actor exchanges. Evidence merging avoids increasing confidence from repeated identical records. Lessons carry conditions of applicability and can be revoked. Approval requires structurally valid held-out cases, no declared critical failures and an operator approval marker.

The gate cannot establish that evaluation scores are truthful. The application must authenticate whoever supplies `approvedBy: 'operator'`. A model response containing that string has no authority.

## Retrieval and provider boundaries

Search is a separate capability. A text model that can generate an answer is not automatically a replacement for a retired search-capable service. Provider budgets reserve usage before network I/O and do not refund uncertain timeouts.

Model lifecycle discovery, qualification, probes, persistence and application are injected. `observe` mode does not apply a new selection. `guarded` mode can probe, validate and apply candidates, subject to the configured callbacks. A canary proves only what it tests, not broad model quality.

## Failure surfaces still present

Lexical heuristics can misread sarcasm, negation, sensitive-topic transitions or another language. Social review can replace useful text with a poor fallback. Context eviction is lossy. Provider quotas and schemas change. Transport adapters can report ambiguous delivery. These remain test targets and integration responsibilities, not solved properties of the package.
