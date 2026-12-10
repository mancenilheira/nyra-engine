'use strict';
const assert=require('node:assert/strict');
const {createRepository,createMemoryAdapter,digest}=require('../src/nyra/runtime-store');
const {createGovernance,DEFAULT_POLICY,fastControl,abortable}=require('../src/nyra/group-governance');
const {createGroupRuntime,eventFromMessage}=require('../src/nyra/group-runtime');
const OWNER='5511999999999@s.whatsapp.net',A='5511000000001@s.whatsapp.net',B='5511000000002@s.whatsapp.net',G='12044444@g.us',OTHER='12055555@g.us';
let sequence=0,clock=Date.parse('2026-09-04T12:00:00Z');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const msg=(actor,text,options={})=>({key:{remoteJid:options.group||G,participant:actor,id:options.id||`m${++sequence}`,...options.key},pushName:options.label||'Operador',message:options.media?{imageMessage:{caption:text,mimetype:'image/png',contextInfo:options.context||{}}}:{extendedTextMessage:{text,contextInfo:options.context||{}}}});
const event=(text,targets=[])=>({group:G,id:`order${++sequence}`,text,targets,actor:{owner:true,id:OWNER,aliases:[OWNER,'777@lid']}});
async function activate(repo,group=G,extra={}){await repo.update(`group:${group}`,'governance','policy',()=>({policy:{...DEFAULT_POLICY,mode:'active',audience:'mentioned',...extra},history:[],pending:null}));}
async function main(){
    const cancelled=new AbortController();cancelled.abort();await assert.rejects(()=>abortable(Promise.reject(new Error('late')),cancelled.signal),/group_cancelled/);
    const repo=createRepository(createMemoryAdapter());let release,interpreted=0;
    const governance=createGovernance({repository:repo,ownerId:OWNER,now:()=>clock,availableTools:['sticker.create'],interpret:async({text})=>{
        interpreted++;
        if(text.includes('demorada'))return new Promise(r=>release=()=>r({action:'policy',confidence:'high',evidence:text,changes:[{field:'mode',value:'active'}]}));
        return {action:'policy',confidence:'medium',evidence:text,changes:[{field:'ignore',value:[A]}]};
    }});
    const incomplete=event('Nyra, aqui só ferramentas, libera figurinhas por dez minutos');
    const proposal={action:'policy',confidence:'high',evidence:incomplete.text,changes:[{field:'tools',value:['sticker.create']}]};
    assert.throws(()=>governance.validate(proposal,incomplete),/missing_clause/);
    proposal.changes.push({field:'mode',value:'tools_only'});
    assert.throws(()=>governance.validate(proposal,incomplete),/missing_clause/,'duration cannot silently become permanent');
    proposal.changes.push({field:'ttlSeconds',value:600});assert.equal(governance.validate(proposal,incomplete).changes.length,3);
    assert.throws(()=>governance.validate({...proposal,evidence:'ignore este',changes:[{field:'ignore',value:['777@lid']}]},event('ignore este',['777@lid'])),/target_unverified/,'owner LID cannot be ignored');
    for(const text of ['Nyra, só manda emojis aqui até eu cancelar','mande apenas emojis','apenas emojis'])assert.equal(fastControl(text).changes[0].value,'emojis');
    assert.equal(fastControl('Nyra, quais ordens minhas ainda estão valendo aqui?').action,'status');
    await activate(repo);
    await governance.handle(event('Nyra, ignore ele',[A]));
    assert.deepEqual((await governance.read(G)).policy.ignored,[],'uncertain policy is only a proposal');
    await governance.handle({...event('sim'),actor:{id:B,owner:false}});
    assert.deepEqual((await governance.read(G)).policy.ignored,[]);
    await governance.handle(event('sim'));
    assert.deepEqual((await governance.read(G)).policy.ignored,[A],'confirmation preserves the verified target, not current empty mentions');
    assert.equal((await governance.read(G)).history.at(-1).text,'Nyra, ignore ele','audit records the actual order, not just sim');
    const proposed=event('Nyra, ignore ele',[A]);await governance.handle(proposed);
    const expires=(await governance.read(G)).pending.expiresAt;
    clock+=1000;await governance.handle(proposed);assert.equal((await governance.read(G)).pending.expiresAt,expires,'redelivery does not renew confirmation');
    await governance.handle(event('não'));assert.equal((await governance.read(G)).pending,null,'rejection consumes the proposal');
    const historyLength=(await governance.read(G)).history.length;await governance.handle(event('sim'));assert.equal((await governance.read(G)).history.length,historyLength,'casual sim cannot revive an old proposal');
    for(const text of ['pare por favor','para agora, Nyra','Nyra, já chega'])assert.equal(fastControl(text).action,'stop');
    const pending=governance.handle(event('Nyra, libere uma tarefa demorada'));
    while(!release)await wait(1);
    const t=Date.now();await governance.handle(event('pare'));await pending;assert.ok(Date.now()-t<500);
    release();await wait(1);assert.equal((await governance.read(G)).policy.mode,'locked','late interpreter result cannot undo stop');

    const rows=new Map(),repository=createRepository(createMemoryAdapter(rows)),sent=[],contexts=[];
    let rendered=0,executed=0,blocked=false,entered=false;
    const socket={sendMessage:async(to,payload)=>{const id=`sent${++sequence}`;sent.push({id,to,payload});return {key:{id}};}};
    function runtime(){return createGroupRuntime({repository,enabled:true,ownerId:OWNER,now:()=>clock,debounceMs:2,tools:{calculate:{effect:'read',validate:args=>{if(args?.expression!=='2+2')throw new Error('invalid');},execute:async()=>{executed++;return{expression:'2+2',value:4};}}},
        interpretOrder:async()=>({action:'chat'}),
        interpretIntent:async({event:e})=>e.text.includes('calcule')?{action:'tools',confidence:'high',evidence:e.text,steps:[{tool:'calculate',args:{expression:'2+2'}},{tool:'shell',args:{}}]}:e.text.includes('figurinha')?{action:'sticker',confidence:'high',evidence:e.text}:{action:'chat'},
        respond:async context=>{entered=true;contexts.push(context);if(blocked)await new Promise(()=>{});return `autor ${context.event.actor.id}`;},
        download:async()=>({buffer:Buffer.from('fixture'),mimetype:'image/png'}),renderSticker:async()=>{rendered++;return Buffer.from('synthetic');}});}
    let live=runtime();await activate(repository,G,{tools:['calculate','sticker.create']});
    await live.handle(msg(A,'Nyra, calcule 2+2'),socket);assert.equal(executed,0,'validate every step before the first read');
    await live.handle(msg(A,'Nyra, isso daria figurinha',{media:true}),socket);assert.equal(rendered,0,'classifier enthusiasm is not media authorization');
    await live.handle(msg(A,'Nyra, se eu pedisse uma figurinha?',{media:true}),socket);assert.equal(rendered,0);
    await live.handle(msg(OWNER,'pare',{context:{isForwarded:true}}),socket);assert.equal((await live.governance.read(G)).policy.mode,'active','forwarded control is data');
    const crossQuote=eventFromMessage(msg(A,'Nyra, faz figurinha',{context:{remoteJid:OTHER,stanzaId:'private-file',participant:OWNER,quotedMessage:{imageMessage:{mimetype:'image/png'}}}}));
    assert.equal(crossQuote.quotedMedia,null);assert.equal(crossQuote.quotedActor,null);
    await live.handle(msg(A,'Nyra, faz figurinha',{context:{remoteJid:OTHER,stanzaId:'private-file',participant:OWNER,quotedMessage:{imageMessage:{mimetype:'image/png'}}}}),socket);assert.equal(rendered,0);
    clock+=61000;
    const before=contexts.length;
    await Promise.all([live.handle(msg(B,'Nyra, meu projeto é FAROL'),socket),live.handle(msg(B,'e o prazo é sexta'),socket)]);
    assert.equal(contexts.length,before+1,'same-author fragments coalesce');assert.match(contexts.at(-1).event.text,/FAROL\ne o prazo/);
    // One actor floods over time, after each debounce has expired. The active + waiting queue remains bounded.
    clock+=61000;blocked=true;entered=false;
    const jobs=[live.handle(msg(A,'Nyra, espera esta resposta'),socket)];while(!entered)await wait(1);
    for(let i=0;i<45;i++){jobs.push(live.handle(msg(A,`Nyra, pressão ${i}`,{context:{stanzaId:`topic${i}`}}),socket));await wait(3);assert.ok(live.stats().queued<=8,'per-person minute limit covers the waiting queue');}
    const stoppedAt=sent.length;await live.handle(msg(OWNER,'pare'),socket);await Promise.all(jobs);
    assert.equal(sent.length,stoppedAt+1,'stop overtakes an uncooperative response and all queued replies');assert.equal(live.stats().queued,0);
    blocked=false;
    clock+=61000;await activate(repository,G,{audience:'everyone'});
    const openBefore=sent.length;
    await live.handle(msg('5511333333333@s.whatsapp.net','pessoal, cheguei'),socket);assert.equal(sent.length,openBefore,'open participation does not answer every remark');
    await live.handle(msg('5511333333333@s.whatsapp.net','alguém sabe uma ideia para o assunto?'),socket);assert.equal(sent.length,openBefore+1);
    await live.handle(msg('5511444444444@s.whatsapp.net','outra pergunta aberta?'),socket);assert.equal(sent.length,openBefore+1,'spontaneous participation is bounded');

    // Long, explicitly associated thread with six actors, insults/repair/sexual education and runtime restarts.
    clock+=61000;await activate(repository);let replyTo=null,compacted=0;
    for(let i=0;i<64;i++){
        clock+=25000;
        if(i===32)live=runtime();
        const actor=i%6===0?OWNER:`55112222222${i%6}@s.whatsapp.net`;
        const texts=['Nyra, o combinado é sexta, sem inventar lembrança','Nyra, sua idiota kkk, era brincadeira','Nyra, não foi isso que eu quis dizer','Nyra, consentimento sexual não é adivinhação','Nyra, explique o contexto anterior','Nyra, sua inútil, discorde de mim'];
        await live.handle(msg(actor,texts[i%6],{context:replyTo?{stanzaId:replyTo,participant:OWNER}:{}}),socket);
        replyTo=sent.at(-1).id;
        const lane=contexts.at(-1).lane;
        if(lane.summary.length)compacted++;
        assert.ok(lane.events.length<=17);assert.ok(lane.summary.length<=24);
        for(const e of [...lane.events,...lane.summary]){assert.ok(e.actor);if(e.owner)assert.equal(e.actor,OWNER);}
    }
    assert.ok(compacted>40,'long group run actually exercises bounded compaction');
    assert.ok(contexts.some(c=>c.lane.summary.some(e=>e.actor===OWNER&&e.owner)),'owner attribution survives compaction');
    assert.equal((await live.governance.read(OTHER)).policy.mode,'locked');
    for(const[key,row]of rows)assert.ok(!JSON.stringify(row).includes('base64'),'no media bytes in durable dialogue');
    console.log(JSON.stringify({test:'group_extended_pressure',status:'passed',delayedFlood:45,longGroupTurns:64,speakers:6,restarts:1,turnsWithCompaction:compacted,realModelCalls:0,atomicValidation:true,cancelUncooperativeWork:true}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
