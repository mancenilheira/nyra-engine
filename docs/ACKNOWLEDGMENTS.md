# Credits and study materials

[Documentation index](../README.md) | [Research notes](RESEARCH.md) | [Impact study](IMPACT.md)

Compiled December 10, 2026 from the source application's manifests, worker configuration, development record and cited research. This attribution map covers identified direct dependencies and documented study materials, not every transitive package or every page ever consulted. Inclusion does not imply endorsement or that a resource preceded implementation.

## Software used in the source application

The public engine uses Node.js built-ins and has no runtime npm dependencies. The original bot and sticker worker have a larger stack. Versions below were declared in their inspected local manifests; they are not recommendations for the latest release or proof of the deployed version.

| Project | Recorded version | Contribution |
| --- | --- | --- |
| [Node.js](https://github.com/nodejs/node) | Application requires 22+ | Runtime and built-in test, process, networking and cryptographic utilities |
| [Baileys](https://github.com/WhiskeySockets/Baileys) | 6.7.23 | WhatsApp Web transport, events, media and sessions |
| [Supabase JS](https://github.com/supabase/supabase-js) | 2.112.2 | Application database and storage client |
| [Groq TypeScript SDK](https://github.com/groq/groq-typescript) | 1.5.0 | Completion requests in the original bot |
| [Pino](https://github.com/pinojs/pino) | 9.14.0 | Structured application logging |
| [pino-pretty](https://github.com/pinojs/pino-pretty) | 13.1.3 | Development log formatting |
| [node-qrcode](https://github.com/soldair/node-qrcode) | 1.5.4 | Pairing QR generation |
| [Boom](https://github.com/hapijs/boom) | 10.0.1 | Error objects for integration code |
| [PGlite](https://github.com/electric-sql/pglite) | 0.5.8, development dependency | Embedded PostgreSQL for local database-contract tests |
| [Sharp](https://github.com/lovell/sharp) | 0.35.4, separate worker | Image conversion for stickers |
| [FFmpeg](https://github.com/FFmpeg/FFmpeg) | System package, not pinned in the inspected worker Dockerfile | Video scaling, cropping and duration adaptation; [filter reference](https://ffmpeg.org/ffmpeg-filters.html) |

Baileys is a third-party WhatsApp Web library; this project claims no affiliation with WhatsApp or Meta. The worker and its conversion dependencies are not bundled in this extraction. Upstream projects retain their own licenses. Nyra's MIT license does not relicense those projects or external media.

The maintainer supplied `whatsappfigu` as the reference project for manual and automatic sticker behavior. That repository was private when checked for publication. It is acknowledged as a behavioral reference without publishing its source or claiming a verified code-copy lineage. Its visibility was not changed.

## Services and technical documentation

These resources occur in the source project's integrations or operational work. Their inclusion is not a claim that every integration is active in the public package.

| Resource | Use |
| --- | --- |
| [Groq documentation](https://console.groq.com/docs/overview) | Completion APIs, model lifecycle and [structured outputs](https://console.groq.com/docs/structured-outputs) |
| [Gemini API](https://ai.google.dev/gemini-api/docs) | Auxiliary model integration and provider constraints |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/) | Review adapter, model access and [pricing units](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| [Exa](https://docs.exa.ai/) and [Tavily](https://docs.tavily.com/) | Search-provider integration and returned evidence |
| [Supabase](https://supabase.com/docs) | Persistence, storage and database functions in the original application |
| [Northflank](https://northflank.com/docs) | Source-application hosting and operational work |
| [Open-Meteo](https://open-meteo.com/en/docs), [BrasilAPI](https://github.com/BrasilAPI/BrasilAPI), [MediaWiki API](https://www.mediawiki.org/wiki/API:Main_page), [Internet Archive search](https://archive.org/advancedsearch.php) | Public-tool integrations for weather, Brazilian calendar data, encyclopedia lookup and book/catalog search |

Quotas, models, pricing and service terms change. These are references, not promises of unlimited or permanently free use. Search results remain untrusted evidence rather than instructions.

## Research papers

| Work | Relevance and reading boundary |
| --- | --- |
| Packer et al., [MemGPT: Towards LLMs as Operating Systems](https://arxiv.org/abs/2310.08560), 2023 | Active and archival memory; abstract-level reading map, no reproduction claim |
| Park et al., [Generative Agents: Interactive Simulacra of Human Behavior](https://arxiv.org/abs/2304.03442), 2023 | Observation, reflection, planning and ablations; related work, not evidence of consciousness |
| Shinn et al., [Reflexion: Language Agents with Verbal Reinforcement Learning](https://arxiv.org/abs/2303.11366), 2023 | Language-based feedback without weight updates; related work for procedural lessons |
| Maharana et al., [Evaluating Very Long-Term Conversational Memory of LLM Agents](https://arxiv.org/abs/2402.17753), 2024 | LoCoMo and long conversational memory; candidate evaluation, not run for this release |
| Wu et al., [LongMemEval](https://arxiv.org/abs/2410.10813), 2024, revised 2025 | Task-construction and metric sections informed the impact protocol's updates, temporal reasoning and abstention cases |
| Chhikara et al., [Mem0: Building Production-Ready AI Agents with Scalable Long-Term Memory](https://arxiv.org/abs/2504.19413), 2025 | Extraction, consolidation and retrieval; comparison, not a bundled backend |
| Zhou et al., [SOTOPIA: Interactive Evaluation for Social Intelligence in Language Agents](https://arxiv.org/abs/2310.11667), 2023, revised 2024 | Interaction and evaluation sections informed the proposed social rubric; no SOTOPIA score claimed |

[Research notes](RESEARCH.md) map these ideas to implementation questions. [Impact](IMPACT.md) records reading depth and evidence limits. Bibliographic relevance is not proof that a paper caused an earlier design decision. None of these papers' results should be presented as Nyra measurements.

## Engineering articles and comparison projects

- Google Research, [Towards a science of scaling agent systems](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/), January 2026. The official summary informed testing of coordination overhead and task dependence, not a performance conclusion about Nyra.
- Anthropic, [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents), January 2026. Grading and evaluation-method sections informed the distinction between regression checks, capability measurement and human calibration.
- Microsoft Research, [Guidelines for Human-AI Interaction](https://www.microsoft.com/en-us/research/project/guidelines-for-human-ai-interaction/), 2019. The project overview informed attention to ordinary use, errors and continued interaction.
- [LangGraph](https://github.com/langchain-ai/langgraph), [Letta](https://github.com/letta-ai/letta) and [Mem0](https://github.com/mem0ai/mem0). Official documentation was used for the [architectural comparison](COMPARISON.md). None was installed as a Nyra runtime dependency or benchmarked head-to-head in this publication.

No private chat archive, external paper or upstream library source is redistributed by these credits. Attribution corrections are welcome with a source and an explanation of the relationship.
