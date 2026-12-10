# Provenance and extraction boundary

Initial extraction: December 6, 2026. Public documentation and measurements expanded on December 10, 2026.

The source was the local development tree of IAhelp/Myika/Nyra, including fixes not deployed to the original bot. The public repository has an independent history. At the maintainer's request, the publication is consolidated into one initial commit; this document records the engineering phases without pretending that the public Git log contains them.

## Preserved components

39 runtime modules and 19 standalone suites were selected from the working tree. A 20th suite was added to test public evidence, learning and delivery contracts. Paths under `src/nyra` and `tools` were preserved.

The root API, offline runner, demo, publication audit, CI, measurement script and documentation were written for this distribution. `canon.js` was replaced with a public demonstration identity, bringing the module count to 40.

## Public adaptations

- Owner display names were normalized to `Operador`/`operador` in code and fixtures.
- Personal biography and memory packs were not copied.
- Two identity tests now check exported public constants rather than private hard-coded traits or phrases.
- The public-tools User-Agent points to this repository.
- The new root `index.js` exports modules; it is not the original bot server.
- Documentation is English. Behavioral prompts and fixtures remain Portuguese to preserve their tested semantics.

## Excluded material

The original Git history, `.env` files, credentials, sessions, QR images, encrypted vaults, conversation exports, temporary diagnostics, production data, memory packs, server entry point, Northflank configuration, production migrations and sticker renderer are excluded.

The published measurement JSON contains synthetic test records and non-identifying machine specifications. It omits hostname, username, credentials and personal conversations.

## Historical evidence

Statements about the source application are labeled historical. Its complete application tests and model configuration are not reproduced by this module-only package. References to research describe related work reviewed for documentation, not a claim that every paper was consulted before the original implementation.

The project uses MIT for its own distributed code. External services and research papers retain their own terms and licenses; citations do not relicense their content.
