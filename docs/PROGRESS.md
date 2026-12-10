# Progress and remaining work

[Documentation index](../README.md)

Status recorded on December 10, 2026. These are engineering milestones, not a percentage toward consciousness or general intelligence. Public history is consolidated into one initial commit at the maintainer's request; this record preserves the development context.

## Delivered in the public engine

| Milestone | State | Evidence |
| --- | --- | --- |
| Module-only extraction | Shipped | 40 modules, public canon, no original application entry point |
| Open-source distribution | Shipped | MIT license, contribution and security guidance |
| Attributed group history | Implemented and fixture-tested | Actor/requester/recipient separation and unknown-recipient regressions |
| Observation without permission | Implemented and fixture-tested | `observedOnly` does not authorize continuation or quoted participation |
| Natural commands and governance | Implemented for covered Portuguese cases | Contextual-command and natural-assistant suites |
| Budget and model lifecycle controls | Implemented and fixture-tested | Budget reservations, failure handling and registry tests |
| Evidence-gated lessons | Implemented and fixture-tested | Deduplication, held-out artifact checks and revocation |
| Media request isolation | Orchestration tested | Simulated auto, batching and progress tests; renderer excluded |
| Offline tests | Passed | 20 suites, three measured local repetitions |
| Linux CI | Passed on published precursor revisions | Node.js 22/24 jobs; current SHA must be checked in Actions |
| Technical documentation | Shipped with this revision | English API, limits, inventory, comparison, research and raw measurements |

## Incomplete or unvalidated capabilities

| Area | Current limitation | Acceptance criterion for a future change |
| --- | --- | --- |
| Social naturalness | Heuristics and historical live-model failures remain | Repeated held-out dialogue evaluation with human review and category-level results |
| Long-term semantic memory | Public ledger is bounded/lexical; original app composition excluded | Reproducible retrieval/update benchmark with source attribution and deletion checks |
| English behavior | Documentation translated; runtime prompts and fixtures primarily Portuguese | Intent, social and authority tests in English plus live-model evaluation |
| Oversized group input | Event parsing slices text/quotes to 4,000 characters | Explicit oversized-input handling with tests for late negations and conditions |
| Complete private-chat integration | Source bot's monolithic entry point is not distributed | Explicit public adapter with offline intake-to-delivery tests |
| Production transport | No WhatsApp authentication/session included | Independently verified send, retry, disconnect and restart behavior |
| Multi-replica deployment | Process-local queues and caches remain | Concurrent integration tests against an atomic shared store |
| Cross-system performance | No equivalent LangGraph/Letta/Mem0 benchmark run | Same data, model, budgets, grader and tool permissions across systems |
| Provider longevity | Candidate checks cannot guarantee future compatibility | Current catalog/probe tests with controlled rollout and rollback evidence |
| Audio stickers | Not implemented in this package | Supported transport format plus real-device tests; separate renderer design |
| Security assurance | No independent audit | Threat-model review, adversarial tests and review of adapter authorization |

## Priority order

First, make the public integration boundary easier to exercise without recreating the original monolith. Then expand behavioral evaluation around memory updates, ambiguous authorship and valid requests after refusals. Broader language support and transport-independent APIs should follow tested contracts rather than global string replacement.

Each improvement needs a falsifiable criterion. For example, a candidate memory change should preserve source attribution, handle a correction and not resurrect a forgotten descendant. A proposed voice change should be assessed for meaning preservation as well as style.

No date or cost estimate is committed for the remaining work. This release establishes a reproducible starting point, not completion of the original research ambitions.
