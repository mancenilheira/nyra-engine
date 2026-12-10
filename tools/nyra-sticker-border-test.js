'use strict';
const assert=require('node:assert/strict');
const {createGroupRuntime}=require('../src/nyra/group-runtime');
const {createRepository,createMemoryAdapter}=require('../src/nyra/runtime-store');
const {DEFAULT_POLICY}=require('../src/nyra/group-governance');
const OWNER='5511999999999@s.whatsapp.net',A='5511777777777@s.whatsapp.net',B='5511666666666@s.whatsapp.net',G='120123@g.us';
const crop={x:0,y:20,width:100,height:60};
async function fixture(auto=true){
 const repo=createRepository(createMemoryAdapter()),sent=[],renders=[],inspections=[];
 let clock=Date.now(),seq=0;
 await repo.update(`group:${G}`,'governance','policy',()=>({policy:{...DEFAULT_POLICY,mode:'tools_only',audience:auto?'owner':'everyone',tools:['sticker.create'],stickerAuto:{mode:auto?'all':'off',members:[]}},history:[]}));
 const render=async args=>{renders.push(args);return Buffer.from(`webp:${args.buffer}`);};
 render.inspect=async args=>{inspections.push(args);return{duration:12,border:{color:'black',crop}};};
 const sock={sendMessage:async(to,p,opts)=>{const key=p.edit||{id:`out-${++seq}`,remoteJid:to,fromMe:true};sent.push({p,key,quote:opts?.quoted?.key?.id});return{key};}};
 const runtime=createGroupRuntime({repository:repo,enabled:true,ownerId:OWNER,now:()=>clock,debounceMs:0,stickerProgressDelayMs:1000,
  renderSticker:render,download:async target=>({buffer:Buffer.from(target.id),mimetype:'video/mp4'}),
  interpretOrder:async()=>({action:'chat'}),interpretIntent:async()=>{throw Error('unexpected model');},respond:async()=>{throw Error('unexpected social');}});
 const video=(id,actor=A)=>({key:{id,remoteJid:G,participant:actor},message:{videoMessage:{caption:auto?'':'/s'}}});
 const reply=(id,actor,text,question,forwarded=false)=>({key:{id,remoteJid:G,participant:actor},message:{extendedTextMessage:{text,contextInfo:{isForwarded:forwarded,...(question?{stanzaId:question,participant:'5511888888888@s.whatsapp.net',quotedMessage:{conversation:'Quer remover as bordas?'}}:{})}}}});
 return{repo,sent,renders,inspections,runtime,video,reply,handle:m=>runtime.handle(m,sock),advance:ms=>clock+=ms};
}
async function main(){
 const f=await fixture();
 await Promise.all([f.video('a1'),f.video('b1',B),f.video('a2'),f.video('a3')].map(f.handle));
 const questions=f.sent.filter(x=>x.p.text?.includes('Quer que eu tire?')&&!x.p.edit);
 assert.equal(questions.length,2,'one question per sender, not one per video');
 const qa=questions.find(x=>x.quote==='a1').key.id,qb=questions.find(x=>x.quote==='b1').key.id;
 assert.match(f.sent.filter(x=>x.p.edit?.id===qa).at(-1).p.text,/nesses 3 vídeos teus/);
 assert.equal(f.renders.length,0);
 await f.handle(f.reply('wrong-sender',B,'sim',qa));assert.equal(f.renders.length,0);
 await f.handle(f.reply('forwarded',A,'sim',qa,true));assert.equal(f.renders.length,0);
 await Promise.all([f.handle(f.reply('approve',A,'sim',qa)),f.handle(f.reply('approve-twice',A,'sim',qa))]);assert.equal(f.renders.length,3);assert.ok(f.renders.every(x=>JSON.stringify(x.crop)===JSON.stringify(crop)));
 assert.deepEqual(f.renders.map(x=>x.buffer.toString()),['a1','a2','a3']);
 assert.equal(f.inspections.length,4,'confirmation does not inspect again');
 await f.handle(f.reply('decline',B,'não',qb));assert.equal(f.renders.length,4);assert.equal(f.renders[3].crop,null);assert.equal(f.renders[3].buffer.toString(),'b1');
 await f.handle(f.reply('repeat',A,'sim',qa));assert.equal(f.renders.length,4,'no duplicate batch delivery');
 f.advance(61000);await f.handle(f.video('a4'));assert.equal(f.renders.length,4,'new video needs a new confirmation');
 const q4=f.sent.filter(x=>x.p.text?.includes('Quer que eu tire?')&&!x.p.edit).at(-1).key.id;
 f.advance(121000);await f.handle(f.reply('expired',A,'sim',q4));assert.equal(f.renders.length,4);
 const manual=await fixture(false);await manual.handle(manual.video('manual',OWNER));const qm=manual.sent.at(-1).key.id;
 await manual.handle(manual.reply('manual-yes',OWNER,'sim',qm));assert.equal(manual.renders.length,1);
 const stop=await fixture();await stop.handle(stop.video('stop'));const qs=stop.sent.at(-1).key.id;
 await stop.handle(stop.reply('order',OWNER,'Nyra, pare'));await stop.handle(stop.reply('late',A,'sim',qs));assert.equal(stop.renders.length,0);
 const cancel=await fixture();await cancel.handle(cancel.video('cancel'));const qc=cancel.sent.at(-1).key.id;
 await cancel.handle(cancel.reply('cancel-yes',A,'cancela',qc));assert.equal(cancel.renders.length,0);
 console.log(JSON.stringify({test:'sticker_border_batches',status:'passed',sameSenderVideos:3,separateSenders:true,manualAndAuto:true,expiry:true,revocation:true,realModelCalls:0}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
