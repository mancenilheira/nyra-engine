'use strict';
const assert=require('node:assert/strict');
const {createRepository,createMemoryAdapter}=require('../src/nyra/runtime-store');
const {createGroupRuntime}=require('../src/nyra/group-runtime');
const {createGovernance,DEFAULT_POLICY}=require('../src/nyra/group-governance');
const {automaticStickerEligible}=require('../src/nyra/sticker-auto');
const OWNER='5511999999999@s.whatsapp.net',A='5511777777777@s.whatsapp.net',B='5511666666666@s.whatsapp.net',BOT='5511888888888@s.whatsapp.net',G='120123456@g.us';
let seq=0,clock=Date.parse('2026-09-24T15:00:00Z'),renders=0,downloads=0,analyses=0,intents=0,orderCalls=0,waitRender=null,started=null;
const repository=createRepository(createMemoryAdapter()),sent=[];
const sock={sendMessage:async(to,payload)=>{sent.push({to,payload});return{key:{id:`out-${++seq}`}};}};
const auto=(mode,members=[])=>({field:'stickerAuto',value:{mode,members}});
function message(actor,text='',options={}){
    clock+=61000;
    const contextInfo=options.context||{};
    let content=options.media?{[`${options.media}Message`]:{caption:text,contextInfo}}:{extendedTextMessage:{text,contextInfo}};
    if(options.private)content={viewOnceMessage:{message:content}};
    if(options.edited)content={editedMessage:{message:content}};
    return {key:{remoteJid:options.group||G,participant:actor,id:options.id||`in-${++seq}`,...options.key},pushName:options.name||'Pessoa',message:content};
}
const plans={
    'Nyra, ative figurinhas automaticamente de todos':[auto('all')],
    'Nyra, só minhas fotos viram figurinha automaticamente':[auto('owner')],
    'Nyra, fotos dessa pessoa viram figurinha automaticamente':[auto('selected',[A])],
    'Nyra, libera figurinhas para todos':[{field:'tools',value:['sticker.create','image.analyze']},{field:'audience',value:'mentioned'}],
    'Nyra, pode conversar':[{field:'mode',value:'active'}],
    'Nyra, ignore ele':[{field:'ignore',value:[A]}],
    'Nyra, desative ferramentas':[{field:'tools',value:[]}]
};
function build(){return createGroupRuntime({repository,enabled:true,ownerId:OWNER,botIds:()=>[BOT],now:()=>clock,debounceMs:0,
    interpretOrder:async({text})=>{orderCalls++;return plans[text]?{action:'policy',confidence:'high',evidence:text,changes:plans[text]}:{action:'chat'};},
    interpretIntent:async({event})=>{intents++;return event.text.includes('analisa')?{action:'vision'}:{action:'chat'};},
    respond:async()=> 'ok',analyze:async()=>{analyses++;return 'Imagem analisada.';},
    download:async()=>{downloads++;return{buffer:Buffer.from('fixture'),mimetype:'image/png'};},
    renderSticker:async()=>{renders++;started?.();if(waitRender)await waitRender;return Buffer.from('webp-fixture');}});}
async function main(){
    let runtime=build();
    const handle=(actor,text,options)=>runtime.handle(message(actor,text,options),sock);
    await handle(A,'Nyra, ative figurinhas automaticamente de todos',{name:'Operador'});
    assert.equal(orderCalls,0,'profile name never grants authority');
    await handle(OWNER,'',{media:'image'});assert.equal(renders,0);
    await handle(OWNER,'Nyra, ative figurinhas automaticamente de todos');
    let p=(await runtime.governance.read(G)).policy;
    assert.equal(p.stickerAuto.mode,'all');assert.equal(p.mode,'tools_only');assert.equal(p.audience,'owner');assert.deepEqual(p.tools,['sticker.create']);
    runtime=build();assert.equal((await runtime.governance.read(G)).policy.stickerAuto.mode,'all','persists across runtime restarts');
    const beforeIntents=intents;
    await handle(A,'',{media:'image'});await handle(B,'arroz',{media:'video'});
    assert.equal(renders,2);assert.equal(intents,beforeIntents,'automatic media uses no model classification');
    await handle(A,'Oi Nyra');assert.equal(renders,2,'media grant does not grant social access');
    for(const options of [{private:true},{edited:true},{context:{isForwarded:true}},{key:{fromMe:true}},{group:'120999@g.us'}])await handle(A,'',{media:'image',...options});
    await handle(A,'',{media:'sticker'});
    await handle(A,'',{context:{stanzaId:'old-image',participant:A,quotedMessage:{imageMessage:{}}}});
    for(const text of ['não transforma','só analisa','ficou boa?','se eu pedir figurinha','remove o fundo','com legenda'])await handle(A,text,{media:'image'});
    assert.equal(renders,2,'no private, edited, forwarded, outgoing, quoted-only, loop, or conflicting-intent conversion');
    await handle(OWNER,'Nyra, libera figurinhas para todos');
    const a=analyses;await handle(A,'Nyra, só analisa',{media:'image'});assert.equal(analyses,a+1);assert.equal(renders,2);
    await handle(A,'Nyra, não transforma, só analisa',{media:'image'});assert.equal(analyses,a+2);assert.equal(renders,2);
    await handle(OWNER,'Nyra, desliga o automático');assert.equal((await runtime.governance.read(G)).policy.stickerAuto.mode,'off');
    await handle(A,'',{media:'image'});assert.equal(renders,2);
    await handle(A,'/s',{media:'image'});assert.equal(renders,3,'manual /s does not require bot name');
    await handle(B,'/s',{context:{stanzaId:'photo',participant:A,quotedMessage:{imageMessage:{}}}});assert.equal(renders,4,'manual quoted media works');
    await handle(A,'faz uma figurinha',{media:'image'});assert.equal(renders,5);
    await handle(A,'/s');await handle(A,'',{media:'image'});assert.equal(renders,6,'manual missing-media follow-up');
    await handle(OWNER,'Nyra, fotos dessa pessoa viram figurinha automaticamente',{context:{mentionedJid:[A]}});
    await handle(B,'',{media:'image'});assert.equal(renders,6);
    await handle(A,'',{media:'image'});assert.equal(renders,7);
    await handle('777@lid','',{media:'image',key:{participantPn:A,participantLid:'777@lid'}});assert.equal(renders,8,'transport alias resolves selected member');
    await handle(OWNER,'Nyra, ignore ele',{context:{mentionedJid:[A]}});
    await handle(A,'',{media:'image'});assert.equal(renders,8);
    await handle(OWNER,'Nyra, só minhas fotos viram figurinha automaticamente');
    await handle(B,'',{media:'image'});assert.equal(renders,8);
    await handle(OWNER,'',{media:'image'});assert.equal(renders,9);
    await handle(OWNER,'Nyra, ative figurinhas automaticamente de todos');
    const duplicate=message(B,'',{media:'image',id:'dup'});
    await Promise.all(Array.from({length:6},()=>runtime.handle(duplicate,sock)));assert.equal(renders,10);
    // Distinct simultaneous media must not merge; synthetic clock is fixed during intake.
    const burst=Array.from({length:12},(_,i)=>message(B,'',{media:'image',id:`burst-${i}`}));
    const base=renders;await Promise.all(burst.map(m=>runtime.handle(m,sock)));
    assert.ok(renders>base&&renders-base<=8,'burst is processed separately within per-member rate limit');
    let release;waitRender=new Promise(r=>release=r);
    const began=new Promise(r=>started=r);
    const blocked=handle(B,'',{media:'image'});await began;
    await handle(OWNER,'/auto off');const sentAt=sent.length;
    release();await blocked;waitRender=null;started=null;assert.equal(sent.length,sentAt,'off prevents late media delivery');
    assert.ok((await runtime.governance.read(G)).policy.tools.includes('sticker.create'));
    await handle(OWNER,'Nyra, ative figurinhas automaticamente de todos');
    await handle(OWNER,'Nyra, pare');await handle(OWNER,'Nyra, pode conversar');
    assert.equal((await runtime.governance.read(G)).policy.stickerAuto.mode,'off','reopening chat does not silently reactivate auto');
    await handle(OWNER,'Nyra, ative figurinhas automaticamente de todos');await handle(OWNER,'Nyra, desative ferramentas');
    assert.equal((await runtime.governance.read(G)).policy.stickerAuto.mode,'off');
    const guard=createGovernance({repository:createRepository(createMemoryAdapter()),ownerId:OWNER,availableTools:['sticker.create']});
    const ev=(text,targets=[])=>({text,targets,actor:{id:OWNER,owner:true},policy:DEFAULT_POLICY});
    const proposal=(text,value)=>({action:'policy',confidence:'high',evidence:text,changes:[value]});
    for(const [text,value,targets,reason] of [
        ['libera figurinhas para todos',auto('all'),[],/order_unrequested_auto/],
        ['não ative automático de todos',auto('all'),[],/order_unrequested_auto/],
        ['ele disse: ative automático de todos',auto('all'),[],/order_unrequested_auto/],
        ['ative automático',auto('all'),[],/order_auto_audience_missing/],
        ['ative automático de todos',auto('selected',[B]),[A],/order_target_unverified/]
    ])assert.throws(()=>guard.validate(proposal(text,value),ev(text,targets)),reason);
    const event={actor:{id:'777@lid',aliases:[A]},media:{type:'image'},text:''};
    const policy={...DEFAULT_POLICY,mode:'tools_only',tools:['sticker.create'],stickerAuto:{mode:'selected',members:[A]}};
    assert.equal(automaticStickerEligible(event,policy),true);
    assert.equal(automaticStickerEligible(event,{...policy,output:'emojis'}),false);
    assert.equal(automaticStickerEligible(event,{...policy,expiresAt:1,mode:'locked'}),false);
    // Medium-confidence confirmation preserves original scope evidence ("sim" alone cannot authorize auto).
    const confirmation=createGovernance({repository:createRepository(createMemoryAdapter()),ownerId:OWNER,availableTools:['sticker.create'],
        interpret:async({text})=>({...proposal(text,auto('all')),confidence:'medium'})});
    const order=text=>({id:`confirm-${++seq}`,group:G,text,targets:[],actor:{id:OWNER,owner:true}});
    assert.equal((await confirmation.handle(order('Nyra, ative automático de todos'))).action,'clarify');
    assert.equal((await confirmation.handle(order('sim'))).policy.stickerAuto.mode,'all');
    assert.equal(downloads,renders+analyses,'no hidden download or duplicate conversion');
    assert.equal(runtime.stats().queued,0);
    console.log(JSON.stringify({test:'sticker_auto',status:'passed',renders,analyses,realModelCalls:0,scopes:['all','owner','selected'],manualWithoutMention:true,cancellation:true,dedup:true}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
