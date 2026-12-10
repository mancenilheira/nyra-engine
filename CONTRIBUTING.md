# Contributing

Use Node.js 22 or later. Run `npm run audit:public`, `npm test`, `npm run demo` and `node scripts/module-reference.js --check` before submitting a change.

A bug report should include synthetic inputs, expected behavior, actual behavior and the relevant stage. Keep personal chats, tokens, phone numbers, sessions and production dumps out of public issues.

Prefer a correction at the shared cause over another phrase-specific fallback. Include a negative control. Tests should assert observable behavior, not only that a mock was invoked. Do not weaken an expectation to accommodate an incorrect output; explain specification changes separately.

Runtime prompts and command heuristics currently target Brazilian Portuguese. English documentation changes should not silently translate those strings. A behavior translation needs language-specific fixtures and evaluation.

`npm test` must stay offline. Live-provider experiments require an explicit budget, synthetic inputs and a record of model versions, settings and limitations. Keep fixture success, live-model quality and real transport delivery separate in reports.

To refresh the export inventory, run `node scripts/module-reference.js`. To measure the offline suite, run `node scripts/measure-offline.js YYYY-MM-DD`; it executes three repetitions and writes a dated JSON report. Do not relabel an old measurement as current without rerunning it.

Contributions are provided under this repository's MIT license. Preserve attribution and compatible licensing when incorporating third-party code.
