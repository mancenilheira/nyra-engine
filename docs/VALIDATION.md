# Validation and measurements

[Documentation index](../README.md) | [Raw report](evidence/offline-2026-12-10.json)

## Reproducible local measurement

Measured on December 10, 2026 with `node scripts/measure-offline.js 2026-12-10`. Three sequential executions of the complete offline suite used fresh child processes. No warmup run was discarded. The report is published rather than inferred from a console screenshot.

| Environment | Value |
| --- | --- |
| Node.js | 26.13.0 |
| OS | Windows x64, release 10.0.26300 |
| CPU | Intel Core i5-10210U @ 1.60 GHz |
| Logical CPUs | 8 |
| System memory | 11.84 GiB |
| Inputs | Synthetic fixtures |
| External model calls | 0 |
| Runtime npm dependencies | 0 |

| Run | Complete-suite elapsed time | Suites | Result | Pressure-fixture RSS sample |
| --- | --- | --- | --- | --- |
| 1 | 8,404.58 ms | 20 | Passed | 55 MiB |
| 2 | 8,625.66 ms | 20 | Passed | 55 MiB |
| 3 | 8,896.22 ms | 20 | Passed | 53 MiB |

Median: **8,625.66 ms**. Range: **8,404.58 to 8,896.22 ms**. RSS is a sample reported by one fixture process, not the suite's peak memory or the deployed bot's footprint. Timing includes startup, assertions, scheduling and deliberate fixture delays. Background load was not controlled, and three samples do not establish a latency distribution or confidence interval.

The report records a SHA-256 fingerprint of source files, tests and the offline runner with LF-normalized content and relative paths. Documentation changes do not invalidate that fingerprint. No conversation text or machine hostname is included.

## Reproduction commands

```bash
npm run audit:public
npm test
npm run demo
node scripts/module-reference.js --check
node scripts/measure-offline.js YYYY-MM-DD
```

The test runner preloads network guards for common fetch, HTTP, HTTPS, TCP and TLS paths. Provider tests inject controlled responses. This is a test safety measure, not an operating-system network sandbox.

## Suite coverage

| Suite | Observed coverage/result |
| --- | --- |
| `causal-state` | Hostility, banter, affection, repair, decay, deduplication and bounded state |
| `command-context` | Contextual governance with nine synthetic interpreter calls |
| `compact-context` | Prompt projection, identity contract, reference preservation and compact/current profiles |
| `compaction` | Compaction normalization and fallback contracts |
| `core-contract` | 30 repeated merges; three held-out cases; approval, revocation, delivery and actor isolation |
| `group-authority-voice` | 97 checks |
| `group-dialogue` | 38 assertions; 800 bounded Unicode events |
| `group-pressure` | 64 dialogue turns, six speakers, one runtime restart; 56 turns with compaction |
| `group-repair-context` | 601 checks |
| `group-response` | 126 attribution checks and 177 temporal-constraint checks |
| `group-screenshot-regression` | Synthetic reproductions of quote, room, observation and recipient failures |
| `group` | 60 group messages; separate 100-input/six-speaker pressure case |
| `group-topic-relevance` | 147 checks |
| `model-lifecycle` | Discovery, candidate selection and guarded application contracts |
| `natural-assistant` | 116 checks covering ambiguity, calendar, restart, permissions and duplicates |
| `provider-budget` | Reservations, account isolation, daily/monthly caps, cooldown and review grounding |
| `sleep-state` | Suspension/resumption state transitions |
| `sticker-auto` | 19 simulated renders, two analyses and manual/automatic scope controls |
| `sticker-border` | Three-video batching, sender separation, expiry and revocation |
| `sticker-progress` | Six interleaved requests, deduplication and quote isolation |

Counts come from different fixtures and must not be added into an intelligence score. The word screenshot in a filename identifies the origin of a regression report; no private screenshots or chats are distributed.

## CI evidence

The initial public revision and the pinned-action follow-up both passed Linux jobs on Node.js 22 and 24. Those jobs executed the publication audit, all 20 suites and the offline demo. The current run is available in [GitHub Actions](https://github.com/mancenilheira/nyra-engine/actions).

The maintainer requested a consolidated initial Git commit. Historical run records may reference superseded commits; use the run matching the current branch SHA for current CI status. A successful old run is not evidence for a later code change.

## Historical source-application evidence

The complete source application's local `npm test` ended successfully on December 6, 2026. That execution included synthetic 110-turn storage/compaction sessions and 130-turn causal-state sessions, plus application-entry integration and provider-recovery tests.

Those tests depend on application code excluded from this package. They are historical context, not runnable benchmarks shipped here. Private logs are not published. Earlier live-model evaluations also found failures of voice, relevance and recovery after refusals. There is no current live-model evaluation of this extraction establishing that all such failures are resolved.

## Claims the evidence does not support

- Production response latency, sustained throughput, peak RAM or uptime.
- A score on LoCoMo, LongMemEval, HumanEval or general intelligence.
- Better quality or lower cost than LangGraph, Letta, Mem0 or a plain model baseline.
- Current provider quota, model availability or successful WhatsApp delivery.
- Human-equivalent social behavior, consciousness or freedom from hallucination.

See [comparison methodology](COMPARISON.md) and [the research plan](RESEARCH.md) before extending these claims.
