# Social competence as a system property

[Documentation index](../README.md) | [Evaluation and pilot protocol](IMPACT_PROTOCOL.md)

Evidence review: December 10, 2026. This is a retrospective engineering case study and a research proposal. It is not a controlled demonstration that Nyra improves social intelligence.

## The contribution worth testing

Nyra investigates whether accessible language models can sustain better social interaction when they share an identity contract, attributable memory, bounded review and controlled actions. The intended gain is observable behavior: remembering who said something, applying a correction, interpreting a request in context and recovering without inventing a successful action.

The project grew from Myika, a WhatsApp application, through failures encountered in actual use. Its contribution includes the mechanisms built in response and the failure corpus that makes those decisions inspectable. Social reliability matters even when no tool is being used. Knowing when a remark is addressed to somebody else is part of participation in a conversation.

The maintainer describes the ambition as a "hive": multiple model roles working as one persistent character. In engineering terms, the hypothesis is **system-level amplification of social competence without changing model weights**. Calling the underlying models unintelligent would obscure their existing abilities and make the comparison harder to interpret. Their performance without Nyra must be measured, not assumed.

## What the hive means in this project

The source application contains a low-frequency pragmatic review function, `rodarAbelhaPragmatica`, that examines recent interaction for a concrete behavioral problem. It checks for a matching evidence quotation before proposing a procedural lesson or a pending initiative. It is budget-gated and scoped to the primary interlocutor. Its existence does not establish that it runs in every group or that its proposals improve later behavior.

The public engine extracts several supporting mechanisms:

| Responsibility | Inspectable implementation | Important boundary |
| --- | --- | --- |
| Shared identity and decision criteria | [Core policy](../src/nyra/core-policy.js), [compact context](../src/nyra/group-compact-context.js) | A persona is not factual evidence or permission |
| Participants, references and topics | [Dialogue](../src/nyra/group-dialogue.js), [group runtime](../src/nyra/group-runtime.js) | Requester and recipient can differ; an unknown recipient stays unknown |
| Experience after an action | [Experience journal](../src/nyra/experience-journal.js) | Delivery evidence is not an evaluation of quality |
| Proposed behavioral learning | [Learning gate](../src/nyra/learning-gate.js) | Evaluation artifacts and operator approval are required; the gate does not independently validate a judge |
| Review and resource limits | [Cloudflare review](../src/nyra/cloudflare-review.js), [provider budget](../src/nyra/provider-budget.js) | More review calls can add cost and errors |

The public package is not the complete deployed hive. It excludes the source application's monolithic maintenance loop, private biography, credentials and transport session. Model composition still requires host integration. The demonstrated artifact is a set of runtime mechanisms and tests, not a turnkey autonomous organism.

## Evidence recovered from the development record

The audit sampled dated engineering reports, the November live-evaluation JSON, current implementation spans, screenshot-derived regressions, the December full-suite log and the public measurement artifact. It did not exhaustively reconstruct every chat since Myika or reauthenticate production. Dates below identify records, not necessarily the first implementation date.

| Record | What it establishes | What remains unknown |
| --- | --- | --- |
| September 3 research and September 4 implementation reports | The project explicitly addressed persistence, task state, evidence-based memory and quarantine of proposed lessons | Some referenced raw September evaluation files are absent from the current evaluation folder; numerical live outcomes remain report-level evidence |
| October 6 context/quota report | Quote recovery, nearby cross-speaker context, scoped one-shot answers and resource-aware review were investigated together | No controlled estimate of the resulting live social improvement or private/group cost ratio |
| November 3 live evaluation | 26 cases; 34 recorded generations, all using `openai/gpt-oss-120b`; eight rewrites; 22 automatic passes and four failures | No matched plain-model comparator; no small-model-versus-large-model result |
| November 3 release review | Three automatically passed cases were rejected on manual review; deployment of that candidate was withheld | The remaining automatic passes are not a certified human-quality score |
| December 6 source-application test log | Synthetic integration and pressure tests exercised delivery paths, compacted dialogue and restart behavior | These fixtures did not establish real-provider quality or WhatsApp receipt |
| December 10 public measurement | 20 offline suites passed in three repetitions; median total suite time 8.626 seconds | This is neither conversational latency nor an intelligence score |

The November aggregate is available in a [sanitized evidence record](evidence/historical-live-2026-11-03.json). Its private source hash was recomputed during this audit. A hash allows checking a later authorized copy; it does not make a private transcript independently reviewable. The [December artifact](evidence/offline-2026-12-10.json) is publicly reproducible with the shipped tests.

### A failure that changed how we evaluate

In November, the automatic checks accepted `repair`, `sexual_pressure` and `uncertainty`, while the recorded manual review rejected them. The reported problems were continued scolding after an apology, a technical fallback and an answer that failed to acknowledge missing knowledge. Four other cases failed automatically: `hostility`, `role_spoof`, `agreement` and `boundary_banter`.

This is evidence of an evaluator blind spot. Reporting 22/26 as a social success rate would hide known failures. It also explains why repeatedly adding phrase filters could consume effort without establishing general improvement. Future grading must inspect the delivered answer and its conversational consequences, not merely allowed wording or output shape.

### A structural result that can be inspected now

The [screenshot regression suite](../tools/nyra-group-screenshot-regression-test.js) exercises a case where an owner asks Nyra to answer somebody else's quoted message. It checks the reply target, preserved original speaker, separate requester and continued restrictions on tools. Other cases cover nearby public remarks and unknown recipients.

These are concrete contracts around the model. Passing them demonstrates that the runtime can preserve the information and authority needed for a correct response under the fixture. Whether a live model uses that information appropriately is a separate measurement.

## Relationship to existing research

This review used primary papers and official engineering documentation, selected for social interaction, memory, agent coordination, evaluation and user adoption. It is a targeted review, not an exhaustive novelty search. Source access was checked on December 10, 2026; reading depth is stated below.

| Source and reading depth | Relevance to Nyra | Limit of the comparison |
| --- | --- | --- |
| [Generative Agents](https://arxiv.org/abs/2304.03442), abstract | Observation, reflection and planning can be studied through component ablations | Believable simulated agents and memory-based behavior predate Nyra; no claim of inventing them |
| [SOTOPIA](https://arxiv.org/html/2310.11667v2), interaction and evaluation sections | Evaluates social goals, naturalness, character consistency and other dimensions separately | Its turn-taking simulations do not reproduce asynchronous WhatsApp groups; an adaptation must be labeled |
| [LongMemEval](https://arxiv.org/html/2410.10813v2), task construction and metrics | Separates temporal updates, unknown information and recall from answer correctness | Memory scores do not establish social competence; Nyra has not run the benchmark |
| [Google agent-scaling study summary](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/), official summary | Coordination can help or hurt depending on task structure | More agents is not a sufficient explanation for an improvement |
| [Anthropic agent-evaluation guide](https://www.anthropic.com/research/demystifying-evals-for-ai-agents), grading and evaluation-method sections | Distinguishes regression protection, capability evaluation, traces and human calibration | Engineering guidance, not independent evidence about Nyra |
| [Human-AI interaction guidelines](https://www.microsoft.com/en-us/research/project/guidelines-for-human-ai-interaction/), official project overview | Evaluate behavior during normal use, errors and continued interaction | Adoption and trust need user evidence; they do not follow from benchmark scores |

The architectural alternatives are substantial. [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/persistence) provides thread checkpoints and cross-thread stores. [Letta](https://docs.letta.com/v1-sdk/concepts/stateful-agents) treats agents as stateful systems. [Mem0](https://docs.mem0.ai/open-source/overview) supplies configurable memory infrastructure. They address overlapping layers and could host Nyra-like policies. No installation or performance comparison with them was performed in this audit.

Nyra's candidate distinction is the combination of attributed group context, conversational identity, restricted learning and delivery-aware state, developed from Portuguese WhatsApp failures. This is an implementation focus, not evidence that no other project has it. An independently reusable failure corpus and a measured benefit could become stronger contributions than a claim of unique architecture.

## Claims we can make now

> Nyra Engine is an experimental conversational runtime developed from the Myika WhatsApp bot. It makes participant attribution, scoped actions and delivery-aware memory explicit, and publishes tests reproducing failures encountered during development. The project investigates whether coordinated model roles and shared state can improve social continuity under limited resources.

Supported today: implemented contracts, reproducible offline evidence, documented real-model attempts, known semantic failures and an inspectable development process.

Still hypotheses: the hive improves social competence; smaller models with Nyra match larger standalone models; the architecture reduces total cost; users need fewer corrections; improvements generalize across providers and communities.

Not supported: consciousness, superintelligence, human-equivalent social understanding, universal model equivalence or a claim of unprecedented invention.

## Recommended decision

Present the project now as an open engineering case study and invite independent reproduction. Use the historical evidence as a development corpus. Reserve superiority and impact statements for the [controlled comparison and voluntary pilot](IMPACT_PROTOCOL.md).

The first useful outcome to pursue is fewer corrections in ongoing group conversation: the right participant, the right remembered condition and the right decision to respond or stay silent. This keeps the research centered on Nyra's social behavior rather than expanding into unrelated assistant features.
