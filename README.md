![Nyra Engine, an experimental conversational runtime](assets/header.svg)

# Nyra Engine

An open-source conversational runtime extracted from the Myika/Nyra project. It tracks who said what, separates requests from permissions, records delivery evidence, and limits tool and provider use.

**Experimental 0.1.0. MIT license. Node.js 22+. No runtime npm dependencies.**

[Architecture](docs/ARCHITECTURE.md) | [API](docs/API.md) | [Measurements](docs/VALIDATION.md) | [Comparison](docs/COMPARISON.md) | [Progress](docs/PROGRESS.md) | [Research](docs/RESEARCH.md)

## Run it offline

```bash
git clone https://github.com/mancenilheira/nyra-engine.git
cd nyra-engine
npm test
npm run demo
```

No API keys or package installation are needed for these commands. The demo passes a synthetic WhatsApp-shaped event through the real group runtime and captures the outgoing message in a fake socket. Model responses and media conversion are fixtures.

Documentation is in English. **Runtime prompts, natural-language commands and behavioral fixtures remain primarily Brazilian Portuguese.** Translating those would change behavior and requires a separate evaluation. English documentation does not imply multilingual parity.

## The problem it addresses

A plausible answer can still reach the wrong participant, drop a deadline, turn a hypothetical into an instruction, or inherit a refusal from an unrelated turn. Nyra Engine treats these as pipeline problems.

The model handles part of interpretation and generation. Code decides which identity is trusted, which actions are authorized, how concurrent requests are isolated, and what can be recorded after delivery. Prompts do not replace those controls.

```mermaid
flowchart LR
    A[Transport event] --> B[Identity and policy]
    B --> C[Attributed context]
    C --> D[Injected model or tool]
    D --> E[Output contract and review]
    E --> F[Transport delivery]
    F --> G[Receipt and experience record]
    G -. scoped evidence .-> C
```

This diagram shows the intended composition. `createGroupRuntime` accepts an injected `respond` callback; the integrator must connect generation and review. The package does not automatically wire every module into a production application.

## What is distinctive here

Memory, agent orchestration and reflection are established ideas. Nyra's specific contribution is a collection of mechanisms developed around multi-participant conversation failures:

| Failure | Mechanism in this code | Evidence |
| --- | --- | --- |
| A reply is attributed to the person requesting it instead of its subject | Distinct actor, requester, recipient and quoted-message references; unknown recipients stay unknown | [Runtime](src/nyra/group-runtime.js), [regressions](tools/nyra-group-screenshot-regression-test.js) |
| A remark between participants disappears or becomes permission to act | Bounded `observedOnly` context that does not open a continuation window | [Dialogue](src/nyra/group-dialogue.js), [regressions](tools/nyra-group-screenshot-regression-test.js) |
| A draft becomes a remembered success | Delivery-gated experience records and a separate evaluation outcome | [Journal](src/nyra/experience-journal.js), [core tests](tools/nyra-core-contract-test.js) |
| Repetition increases confidence without new evidence | Evidence deduplication, conditional lessons, held-out checks and revocation | [Core](src/nyra/core-policy.js), [learning gate](src/nyra/learning-gate.js) |
| Group traffic mixes requests or overrides a newer order | Sender/target-aware batching, queues, policy revisions and cancellation checks | [Runtime](src/nyra/group-runtime.js), [pressure tests](tools/nyra-group-pressure-test.js) |
| Quota exhaustion or model retirement breaks continuity | Persistent reservations and capability-aware registry reconciliation | [Budget](src/nyra/provider-budget.js), [lifecycle](src/nyra/model-lifecycle.js) |

These mechanisms are inspectable, but they are not evidence of superiority over other agent systems. [The comparison](docs/COMPARISON.md) separates architectural differences from measured performance.

## Measured results

On December 10, 2026, the **20 offline suites passed in three consecutive local executions**. The median complete-suite duration was **8.626 seconds** on Windows with Node.js 26.13.0 and an Intel Core i5-10210U. This includes process startup, assertions and fixture timers; it is not conversational latency or a throughput benchmark.

| Observation | Result | Scope |
| --- | --- | --- |
| Full offline suite | 20 suites, three successful repetitions | Synthetic inputs; real runtime code |
| Suite elapsed time | 8.405 / 8.626 / 8.896 seconds | Local runs; no warmup discarded |
| Group pressure fixture | 100 inputs, six speakers, 24 replies, max concurrency 1 | Scheduling under the fixture's policy |
| Process RSS in that fixture | 53 to 55 MiB | End-of-fixture sample, not peak or production memory |
| Natural-assistant checks | 116 | Intent, ambiguity, permissions and duplicate handling |
| External model calls | 0 | Offline suite only |

The [raw JSON report](docs/evidence/offline-2026-12-10.json) includes environment, repetitions, fixture results and a source fingerprint. [Validation](docs/VALIDATION.md) explains the protocol, CI results and limits. No LoCoMo or LongMemEval score has been measured for Nyra.

## From Myika to Nyra

Myika began as a conversational WhatsApp application. Nyra introduced persistent identity, memory, tools and shared decision criteria across models. Group use exposed errors that testing a generated string alone could not catch.

The engineering focus shifted toward testing the entire observable path: incoming event, interpretation, review, attempted delivery and resulting history. This repository extracts the reusable code from that application without its credentials, personal biography or production records. [Read the development history](docs/EVOLUTION.md).

## Technical documentation

The [impact case study](docs/IMPACT.md) examines the project's central hypothesis: whether shared identity, attributable memory and coordinated model roles can improve social continuity. It connects the Myika-to-Nyra development record to inspectable mechanisms, including a historical live evaluation whose automatic grader missed social failures. The [comparison and pilot protocol](docs/IMPACT_PROTOCOL.md) specifies how to test the hive's contribution and measure correction burden with voluntary users. Comparative superiority remains unmeasured.

| Document | Contents |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Boundaries, state, attribution, concurrency and failure behavior |
| [API contracts](docs/API.md) | Entry points, storage contract, task execution, memory and callback responsibilities |
| [Module inventory](docs/MODULES.md) | Generated inventory of all exports across 40 modules |
| [Configuration and limits](docs/CONFIGURATION.md) | Defaults, units, caps, provider lifecycle and operational cautions |
| [Integration](docs/INTEGRATION.md) | Offline demo, model wiring, transport trust and deployment prerequisites |
| [Validation](docs/VALIDATION.md) | Reproducible measurements, suite matrix and historical evidence boundaries |
| [Comparison](docs/COMPARISON.md) | LangGraph, Letta and Mem0, with official sources |
| [Research](docs/RESEARCH.md) | Papers, relevant ideas, implementation links and untested hypotheses |
| [Impact case study](docs/IMPACT.md) | Historical evidence, the hive hypothesis and supported public claims |
| [Comparison and pilot](docs/IMPACT_PROTOCOL.md) | Matched baselines, social evaluation, cost accounting and voluntary adoption |
| [Progress](docs/PROGRESS.md) | Shipped work, incomplete capabilities and acceptance criteria |
| [Provenance](docs/PROVENANCE.md) | Extraction decisions, exclusions and public-identity substitutions |
| [Credits and materials](docs/ACKNOWLEDGMENTS.md) | Application dependencies, papers and technical references |

## Scope and limits

This is an experimental runtime, not a trained model, a proven conscious entity or a ready-to-connect bot. It does not include the original application entry point, a WhatsApp authentication session, production database migrations, a sticker renderer or audio-sticker support. The public identity in [canon.js](src/nyra/canon.js) is a demonstration profile.

Memory selection, social interpretation and response review still contain heuristics. They can miss context, reject useful wording or accept a misleading answer. Provider adapters also need current credentials, model availability and budgets. The absence of runtime npm dependencies does not mean an integrated deployment is free to operate.

## Projects and study materials

Nyra grew through application development, open-source software and research. These credits distinguish software used in the original bot from related work studied during development and documentation. The extracted engine still has no runtime npm dependencies.

| Foundation | Projects | Role in the original application |
| --- | --- | --- |
| Messaging | [Baileys](https://github.com/WhiskeySockets/Baileys) | WhatsApp event transport and session integration |
| Media | [Sharp](https://github.com/lovell/sharp), [FFmpeg](https://github.com/FFmpeg/FFmpeg) | Image and video conversion in the separate sticker worker |
| Persistence and database tests | [Supabase JS](https://github.com/supabase/supabase-js), [PGlite](https://github.com/electric-sql/pglite) | Application storage client and embedded PostgreSQL test environment |
| Runtime and diagnostics | [Node.js](https://github.com/nodejs/node), [Pino](https://github.com/pinojs/pino) | Execution, built-in testing primitives and application logs |
| Model access | [Groq TypeScript SDK](https://github.com/groq/groq-typescript) | Groq API integration in the source bot |

The research reading map covers [MemGPT](https://arxiv.org/abs/2310.08560), [Generative Agents](https://arxiv.org/abs/2304.03442), [Reflexion](https://arxiv.org/abs/2303.11366), [LoCoMo](https://arxiv.org/abs/2402.17753), [LongMemEval](https://arxiv.org/abs/2410.10813), [Mem0](https://arxiv.org/abs/2504.19413) and [SOTOPIA](https://arxiv.org/abs/2310.11667). They inform questions about memory, reflection and social evaluation; their results are not Nyra's results.

[Credits and materials](docs/ACKNOWLEDGMENTS.md) lists supporting libraries, provider documentation and engineering articles. [Research notes](docs/RESEARCH.md) explain how the papers relate to this code. [The impact study](docs/IMPACT.md) distinguishes documented mechanisms from hypotheses still awaiting comparison.

## Contributing

Reproductions with synthetic events and negative controls are particularly useful. Follow [CONTRIBUTING.md](CONTRIBUTING.md), keep secrets out of issues, and use [SECURITY.md](SECURITY.md) for sensitive reports.

Code is available under the [MIT license](LICENSE). Tests and source links are provided so that claims can be checked independently.
