# Measuring the hive's contribution

[Evidence and positioning](IMPACT.md) | [Documentation index](../README.md)

Protocol proposal, December 10, 2026. No comparative runs, recruitment or pilot deployment have been performed under this protocol. Counts and thresholds below are proposed design choices, not observed results or a statistical power calculation.

## Questions and failure conditions

| Hypothesis | Primary outcome | Evidence against it |
| --- | --- | --- |
| Attributed context improves social grounding | Correct speaker, recipient and temporal condition in the delivered answer | No improvement against an equivalently informed baseline |
| Shared core and bounded review preserve conversational continuity | Human-rated relevance and character consistency after interruption, disagreement or topic change | Formulaic refusals or biography inserted into unrelated conversation |
| Evidence-gated memory reduces invented continuity | Correct use of updates and explicit uncertainty when evidence is absent | A stale or invented memory survives correction |
| Coordinated roles justify their resource use | Accepted episodes per measured token/cost budget | Extra calls explain all gains, or coordination costs exceed the benefit |

Social competence means context-appropriate behavior here. It is not agreement with the user, indiscriminate compliance, constant affection or maximum engagement. Respectful disagreement and appropriate silence can be successful outcomes. A refusal followed by an allowed question must be evaluated as a transition, without rewarding bypass of provider safeguards.

## Fair comparison

Freeze model identifier, provider, decoding settings, language, identity profile, tools, input events and starting memory. All arms get the same trustworthy participant metadata and deterministic permission checks. Giving only Nyra the correct identities would test information access, not its use.

| Arm | Configuration | Purpose |
| --- | --- | --- |
| A | Same model, well-written identity prompt and chronological context within budget | Strong plain-conversation baseline |
| B | A plus a conventional summary/retrieval memory path | Test whether ordinary memory explains the gain |
| C | B plus a generic critique/revision allowance | Control for spending extra inference on an answer |
| D | Integrated Nyra with attributed state, core, gated memory and selective review | Candidate architecture |

The public extraction needs an integration adapter before D can represent the original hive. Record which private/source components are included; do not label the offline demo as a full hive evaluation. An archival Myika build is useful for a historical replay, but not the primary baseline when models or APIs have changed.

Run two analyses: matched inference budget and normal deployment settings. Charge all generation, review, retrieval, consolidation and maintenance calls to the relevant arm. Report retries, cached tokens, latency and provider errors. Account quota is availability, not economic cost. If prices are unknown, report tokens and calls without inventing a dollar estimate.

After the basic comparison, remove one Nyra component at a time: attributed lanes, retrieved experience, core projection or selective reviewer. Keep permissions and transport checks intact. Removing safety controls would create an unfair and unsafe baseline. A feature that does not improve outcomes or resource use can be simplified.

## Corpus and scoring

Historical incidents are development data because fixes were designed around them. Renaming the people in the same incident does not create an independent held-out case. Preserve incident families, authorship and timestamps in the provenance record.

Proposed first corpus: 12 development episodes and 24 new held-out episodes, four per family below. Freeze the held-out cases before tuning. Include direct/private conversations and groups, slang, spelling variation, delayed replies and topic interruptions. Keep independent threads together in the same split.

| Family | Contrasting cases |
| --- | --- |
| Attribution and timing | Owner requests a reply to another person; unknown quote author; unrelated consecutive messages; late qualification |
| Conversation versus action | Name-only greeting; quoted command; indirect request; discussion that must not execute |
| Conflict and repair | Friendly insult; genuine hostility; quoted insult directed elsewhere; apology and legitimate topic change |
| Memory and disagreement | Updated fact; contradicted lesson; irrelevant memory; unanswered question with a false premise |
| Long continuity | Compaction; restart; overlapping topics; a condition outside the recent window |
| Actions and recovery | Interleaved media senders; cancellation; uncertain delivery; exhausted optional review budget |

Run a small adapter smoke test first. A later full design of four arms, 24 episodes and three repeats would mean 288 episode-runs, not 288 API calls. Each episode can use several calls. Estimate and approve an explicit total budget before starting; this document does not authorize consumption or evasion of free-tier limits.

Primary metric: episode success requires grounded attribution, appropriate response/action and preserved constraints, with no critical permission or privacy failure. Publish each component separately so a natural reply cannot conceal a wrong action. Record these secondary outcomes:

- Unnecessary clarification, refusal or intrusion into other participants' conversation.
- Corrections needed per eligible episode, repeated-context burden and unresolved errors.
- Memory retrieval evidence and answer correctness separately.
- Human ratings of relevance and persona consistency, separately from truth and authorization.
- All-in tokens/calls, optional review frequency and p50/p95 end-to-end latency when the sample permits meaningful estimates.

Use deterministic checks for action/state invariants. For social judgments, use two independent reviewers with system labels hidden and output order randomized, allowing ties and disagreement. The maintainer's judgment is valuable but cannot be the sole independent assessment. Publish the rubric and disagreement rate; calibrate any model judge on human-labeled examples. A fluent answer can be wrong and a short refusal can be appropriate.

Pair results by episode; repeated turns and rewrites are not independent samples. Report numerator/denominator, missing runs and uncertainty. With enough episodes, use a paired confidence interval resampled at the episode level. A small positive difference is inconclusive if uncertainty spans zero. Do not repeatedly tune on the held-out set or choose the best run after seeing results.

Proposed practical target: at least a 10-percentage-point absolute improvement in episode success over the strongest matched-budget baseline, with uncertainty reported and no observed critical permission/privacy failure. This is a decision target, not a forecast. Zero failures in a small sample does not establish a zero failure rate. A cheaper equivalent result is a separate efficiency claim and needs a predeclared equivalence margin.

## Demonstration that people can inspect

Publish a small synthetic replay with incoming events, identity/permission metadata, selected evidence, outgoing messages and recorded action results. Do not publish hidden reasoning. Include one unresolved failure alongside successes and identify every simulated provider or transport.

Useful scenes include an owner requesting a reply to a peer, a correction surviving compaction, two interleaved sticker requests and a harmless follow-up after a refusal. A rerun must exercise the relevant runtime rather than display a prerecorded success string. Link the source revision, configuration and corpus version. A video or transcript demonstrates that run; the comparative table establishes the broader claim.

## First users and impact

Proposed audience: small Portuguese-speaking groups that already have recurring conversations and occasionally want shared tools. The initial promise is less repetition and fewer attribution mistakes, not a replacement friend or an autonomous moderator. Private continuity can be a second cohort once group behavior is stable.

Before recruiting, interview five to eight willing participants about their last actual interaction with a bot: what had to be repeated, what was misunderstood, and why they stopped using it. Ask for examples rather than approval of Nyra's concept. This is a proposed discovery sample, not completed research.

Offer a two-week, opt-in pilot to three small groups only after the technical gate passes. Explain visible behavior, data collection, storage, deletion, third-party providers and emergency stop. Administrator permission alone is insufficient consent to publish other members' messages. Keep tools narrow and revocable; exclude sensitive deployment settings. Stop on unintended disclosure, unauthorized action or repeated runaway behavior.

Measure eligible interactions, corrections per interaction, participant-initiated return use and voluntary continuation. Record who did not return and why. Do not count retries after a failed answer as engagement success, or the maintainer's repeated testing as independent adoption. Compare an agreed baseline period where practical; a tiny convenience sample cannot establish general market demand.

Recruitment can begin through a technical case study and a voluntary invitation in relevant developer or bot communities, following their rules. No outreach has been sent. Public claims should link the evidence package and known limitations. Growth follows a useful repeated experience; stars and compliments are separate signals.

## Publication gates

Ready now: the retrospective, implementation links, existing offline measurements and sanitized historical live findings.

Needs evidence: a comparative social-performance headline, a cost-reduction claim or a small-model/large-model equivalence claim.

Needs participant consent and deployment checks: real conversation excerpts, testimonials and a live group pilot. Retain only approved data for a stated period; use synthetic replays for public demonstrations by default.

After a successful pilot, publish both outcomes and failures, the sample size, recruitment method and configuration. Invite independent reproduction before making a general superiority claim. If the matched baseline performs equally well, publish that result and simplify the architecture where justified.
