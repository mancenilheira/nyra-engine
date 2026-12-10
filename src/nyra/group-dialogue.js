'use strict';

const { digest } = require('./runtime-store');
const TTL_MS = 30 * 60 * 1000;
const MAX_LANE_BYTES = 24000;
const bytes = value => Buffer.byteLength(JSON.stringify(value));
const records = lane => [...(lane.summary || []), ...(lane.events || [])];
const hasMessage = (lane, id) => !!id && records(lane).some(e => e.id === id || e.ids?.includes(id));
const recentActor = (lane, actor, now, windowMs) => records(lane).some(e => !e.observedOnly && e.actor === actor && now >= e.at && now - e.at < windowMs);

function boundLane(lane) {
    lane.summary ||= [];
    lane.omitted ||= 0;
    if (lane.events.length > 16) lane.summary.push(...lane.events.splice(0, 8));
    while (lane.summary.length > 24) { lane.summary.shift(); lane.omitted++; }
    // Keep complete attributed statements, never sever a late negation/condition.
    // Eviction is explicit and byte-bounded, including multi-byte text and JSON escaping.
    while (bytes(lane) > MAX_LANE_BYTES && (lane.summary.length || lane.events.length > 1)) {
        (lane.summary.length ? lane.summary : lane.events).shift(); lane.omitted++;
    }
    if (bytes(lane) > MAX_LANE_BYTES) throw new Error('group_dialogue_record_too_large');
    return lane;
}
function appendEvent(lane, record) {
    if (!hasMessage(lane, record.id)) lane.events.push(record);
    lane.at = record.at;
    return boundLane(lane);
}
function routeDialogue(old, event, now, switches) {
    const threads = (old?.threads || []).filter(t => now - t.at < TTL_MS);
    let lane = event.replyTo && threads.find(t => hasMessage(t, event.replyTo));
    if (!lane && !switches && !event.replyTo) lane = threads.findLast(t => recentActor(t, event.actor.id, now, 45000));
    if (!lane) lane = { id: digest({ group: event.group, message: event.id }).slice(0, 24), actor: event.actor.id, events: [], summary: [], omitted: 0 };
    if(event.singleReply && event.original && !hasMessage(lane,event.replyTo)){
        const o=event.original;
        appendEvent(lane,{id:o.id,actor:o.actor.id,owner:o.actor.owner===true,label:o.label,text:o.text,at:o.at});
    }
    lane.quoteUnavailable = !!event.replyTo && !hasMessage(lane, event.replyTo);
    appendEvent(lane, { id: event.id, ids: event.ids || [event.id], actor: event.actor.id, owner: event.actor.owner === true,
        label: event.actor.owner ? 'Operador' : event.label, text: event.text, at: now,
        ...(event.observedOnly?{observedOnly:true}:{}) });
    // Select BEFORE evicting; touching an old thread promotes it to most-recent.
    return { threads: [...threads.filter(t => t.id !== lane.id), lane].slice(-8), selected: lane.id };
}
function dialogueEvidence(lane, maxBytes = 20000) {
    const selected = [];
    // Routing IDs/timestamps stay in storage; the model needs attribution and text,
    // not repeated transport metadata on every turn of a long conversation.
    const all = records(lane).map(({ actor, owner, label, text, replyToActor, replyToOwner, recipientUnknown }) => ({ actor, owner: owner === true, label, text,
        ...(recipientUnknown?{recipientUnknown:true}:{}),
        ...(replyToActor ? { replyToActor, replyToOwner: replyToOwner === true } : {}) }));
    for (const record of all.toReversed()) {
        if (bytes([record, ...selected]) > maxBytes) break;
        selected.unshift(record);
    }
    return { statements: selected, omitted: (lane.omitted || 0) + all.length - selected.length,
        quoteUnavailable: lane.quoteUnavailable === true, kind: 'bounded_literal_history_not_permanent_memory' };
}
function nearbyDialogue(threads, event, laneId, now) {
    const text=String(event.text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    // Related social reference, not a license to blend independent topics.
    if(event.replyTo || /mudando de assunto|outra coisa|outro assunto|esquece isso/.test(text) ||
        !/\b(?:ele|ela|eles|elas|dele|dela)\b|\bte (?:desmerecendo|xingando|zoando|provocando|criticando|elogiando)\b/.test(text))return [];
    const seen=new Set(),result=[];
    const candidates=threads.filter(t=>t.id!==laneId).flatMap(records).filter(r=>now>=r.at&&now-r.at<120000).sort((a,b)=>b.at-a.at);
    for(const record of candidates){
        if(seen.has(record.id))continue;seen.add(record.id);
        if(result.length>=6||bytes([...result,record])>6000)break;
        result.unshift(record);
    }
    return result;
}
module.exports = { routeDialogue, appendEvent, hasMessage, recentActor, dialogueEvidence, nearbyDialogue, MAX_LANE_BYTES };
