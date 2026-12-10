# From Myika to Nyra

[Documentation index](../README.md)

This retrospective describes engineering decisions from the source application. It does not publish personal conversations or claim a complete historical reconstruction from the new Git history.

## Myika: application-first development

The starting point was a conversational WhatsApp bot. Its visible behavior depended on far more than generated text: message intake, provider access, state storage and delivery could each change the result. This became important when a seemingly appropriate model response was replaced or misattributed later in the pipeline.

## Nyra: persistent identity and decision criteria

The project expanded to persistent identity, memory, tools and shared criteria across models. The objective was continuity under changing context and providers. Models became components of the same system rather than separate personalities whose output had to be rewritten indiscriminately.

Terms such as affect, sleep and experience describe state and maintenance mechanisms. They are not claims of subjective feeling, biological processes or demonstrated consciousness.

## Group conversations: attribution becomes structural

Several participants can respond to different messages at once. The person requesting an answer may not be the author of its quoted subject. A message can be visible without being directed at the bot. These cases required distinct identity fields, scoped queues, bounded dialogue lanes and governance outside model-generated text.

Media requests added another isolation problem. The runtime needed to associate each conversion, confirmation and progress message with the correct sender and target. The public package preserves that orchestration, but not the conversion worker.

## Regressions: testing the delivered result

The source application's reported failures included name-only messages becoming searches, unrelated social fallbacks, refusal carryover, leaked participant labels and lost conditions. Some failures were introduced after the first model draft.

The testing approach therefore expanded from generation-only checks to intake, interpretation, review, send attempts and recorded history. Synthetic WhatsApp-shaped events made these paths reproducible without a live session. Separate live-model evaluations remained necessary for relevance and voice.

## Resource management: continuity has a budget

Context compaction, per-account reservations, bounded review, suspension and model-lifecycle reconciliation were introduced to control consumption and recovery. Additional calls were not assumed to improve quality. A replacement model had to be checked for its role, not merely found in a catalog.

## Public extraction, December 2026

The engine was separated from the bot's monolithic entry point. The public repository contains modules, synthetic tests, a demo, documentation and CI. Credentials, personal biography, memory packs, sessions, production records and the original Git history were excluded.

Publication does not imply production readiness. The API is experimental and substantial transport and language assumptions remain. [Progress](PROGRESS.md) distinguishes shipped code from future work; [provenance](PROVENANCE.md) lists the adaptations made for publication.

## Development method

A useful change starts with an observable failure, an expected result and a synthetic reproduction. Investigation follows the data through the relevant stages rather than assuming the model caused the error. A fix should include a nearby negative control and preserve authority boundaries.

Passing deterministic tests permits further evaluation; it does not replace it. Live evaluation needs explicit model versions, a budget, repeated cases and review of the delivered answer. Both code and test expectations require scrutiny.
