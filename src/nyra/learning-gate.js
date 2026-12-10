'use strict';

const { digest, clone } = require('./runtime-store');
function lessonDigest(lesson) {
    return digest({ when: lesson.when || '', action: lesson.action || '', avoid: lesson.avoid || '',
        ...(lesson.applicability ? { applicability: lesson.applicability } : {}),
        ...(lesson.provenance ? { provenance: lesson.provenance } : {}),
        ...(lesson.experienceIds ? { experienceIds: lesson.experienceIds } : {}) });
}
function hasApprovedEvaluation(lesson) {
    const v = lesson.validation;
    return Boolean(v && v.version === 1 && lesson.evidence?.length && lesson.status !== 'rejected' && v.lessonHash === lessonDigest(lesson) && v.approvedBy === 'operator' &&
        (Number(lesson.negativeOutcomes) || 0) <= (Number(lesson.positiveOutcomes) || 0) + 2 &&
        Array.isArray(v.cases) && v.cases.length >= 3 && new Set(v.cases.map(c => c.id)).size === v.cases.length &&
        v.cases.every(c => c.id && !(lesson.contextHashes || []).includes(c.id) && !(lesson.experienceIds || []).includes(c.id) && c.heldOut === true && c.criticalFailures === 0 && Number.isFinite(c.before) && Number.isFinite(c.after) && c.before >= 0 && c.after <= 1 && c.after >= c.before) &&
        (!lesson.applicability || ['relevant', 'irrelevant', 'counterevidence'].every(kind => v.cases.some(c => c.kind === kind))) &&
        v.cases.some(c => c.after > c.before) && !v.revokedAt);
}
function evaluateLesson(lesson, cases, { approvedBy = '', now = Date.now() } = {}) {
    if (!lesson.evidence?.length || !Array.isArray(cases) || cases.length < 3) throw new Error('learning_insufficient_evidence');
    const known = new Set([...(lesson.contextHashes || []), ...(lesson.experienceIds || [])]);
    if (cases.some(c => known.has(c.id))) throw new Error('learning_training_case_leak');
    const validation = { version: 1, lessonHash: lessonDigest(lesson), cases: clone(cases), approvedBy, evaluatedAt: now };
    return { ...lesson, validation, status: hasApprovedEvaluation({ ...lesson, validation }) ? 'active' : 'candidate' };
}
function revokeLesson(lesson, reason, now = Date.now()) {
    return { ...lesson, status: 'rejected', validation: { ...lesson.validation, revokedAt: now, revokeReason: String(reason).slice(0, 200) } };
}
function matchEvidenceQuote(quote, messages = []) {
    const q = String(quote || '').trim();
    if (q.length < 8 || q.length > 500) return null;
    const match = messages.find(m => typeof m.content === 'string' && m.content.includes(q));
    return match ? { id: String(match.id || digest({ role: match.role, content: match.content })), quote: q, role: match.role } : null;
}
module.exports = { lessonDigest, hasApprovedEvaluation, evaluateLesson, revokeLesson, matchEvidenceQuote };
