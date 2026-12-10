# Comparison with related systems

[Documentation index](../README.md)

Sources checked on December 10, 2026. This is an architectural comparison, not a head-to-head benchmark. LangGraph, Letta and Mem0 address overlapping but different layers. They were not installed or evaluated under Nyra's fixtures.

## Documented capabilities

| Dimension | Nyra Engine | LangGraph | Letta | Mem0 |
| --- | --- | --- | --- | --- |
| Primary abstraction | Conversation runtime modules | Stateful graph execution | Stateful agents with explicit memory blocks | Memory engine/library and self-hosted service |
| Short-term state | Attributed, bounded dialogue lanes | Thread-scoped checkpoints | In-context memory blocks | Application integration with memory operations |
| Longer-term information | Evidence ledger and journal; storage injected | Cross-thread stores | Searchable archival memory | Configurable LLM, embeddings and vector storage |
| Identity content | Public demonstration profile; private canon excluded | Application-defined | Labeled persona/human blocks are documented | Memory infrastructure rather than Nyra's persona contract |
| Execution control | Group policy, task hash approvals, cancellation checks | Graph persistence and interrupt support | Agent API and memory operations | Memory API integrated into a host application |
| Group-speaker rules shown here | Requester/recipient separation and observed-only history | Not evaluated in this review | Not evaluated in this review | Not evaluated in this review |
| This publication's test evidence | 20 offline suites and raw local measurements | No local benchmark performed | No local benchmark performed | No local benchmark performed |

LangGraph distinguishes thread checkpoints from cross-thread stores and documents their use for recovery and human-in-the-loop flows. These are broader orchestration primitives than Nyra's conversation-specific queues. [Official persistence documentation](https://docs.langchain.com/oss/javascript/langgraph/persistence).

Letta's blocks have labels, values and character limits; the documentation describes persona/human blocks, shared blocks and direct replacement semantics. Its archival-memory API supplies a separate retrieval path. [Memory blocks](https://docs.letta.com/v1-sdk/memory/memory-blocks), [archival memory](https://docs.letta.com/v1-sdk/memory/archival-memory).

Mem0 documents library and self-hosted deployments with configurable model, embedding and storage components. This addresses memory infrastructure that Nyra's public ledger does not replace. [Official open-source overview](https://docs.mem0.ai/open-source/overview).

"Not evaluated" is not a claim that another system lacks the capability. Likewise, the absence of a feature in this table is not an absence finding. Different configurations and extensions can change each system's behavior.

## Published numbers, kept separate from Nyra measurements

| Source | Published result | What can be concluded here |
| --- | --- | --- |
| Mem0 paper (2025) | Authors report a 26% relative improvement in their LLM-as-a-judge metric over their OpenAI comparison | A result in that paper's LoCoMo setup, not 26 percentage points and not a comparison with Nyra |
| Reflexion paper (2023) | Authors report 91% pass@1 on HumanEval, compared with 80% for their GPT-4 baseline | A coding-task result under the paper's method, not a social-memory or Nyra score |
| LongMemEval paper (2024/2025) | 500 questions spanning five long-term-memory abilities | A candidate evaluation protocol, not a result already achieved by Nyra |

Sources: [Mem0](https://arxiv.org/abs/2504.19413), [Reflexion](https://arxiv.org/abs/2303.11366), [LongMemEval](https://arxiv.org/abs/2410.10813). These are author-reported findings; they were not independently reproduced for this repository. Different models, datasets, graders and access to original context prevent combining them into a ranking.

Nyra's 8.626-second median is a complete offline test-suite duration. Putting it beside another project's model-response latency would compare different operations and produce a misleading conclusion.

## Where Nyra is narrower

Nyra is tied to Portuguese conversational rules and WhatsApp-shaped events. It has no bundled vector-memory server, deployed agent platform, general graph editor or complete provider composition. Its tests target particular failure contracts rather than broad conversational quality. Its in-process serialization does not provide distributed scheduling.

The useful comparison is whether the code makes a specific failure easier to reproduce and contain. Multi-participant attribution, strict separation of observation from permission, and receipts that distinguish delivery from evaluation are the main implementation choices to inspect here. They can also be implemented on top of other systems.

## A fair future benchmark

Use the same model/version, temperature, context budget, retrieval access, tool set, language and dataset split. Include a plain-model baseline and an application with equivalent authority rules. Freeze versions of each library and publish configuration hashes.

Measure memory-answer correctness, temporal updates, abstention, cross-speaker attribution, unauthorized actions, cost and p50/p95 end-to-end latency separately. Use held-out examples and repeat a sample for variance. Review sensitive-topic recovery manually as well as with any automated judge. Keep critical permission failures separate from average scores.

This benchmark is proposed work. No cross-framework performance advantage is claimed in the current release.
