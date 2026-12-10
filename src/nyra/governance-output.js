'use strict';
// Shape is constrained by the provider where supported. Authorization and
// intent remain the responsibility of group-governance.validate/handle.
const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const enumeration = values => ({ type: 'string', enum: values });
const strings = { type: 'array', items: { type: 'string' } };
const GOVERNANCE_SCHEMA = object({
    action: enumeration(['policy', 'stop', 'leave', 'status', 'chat', 'clarify', 'decline']),
    confidence: enumeration(['high', 'medium', 'low']),
    contextUse: enumeration(['continuation', 'new']),
    evidence: { type: 'string' }, reason: { type: 'string' }, message: { type: 'string' },
    // Compact union avoids repeating identical array/object definitions for
    // every operation. The local validator checks field/value compatibility.
    changes: { type: 'array', items: object({
        field: enumeration(['mode','audience','output','tools','stickerAuto','ignore','unignore','ttlSeconds']),
        value: { anyOf: [
            enumeration(['locked','active','tools_only','owner','mentioned','everyone','text','emojis']),
            strings, { type: ['integer','null'] },
            object({ mode: enumeration(['off','all','owner','selected']), members: strings })
        ] }
    }) }
});
function governanceResponseFormat(model) {
    // Explicit capability list: future lifecycle replacements do not inherit
    // support from a similar name. Their JSON still faces the same validator.
    return ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'].includes(model)
        ? { type: 'json_schema', json_schema: { name: 'nyra_group_order', strict: true, schema: GOVERNANCE_SCHEMA } }
        : { type: 'json_object' };
}
module.exports = { GOVERNANCE_SCHEMA, governanceResponseFormat };
