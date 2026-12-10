# Research references and testable questions

[Documentation index](../README.md)

See [credits and study materials](ACKNOWLEDGMENTS.md) for the application stack and reading list, and [the impact review](IMPACT.md) for the later social-evaluation and agent-coordination research. These distinguish implementation evidence from retrospective study.

This reading map was assembled for the public technical documentation on December 10, 2026. It uses the linked paper abstracts and official documentation. It is not a systematic literature review or a claim that every study preceded the original implementation. Full papers are linked for readers who want methods and experimental details.

## Memory hierarchy

**Packer et al., MemGPT: Towards LLMs as Operating Systems (2023; revised 2024).** The work studies explicit management of memory tiers and control flow under a limited context window. This is relevant to separating active context from durable records. Nyra's bounded lanes and compaction are not a reproduction of MemGPT's architecture or results. [Paper](https://arxiv.org/abs/2310.08560).

**Implementation question:** when a condition is no longer in active context, can the system retrieve an attributable source or acknowledge the gap? Inspect `group-dialogue`, `continuity` and `compaction`; evaluate retrieval separately from retention.

## Observation, reflection and behavior

**Park et al., Generative Agents: Interactive Simulacra of Human Behavior (2023).** The paper combines stored observations, reflection and planning in simulated agents, and uses ablations to examine their contribution to believable behavior. Its simulations do not establish consciousness. Nyra's experience journal and state variables address related engineering concerns but have not reproduced that study. [Paper](https://arxiv.org/abs/2304.03442).

**Implementation question:** does a relevant experience change a later decision appropriately, while an irrelevant or contradicted experience does not? This motivates relevance, counterevidence and ablation cases rather than treating a longer biography as evidence of better behavior.

## Feedback without weight updates

**Shinn et al., Reflexion: Language Agents with Verbal Reinforcement Learning (2023).** The method stores language-based feedback to guide later attempts. It is related to procedural lessons, but its reported task improvements do not validate Nyra's lesson gate. [Paper](https://arxiv.org/abs/2303.11366).

**Implementation question:** can a lesson improve held-out cases without degrading unrelated cases? Nyra currently validates supplied evidence and evaluation artifacts. It does not independently certify the judge or retrain model weights. `learning-gate` requires operator approval and supports revocation.

## Long conversational memory evaluation

**Maharana et al., Evaluating Very Long-Term Conversational Memory of LLM Agents (2024).** LoCoMo evaluates memory across long conversations using question answering, summarization and multimodal tasks. This provides a research context for tests beyond short hand-written conversations. Nyra has not been scored on LoCoMo. [Paper](https://arxiv.org/abs/2402.17753).

**Wu et al., LongMemEval: Benchmarking Chat Assistants on Long-Term Interactive Memory (2024; revised 2025).** The benchmark covers extraction, multi-session reasoning, temporal reasoning, updates and abstention. Those categories are useful for distinguishing retrieval failures from incorrect belief updates. Nyra has not been scored on LongMemEval. [Paper](https://arxiv.org/abs/2410.10813).

**Implementation question:** can the engine retain a correction, invalidate dependent information and decline to answer when the source is missing? Evaluate answer correctness and source attribution independently. A fixture that preserves bytes does not show that a model uses them correctly.

## Memory extraction and consolidation

**Chhikara et al., Mem0: Building Production-Ready AI Agents with Scalable Long-Term Memory (2025).** The paper studies extraction, consolidation and retrieval, including a graph-memory variant, on LoCoMo. Its reported metrics belong to its own experimental configuration. The public Nyra ledger does not provide an equivalent graph/vector-memory backend. [Paper](https://arxiv.org/abs/2504.19413).

**Implementation question:** when does extracted memory save context without dropping negations, conditions or provenance? Compare source-based retrieval with the full-context baseline before claiming efficiency gains.

## Engineering documentation

- [LangGraph persistence](https://docs.langchain.com/oss/javascript/langgraph/persistence): separate thread state from cross-thread records.
- [Letta memory blocks](https://docs.letta.com/v1-sdk/memory/memory-blocks): explicit in-context memory and update semantics.
- [Letta archival memory](https://docs.letta.com/v1-sdk/memory/archival-memory): retrieval beyond active context.
- [Mem0 open-source overview](https://docs.mem0.ai/open-source/overview): library/server choices and configurable storage components.

These sources inform the comparison, not an endorsement or dependency claim. None of the three frameworks is a runtime dependency of this package.

## Evidence needed for stronger claims

The next useful study would freeze model and library versions, use a held-out multilingual corpus, and compare full context, retrieval-only context and evidence-gated memory. Include changing facts, ambiguous speakers, quoted instructions, refusals followed by valid requests and tool timeouts. Publish per-category outcomes, costs and uncertainty, not only an average.

Naturalness should be evaluated separately from factuality and authority. A fluent unauthorized action is a failure. A cautious reply with awkward style is a different failure. Neither one can be summarized as a single measure of how human the system is.
