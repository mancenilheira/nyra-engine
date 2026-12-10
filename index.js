'use strict';

// Experimental API: explicit entry points; requiring the package opens no connection.
module.exports = {
    ...require('./src/nyra/runtime-store'),
    createGroupRuntime: require('./src/nyra/group-runtime').createGroupRuntime,
    createAssistantRuntime: require('./src/nyra/assistant-runtime').createAssistantRuntime,
    createMemoryLedger: require('./src/nyra/memory-ledger').createMemoryLedger,
    createExperienceJournal: require('./src/nyra/experience-journal').createExperienceJournal,
    createCausalState: require('./src/nyra/causal-state').createCausalState,
    createProviderBudget: require('./src/nyra/provider-budget').createProviderBudget,
    dialogue: require('./src/nyra/group-dialogue'),
    learning: require('./src/nyra/learning-gate'),
    core: require('./src/nyra/core-policy'),
    modelLifecycle: require('./src/nyra/model-lifecycle'),
    sleep: require('./src/nyra/sleep-state')
};
