'use strict';
const assert=require('node:assert/strict');
const {createStickerProgress}=require('../src/nyra/sticker-progress');
const {createGroupRuntime}=require('../src/nyra/group-runtime');
const {createRepository,createMemoryAdapter}=require('../src/nyra/runtime-store');
const {DEFAULT_POLICY}=require('../src/nyra/group-governance');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const OWNER='5511999999999@s.whatsapp.net',A='5511777777777@s.whatsapp.net',B='5511666666666@s.whatsapp.net',G='120123@g.us',BOT='5511888888888@s.whatsapp.net';

async function progressUnit(){
 const calls=[];let fail=false,blocked=false,claims=0;
 const sock={sendMessage:async(g,p)=>{calls.push(p);if(fail)throw Error('offline');return{key:{id:'status-key'}};}};
 const build=(extra={})=>createStickerProgress({sock,group:G,quoted:{},check:async()=>{if(blocked)throw Error('group_cancelled');},claim:async()=>{claims++;return true;},recordFailure:async()=>{},delayMs:5,...extra});
 let p=build();await p.finish('Pronta.');await sleep(15);assert.equal(calls.length,0,'fast conversion stays quiet');
 p=build();await sleep(20);p.phase('Convertendo…');await p.finish('Pronta.');
 assert.equal(calls.filter(c=>!c.edit).length,1);assert.equal(calls.at(-1).text,'Pronta.');assert.equal(calls.at(-1).edit.id,'status-key');
 const before=calls.length;p=build();p.cancel();await sleep(15);assert.equal(calls.length,before);
 p=build();await sleep(20);blocked=true;const count=calls.length;await p.finish('Pronta.');assert.equal(calls.length,count,'no edits after revocation');blocked=false;
 fail=true;p=build();await sleep(20);const failedAt=calls.length;assert.equal(await p.finish('Pronta.'),false);assert.equal(calls.length,failedAt,'uncertain receipt is not resent');fail=false;
 // An unresolved transport must not hold the conversion queue indefinitely.
 p=build({sock:{sendMessage:()=>new Promise(()=>{})},timeoutMs:10});await sleep(25);assert.equal(await p.finish('Pronta.'),false);
}

async function fixture({auto=false,delay=0,failRender=false,failDelivery=false,failProgress=false}={}){
 const repo=createRepository(createMemoryAdapter()),sent=[],downloads=[],rendered=[];
 await repo.update(`group:${G}`,'governance','policy',()=>({policy:{...DEFAULT_POLICY,mode:'tools_only',audience:'everyone',tools:['sticker.create','image.analyze'],stickerAuto:{mode:auto?'all':'off',members:[]}},history:[]}));
 let seq=0,intents=0,clock=Date.now();
 const sock={sendMessage:async(to,p,opts)=>{
  const key={id:`out-${++seq}`,remoteJid:to,fromMe:true};sent.push({to,p,quote:opts?.quoted?.key?.id,key});
  if((p.sticker&&failDelivery)||(!p.sticker&&failProgress))throw Error('transport_uncertain');
  return{key};
 }};
 const runtime=createGroupRuntime({repository:repo,enabled:true,ownerId:OWNER,botIds:()=>[BOT],now:()=>clock,debounceMs:5,stickerProgressDelayMs:2,
  interpretOrder:async()=>({action:'chat'}),interpretIntent:async()=>{intents++;return{action:'clarify',question:'Indevida?'};},respond:async()=>{throw Error('unexpected social model');},
  analyze:async()=> 'Análise',download:async target=>{downloads.push(target.id);await sleep(delay);return{buffer:Buffer.from(target.id),mimetype:'image/png'};},
  renderSticker:async input=>{rendered.push(input);await sleep(delay);if(failRender)throw Error('sticker_worker_unreachable');return Buffer.from(`webp:${input.buffer}`);}});
 const message=(id,actor,text='',{media=false,quote=null,type='image'}={})=>({key:{id,remoteJid:G,participant:actor},message:media?{[`${type}Message`]:{caption:text}}:{extendedTextMessage:{text,contextInfo:quote?{stanzaId:quote.id,participant:quote.actor,quotedMessage:{[`${quote.type||'video'}Message`]:{}}}:{}}}});
 return{repo,sent,downloads,rendered,runtime,message,handle:m=>runtime.handle(m,sock),intents:()=>intents,next:()=>{clock+=61000;}};
}

async function main(){
 await progressUnit();
 const f=await fixture();
 for(const [i,text]of ['O bagulho é 12 e meia','esse vídeo ficou bom','kkkkkk','não','isso daria uma figurinha'].entries()){
  f.next();await f.handle(f.message(`remark-${i}`,OWNER,text,{quote:{id:'peer-video',actor:A}}));
 }
 assert.equal(f.intents(),0);assert.equal(f.downloads.length,0);assert.equal(f.sent.length,0,'peer conversation is silent even for owner');
 f.next();await f.handle(f.message('manual',OWNER,'/s',{quote:{id:'peer-video',actor:A}}));assert.equal(f.sent.filter(x=>x.p.sticker).length,1);
 f.next();await f.handle(f.message('addressed',OWNER,'Nyra, isso daria uma figurinha?',{quote:{id:'peer-video',actor:A}}));assert.equal(f.intents(),1,'explicit address can ask clarification');
 const b=await fixture({auto:true,delay:12});
 const inputs=[
  b.message('a1',A,'',{media:true}),b.message('b1',B,'',{media:true,type:'video'}),
  b.message('a2',A,'/s',{quote:{id:'shared-video',actor:B}}),b.message('b2',B,'/s',{quote:{id:'shared-video',actor:A}}),
  b.message('a3',A,'/s',{quote:{id:'shared-video',actor:B}}),b.message('b3',B,'',{media:true})
 ];
 await Promise.all([...inputs,inputs[0]].map(b.handle));
 const stickers=b.sent.filter(x=>x.p.sticker),statuses=b.sent.filter(x=>x.p.text&&!x.p.edit),edits=b.sent.filter(x=>x.p.edit);
 assert.equal(stickers.length,6);assert.equal(statuses.length,6);assert.equal(new Set(b.rendered.map(x=>x.operationId)).size,6);
 for(const input of inputs){
  const id=input.key.id,s=stickers.find(x=>x.quote===id),status=statuses.find(x=>x.quote===id);
  assert.ok(s&&status,`isolated receipt for ${id}`);
  assert.equal(s.p.sticker.toString(),`webp:${['a2','b2','a3'].includes(id)?'shared-video':id}`);
  const final=edits.filter(x=>x.p.edit.id===status.key.id).at(-1);assert.equal(final.p.text,'Pronta.');
  assert.ok(b.sent.indexOf(final)>b.sent.indexOf(s),'success only after sticker delivery');
 }
 const threads=(await b.repo.read(`group:${G}`,'dialogue','threads')).payload.threads;
 assert.ok(!JSON.stringify(threads).includes('Preparando tua'),'progress does not pollute memory');
 const bad=await fixture({delay:12,failRender:true});await bad.handle(bad.message('bad',OWNER,'/s',{media:true}));
 assert.equal(bad.sent.filter(x=>x.p.text&&!x.p.edit).length,1);assert.match(bad.sent.at(-1).p.text,/conversor falhou/);
 const uncertain=await fixture({delay:12,failDelivery:true});await uncertain.handle(uncertain.message('uncertain',OWNER,'/s',{media:true}));
 assert.equal(uncertain.sent.filter(x=>x.p.sticker).length,1);assert.match(uncertain.sent.at(-1).p.text,/confirmar o envio/);assert.ok(!uncertain.sent.some(x=>x.p.text==='Pronta.'));
 const noStatus=await fixture({delay:12,failProgress:true});await noStatus.handle(noStatus.message('nostatus',OWNER,'/s',{media:true}));assert.equal(noStatus.sent.filter(x=>x.p.sticker).length,1,'status transport failure does not prevent sticker delivery');
 const stopped=await fixture({delay:70});const pending=stopped.handle(stopped.message('stop-job',OWNER,'/s',{media:true}));
 await sleep(25);assert.equal(stopped.sent.length,1);await stopped.handle(stopped.message('stop-order',OWNER,'Nyra, pare'));
 const atStop=stopped.sent.length;await pending;await sleep(80);assert.equal(stopped.sent.length,atStop,'stop cancels status updates and delivery');assert.ok(!stopped.sent.some(x=>x.p.sticker));
 console.log(JSON.stringify({test:'sticker_progress_and_isolation',status:'passed',interleavedRequests:6,deduplicated:true,quotedPeerSilent:true,realModelCalls:0}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
