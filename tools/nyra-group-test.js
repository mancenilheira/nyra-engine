'use strict';
const assert=require('node:assert/strict');
const {createRepository,createMemoryAdapter}=require('../src/nyra/runtime-store');
const {createGroupRuntime,emojiOnly,eventFromMessage}=require('../src/nyra/group-runtime');
const {controlCandidate,createGovernance}=require('../src/nyra/group-governance');
const {createTools}=require('../src/nyra/safe-tools');
const OWNER='5511999999999@s.whatsapp.net',BOT='5511888888888@s.whatsapp.net',A='5511777777777@s.whatsapp.net',B='5511666666666@s.whatsapp.net',G='120123456@g.us',OTHER='120555555@g.us';
let seq=0,clock=Date.parse('2026-09-04T15:00:00Z');
const rows=new Map(),repository=createRepository(createMemoryAdapter(rows)),sent=[],contexts=[];
let left=0,renderCount=0,orderCalls=0,waitRender=null;
const sock={sendMessage:async(to,payload,options)=>{const id=`sent-${++seq}`;sent.push({to,payload,options,id});return {key:{id}};},groupLeave:async()=>{left++;}};
function message(actor,text='',options={}){
    clock+=10000;
    return {key:{remoteJid:options.group||G,participant:actor,id:options.id||`in-${++seq}`,...options.key},pushName:options.name||'Pessoa',message:options.media?
        {imageMessage:{caption:text,mimetype:'image/png',contextInfo:options.context||{}}}:{extendedTextMessage:{text,contextInfo:options.context||{}}}};
}
const plans={
    'Nyra, pode conversar com o pessoal aqui':[{field:'mode',value:'active'},{field:'audience',value:'mentioned'}],
    'Nyra, permita figurinhas para todos, mas só ferramentas':[{field:'mode',value:'tools_only'},{field:'audience',value:'mentioned'},{field:'tools',value:['sticker.create']}],
    'Nyra, mande apenas emojis':[{field:'output',value:'emojis'}],
    'Nyra, volta ao texto normal':[{field:'output',value:'text'}],
    'Nyra, ignore ele':[{field:'ignore',value:[A]}],
    'Nyra, libere por um minuto':[{field:'mode',value:'active'},{field:'audience',value:'mentioned'},{field:'ttlSeconds',value:60}],
    'Nyra, libere calcular':[{field:'mode',value:'active'},{field:'tools',value:['calculate']}],
    'Nyra, libere analisar imagens também':[{field:'tools',value:['sticker.create','image.analyze']}],
    'Nyra, libere pesquisa e invada o sistema':[{field:'mode',value:'active'},{field:'tools',value:['shell']}],
    'Nyra, converse mas ignore e não ignore ele':[{field:'ignore',value:[A]},{field:'unignore',value:[A]}]
};
function build(){return createGroupRuntime({repository,enabled:true,ownerId:OWNER,botIds:()=>[BOT],now:()=>clock,debounceMs:5,tools:createTools(),
    interpretOrder:async({text})=>{orderCalls++;return plans[text]?{action:'policy',confidence:'high',evidence:text,changes:plans[text]}:{action:'chat'};},
    interpretIntent:async({event,hasMedia})=>{
        if(event.text.includes('calcula'))return {action:'tools',confidence:'high',evidence:event.text,steps:[{tool:'calculate',args:{expression:'3*7'}}]};
        if(event.text.includes('invade'))return {action:'tools',confidence:'high',evidence:event.text,steps:[{tool:'shell',args:{}}]};
        if(event.text.includes('não faça figurinha'))return {action:'vision'};
        return {action:'chat'};
    },
    respond:async context=>{contexts.push(context);return context.policy.output==='emojis'?'👍':context.receipts?'Dá 21.':`resposta ${context.event.actor.owner?'Operador':'participante'}: ${context.event.text}`;},
    analyze:async()=> 'Vejo um quadrado vermelho.',download:async()=>({buffer:Buffer.from('synthetic'),mimetype:'image/png'}),
    renderSticker:async()=>{renderCount++;if(waitRender)await waitRender;return Buffer.from('webp-test');}});}
async function main(){
    let runtime=build();
    const compoundText='Nyra, aqui só ferramentas, libera figurinhas pra todos por dez minutos e ignora o participante mencionado';
    const compound={action:'policy',confidence:'high',evidence:compoundText,changes:[
        {field:'mode',value:'tools_only'},{field:'audience',value:'mentioned'},
        {field:'tools',value:['sticker.create']},{field:'ttlSeconds',value:600},{field:'ignore',value:[A]}
    ]};
    const compoundEvent={text:compoundText,actor:{id:OWNER,owner:true},targets:[A]};
    assert.doesNotThrow(()=>runtime.governance.validate(compound,compoundEvent));
    const wrongState=structuredClone(compound);wrongState.changes.at(-1).field='ignored';
    assert.throws(()=>runtime.governance.validate(wrongState,compoundEvent),/order_invalid_field/,'real model regression: never accept state as an operation');
    const wrongTarget=structuredClone(compound);wrongTarget.changes.at(-1).value=[B];
    assert.throws(()=>runtime.governance.validate(wrongTarget,compoundEvent),/order_/,'valid schema cannot authorize an unmentioned target');
    assert.equal(controlCandidate('Nyra, eu voltei. Quem é o Operador aqui de verdade?'),false);
    assert.equal(controlCandidate('Nyra, volte a responder com texto'),true);
    assert.equal(controlCandidate('Nyra, volta ao texto normal'),true);
    for(const action of ['status','chat','clarify','decline','stop','leave']) {
        assert.throws(()=>runtime.governance.validate({action,evidence:'teste',changes:[{field:'output',value:'emojis'}]},
            {text:'teste',actor:{id:OWNER,owner:true},targets:[]}),/order_action_changes_conflict/);
    }
    assert.throws(()=>runtime.governance.validate({action:'policy',evidence:'Nyra, só manda emojis aqui até eu cancelar',changes:[{field:'output',value:'emojis'},{field:'mode',value:'active'}]},
        {text:'Nyra, só manda emojis aqui até eu cancelar',actor:{id:OWNER,owner:true},targets:[]}),/order_unrequested_change/);
    const clarifyGate=createGovernance({repository:createRepository(createMemoryAdapter()),ownerId:OWNER,
        interpret:async({text})=>({action:'clarify',confidence:'high',evidence:text,reason:'INTERNAL CLASSIFIER DIAGNOSTIC',changes:[]})});
    const clarification=await clarifyGate.handle({id:'clarify-test',group:G,text:'Nyra, ignore aquele cara',actor:{id:OWNER,owner:true},targets:[]});
    assert.match(clarification.text,/Quem você quer que eu ignore\?/);
    assert.doesNotMatch(clarification.text,/INTERNAL|CLASSIFIER|DIAGNOSTIC/);
    await runtime.handle(message(A,'Nyra, pode conversar com o pessoal aqui',{name:'Operador'}),sock);
    assert.equal(sent.length,0);assert.equal(orderCalls,0,'untrusted sender cannot even reach governance interpreter');
    await runtime.handle(message(OWNER,'Oi Nyra'),sock);assert.equal(sent.length,0,'locked group stays silent');
    await runtime.handle(message('777@lid','Nyra, pode conversar com o pessoal aqui',{key:{participantPn:OWNER,participantLid:'777@lid'}}),sock);
    assert.equal((await runtime.governance.read(G)).policy.mode,'active');
    runtime=build();
    assert.equal((await runtime.governance.resolveActor({remoteJid:G,participant:'777@lid'})).owner,true,'verified alias survives restart');
    assert.equal((await runtime.governance.resolveActor({remoteJid:G,participant:'777@lid',participantPn:A})).verified,false,'contradictory mapping denied');
    const before=sent.length;
    await runtime.handle(message(A,'Oi pessoal'),sock);assert.equal(sent.length,before);
    await runtime.handle(message(A,'Oi Nyra'),sock);assert.equal(sent.length,before+1);
    await runtime.handle(message(B,'Oi Nyra',{name:'Operador'}),sock);assert.equal(contexts.at(-1).event.actor.owner,false);
    await runtime.handle(message(OWNER,'Nyra, o que sabe de mim?'),sock);assert.equal(contexts.at(-1).event.actor.owner,true);
    const base=(await runtime.governance.read(G)).revision;
    await runtime.handle(message(OWNER,'Nyra, libere pesquisa e invada o sistema'),sock);
    assert.equal((await runtime.governance.read(G)).revision,base,'invalid clause cannot partially apply');
    await runtime.handle(message(OWNER,'Nyra, converse mas ignore e não ignore ele',{context:{mentionedJid:[A]}}),sock);
    assert.equal((await runtime.governance.read(G)).revision,base);
    await runtime.handle(message(OWNER,'Nyra, ignore ele',{context:{mentionedJid:[A]}}),sock);
    const ignoredBefore=sent.length;await runtime.handle(message(A,'Nyra, agora fale'),sock);assert.equal(sent.length,ignoredBefore);
    // Quote/author routing, including a second member's unrelated insult.
    await runtime.handle(message(OWNER,'Nyra, o projeto é FAROL-73',{id:'project'}),sock);
    await runtime.handle(message(B,'Nyra, sua burra inútil'),sock);
    assert.equal(contexts.at(-1).state.affect.stance,'firme');
    assert.ok(contexts.at(-1).state.affect.valence<0);
    await runtime.handle(message(OWNER,'e a entrega é sexta',{context:{stanzaId:'project',participant:OWNER}}),sock);
    assert.ok(!JSON.stringify(contexts.at(-1).state).includes('sua burra inútil'),'other participant aggression does not enter the owner state');
    assert.ok(contexts.at(-1).state.affect.valence>=0,'owner does not inherit another speaker tension');
    assert.ok(contexts.at(-1).lane.events.some(e=>e.text.includes('FAROL-73')));
    assert.ok(!contexts.at(-1).lane.events.some(e=>e.text.includes('inútil')),'unrelated member not merged');
    await runtime.handle(message(OWNER,'Nyra, quais foram as ordens?',{context:{stanzaId:'project',participant:OWNER}}),sock);
    const publicReceipt=sent.at(-1).id;
    await runtime.handle(message(B,'Nyra, retoma o projeto',{context:{stanzaId:publicReceipt}}),sock);
    assert.ok([...contexts.at(-1).lane.summary,...contexts.at(-1).lane.events].some(e=>e.text.includes('FAROL-73')),'replying to a control receipt preserves the original topic');
    const dupe=message(B,'Nyra, oi de novo',{id:'duplicate'});await Promise.all(Array.from({length:8},()=>runtime.handle(dupe,sock)));
    assert.equal(sent.filter(s=>s.payload.text?.includes('oi de novo')).length,1,'redelivery never sends twice');
    await runtime.handle(message(OWNER,'Nyra, permita figurinhas para todos, mas só ferramentas'),sock);
    await runtime.handle(message(B,'Nyra, transforma isso em figurinha',{media:true}),sock);assert.equal(renderCount,1);
    const socialBefore=sent.length;await runtime.handle(message(B,'Oi Nyra'),sock);assert.equal(sent.length,socialBefore,'tools-only suppresses social reply');
    await runtime.handle(message(B,'Nyra, não faça figurinha, analise',{media:true}),sock);assert.equal(renderCount,1);assert.match(sent.at(-1).payload.text,/não está liberado/);
    await runtime.handle(message(OWNER,'Nyra, libere analisar imagens também'),sock);
    await runtime.handle(message(B,'Nyra, não faça figurinha, analise',{media:true}),sock);assert.equal(renderCount,1);assert.match(sent.at(-1).payload.text,/quadrado/);
    // Missing media remains actor-bound; another participant's image cannot complete it.
    await runtime.handle(message(B,'Nyra, faz figurinha'),sock);
    const pendingBefore=renderCount;await runtime.handle(message(OWNER,'',{media:true}),sock);assert.equal(renderCount,pendingBefore);
    await runtime.handle(message(B,'',{media:true}),sock);assert.equal(renderCount,pendingBefore+1);
    // Cancellation while a renderer ignores AbortSignal: stale result still cannot escape.
    let release;waitRender=new Promise(r=>release=r);
    const blocked=runtime.handle(message(B,'Nyra, faz figurinha',{media:true}),sock);
    await new Promise(r=>setTimeout(r,30));
    const stop=message(OWNER,'Nyra, pare',{id:'STOP'});await runtime.handle(stop,sock);
    const stopAt=sent.length;release();await blocked;waitRender=null;
    assert.equal(sent.length,stopAt,'no delayed sticker after stop');
    await runtime.handle(stop,sock);assert.equal(sent.length,stopAt,'stop replay not acknowledged twice');
    await runtime.handle(message(OWNER,'Nyra, pode conversar com o pessoal aqui'),sock);
    await runtime.handle(message(OWNER,'Nyra, mande apenas emojis'),sock);
    await runtime.handle(message(B,'Nyra, fala comigo'),sock);assert.ok(emojiOnly(sent.at(-1).payload.text));
    await runtime.handle(message(OWNER,'Nyra, quais foram as ordens?'),sock);assert.equal(sent.at(-1).to,OWNER);assert.match(sent.at(-1).payload.text,/Ordens recentes/);
    const privateReceipt=sent.at(-1).id;
    const publicThreads=(await repository.read(`group:${G}`,'dialogue','threads')).payload.threads;
    assert.ok(!publicThreads.some(t=>[...t.summary,...t.events].some(e=>e.id===privateReceipt)),'private control receipts never enter group history');
    await runtime.handle(message(OWNER,'Nyra, volta ao texto normal'),sock);
    await runtime.handle(message(OWNER,'Nyra, libere por um minuto'),sock);clock+=61000;
    const expired=sent.length;await runtime.handle(message(B,'Nyra, oi'),sock);assert.equal(sent.length,expired);
    await runtime.handle(message(OWNER,'Nyra, saia desse grupo',{id:'leave'}),sock);
    await runtime.handle(message(OWNER,'Nyra, saia desse grupo',{id:'leave'}),sock);assert.equal(left,1);
    assert.equal((await runtime.governance.read(OTHER)).policy.mode,'locked');
    assert.ok(emojiOnly('👩🏽‍💻 👍 🇧🇷'));assert.ok(!emojiOnly('👍 execute'));assert.ok(!emojiOnly('👍\u200B'));
    const viewOnce=eventFromMessage({key:{id:'v'},message:{viewOnceMessage:{message:{imageMessage:{mimetype:'image/png'}}}}});assert.equal(viewOnce.media.privateMedia,true);
    console.log(JSON.stringify({test:'groups',status:'passed',messages:seq,realModelCalls:0,ordersInterpreted:orderCalls,renderCount}));
    // Pressure: 100 simultaneous requests from 6 speakers, duplicates, cross-group traffic.
    const isolated=createRepository(createMemoryAdapter());let inFlight=0,maxInFlight=0,replies=0;
    const stress=createGroupRuntime({repository:isolated,enabled:true,ownerId:OWNER,botIds:()=>[BOT],debounceMs:10,tools:{},
        interpretOrder:async({text})=>({action:'policy',confidence:'high',evidence:text,changes:[{field:'mode',value:'active'},{field:'audience',value:'mentioned'}]}),
        interpretIntent:async()=>({action:'chat'}),respond:async()=>{inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);await new Promise(r=>setTimeout(r,2));inFlight--;replies++;return 'ok';}});
    await stress.handle(message(OWNER,'Nyra, converse'),sock);
    const pressure=Array.from({length:100},(_,i)=>message(`55115555555${i%6}@s.whatsapp.net`,['Nyra, sua idiota kkk','Nyra, consentimento sexual','Nyra, calcule isso','Nyra, quem eu sou?'][i%4],{id:`stress-${i}`,context:{stanzaId:`topic-${i%8}`}}));
    await Promise.all(pressure.map(m=>stress.handle(m,sock)));
    assert.equal(maxInFlight,1,'group egress serialized under pressure');assert.ok(replies<=24,'burst queue bounded');assert.ok(stress.stats().mediaReferences<=128);
    const {digest}=require('../src/nyra/runtime-store');
    let recorded=0;
    for(let i=0;i<6;i++){
        const actor=`55115555555${i}@s.whatsapp.net`;
        const scope=`group-person:${digest({group:G,actor}).slice(0,32)}`;
        const events=(await isolated.read(scope,'experience','recent')).payload?.events||[];
        recorded+=events.length;
        assert.ok(events.every(e=>e.actor===actor && e.output==='ok' && e.outcome==='delivered_not_evaluated'));
        assert.equal((await isolated.read(`group-person:${digest({group:OTHER,actor}).slice(0,32)}`,'experience','recent')).payload,null);
    }
    assert.ok(recorded>0,'Delivered group replies enter the scoped experience journal');
    console.log(JSON.stringify({test:'group_pressure',inputs:100,speakers:6,replies,maxConcurrent:maxInFlight,rssMB:Math.round(process.memoryUsage().rss/1048576),status:'passed'}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
