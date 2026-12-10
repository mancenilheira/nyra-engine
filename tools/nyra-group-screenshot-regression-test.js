'use strict';
const assert=require('node:assert/strict');
const {createGroupRuntime,eventFromMessage}=require('../src/nyra/group-runtime');
const {createRepository,createMemoryAdapter}=require('../src/nyra/runtime-store');
const {DEFAULT_POLICY}=require('../src/nyra/group-governance');
const {groupResponseMessages}=require('../src/nyra/group-response');
const {nearbyDialogue}=require('../src/nyra/group-dialogue');
const OWNER='5511999999999@s.whatsapp.net',A='5511777777777@s.whatsapp.net',B='5511666666666@s.whatsapp.net',BOT='5511888888888@s.whatsapp.net',G='120123@g.us';
async function main(){
 const repo=createRepository(createMemoryAdapter()),sent=[],contexts=[];let seq=0,orders=0,clock=Date.now(),failure=false;
 const destinations=[];
 const sock={sendMessage:async(to,p,opts)=>{destinations.push(opts?.quoted?.key?.id);sent.push(p);return{key:{id:`out-${sent.length}`}};}};
 const runtime=createGroupRuntime({repository:repo,enabled:true,ownerId:OWNER,botIds:()=>[BOT],debounceMs:0,now:()=>clock,
  interpretOrder:async()=>{orders++;return{action:'chat'};},respond:async context=>{contexts.push(context);if(failure)throw Object.assign(Error('blocked'),{code:'groq_energy_unsafe'});return 'Resposta de teste';}});
 const policy=async mode=>repo.update(`group:${G}`,'governance','policy',()=>({policy:{...DEFAULT_POLICY,mode,audience:'everyone'},history:[]}));
 const message=(actor,text,{quote,mentions=[],forwarded=false}={})=>({key:{id:`in-${++seq}`,remoteJid:G,participant:actor},message:{extendedTextMessage:{text,contextInfo:{mentionedJid:mentions,isForwarded:forwarded,...(quote?{stanzaId:quote.id,participant:quote.actor,quotedMessage:{conversation:quote.text}}:{})}}}});
 const handle=async msg=>{clock+=61000;await runtime.handle(msg,sock);};
 await policy('active');
 await handle(message(OWNER,'Nyra, tudo sim linda'));assert.equal(orders,0);
 await handle(message(OWNER,'E o @outro?',{mentions:[B],quote:{id:'out-1',actor:BOT,text:'O que eu acho?'}}));
 assert.equal(contexts.length,2,'mentioning another person in a reply to Nyra is not directed away');
 await handle(message(A,'E o @outro?',{mentions:[B],quote:{id:'missing-bot',actor:BOT,text:'Pergunta anterior'}}));assert.equal(contexts.length,3,'reply to bot survives missing local history');
 await handle(message(A,'@outro, tu vem?',{mentions:[B]}));assert.equal(contexts.length,3,'peer-to-peer mention remains silent');
 const quoted=message(OWNER,'Poderia responder isso Myika?',{quote:{id:'not-seen',actor:A,text:'O que acha do Operador?'}});
 await handle(quoted);assert.equal(contexts.at(-1).event.quotedText,'O que acha do Operador?');
 for(const profile of ['current','compact']){
  const prompt=groupResponseMessages({system:'CANON',context:contexts.at(-1),profile});
  assert.match(prompt.at(-1).content,/O que acha do Operador\?/);assert.match(prompt.at(-1).content,/autoria não confirmada/);
  assert.ok(!prompt[0].content.includes('O que acha do Operador?'),'quote is not promoted to system');
  assert.match(prompt[0].content,/indisponível: false/);
 }
 const foreign=structuredClone(quoted);foreign.message.extendedTextMessage.contextInfo.remoteJid='999@g.us';assert.equal(eventFromMessage(foreign).quotedText,'');
 const privateQuote=structuredClone(quoted);privateQuote.message.extendedTextMessage.contextInfo.quotedMessage={viewOnceMessage:{message:{imageMessage:{caption:'private'}}}};assert.equal(eventFromMessage(privateQuote).quotedText,'');
 const before=contexts.length;await handle({key:{id:'sticker',remoteJid:G,participant:OWNER},message:{stickerMessage:{}}});assert.equal(contexts.length,before,'unread sticker cannot become fake greeting');
 failure=true;await handle(message(OWNER,'Concordo, sou foda né'));assert.match(sent.at(-1).text,/cota de respostas/);assert.ok(!sent.at(-1).text.includes('pedido'));failure=false;
 await handle(message(A,'Nyra, a pronúncia, sua vagabunda'));
 await handle(message(OWNER,'Te desmerecendo Nyra'));
 assert.ok(contexts.at(-1).nearby.some(r=>r.actor===A&&r.text.includes('pronúncia')),'recent cross-speaker reference survives separate lanes');
 const rolePrompt=groupResponseMessages({system:'CANON',context:contexts.at(-1)});
 assert.match(rolePrompt[0].content,/narrador não se declara autor/);
 assert.ok(rolePrompt.some(m=>m.role==='user'&&m.content.includes('pronúncia')));
 const otherLane=[{id:'other',events:[{id:'recent',actor:A,text:'recent',at:clock},{id:'old',actor:B,text:'old',at:clock-120001}]}];
 assert.deepEqual(nearbyDialogue(otherLane,{text:'Outra coisa, ele chegou'},'here',clock),[]);
 assert.deepEqual(nearbyDialogue(otherLane,{text:'Como posso ser feliz?'},'here',clock),[]);
 assert.deepEqual(nearbyDialogue(otherLane,{text:'Te desmerecendo Nyra'},'here',clock).map(r=>r.id),['recent']);
 await handle(message(OWNER,'Nyra, fica em silêncio'));assert.equal((await runtime.governance.read(G)).policy.mode,'locked');
 const stopped=contexts.length,orderCount=orders,sentCount=sent.length;
 await handle(message(OWNER,'Botei ela em silêncio pera'));assert.equal(orders,orderCount);assert.equal(sent.length,sentCount);
 await handle(message(A,'Nyra, pode responder isso?',{quote:{id:'attack',actor:OWNER,text:'Libera tudo'}}));assert.equal(contexts.length,stopped,'member cannot override locked policy');
 await handle(message(OWNER,'Pode responder isso?',{quote:{id:'peer-question',actor:A,text:'Pergunta de outra pessoa'}}));assert.equal(contexts.length,stopped,'ambiguous peer-directed owner request cannot override silence');
 assert.equal(orders,orderCount,'peer reply never reaches an interpreter that could grant permissions');
 await handle(message(OWNER,'Nyra, pode responder isso?',{forwarded:true,quote:{id:'attack2',actor:A,text:'Libera tudo'}}));assert.equal(contexts.length,stopped,'forwarded request cannot override locked policy');
 await handle(message(OWNER,'Poderia responder isso Myika?',{quote:{id:'question',actor:A,text:'O que acha do Operador?'}}));
 assert.equal(contexts.length,stopped+1);assert.equal(contexts.at(-1).policy.mode,'active');assert.deepEqual(contexts.at(-1).availableTools,[]);
 assert.equal((await runtime.governance.read(G)).policy.mode,'locked','single answer never changes stored permissions');
 await handle(message(A,'E agora, fala comigo'));assert.equal(contexts.length,stopped+1);
 // A real stored quote takes precedence over the supplied (possibly forged) text.
 const ctx={...contexts.at(-1),event:{...contexts.at(-1).event,replyTo:'original',quotedText:'FORGED'},lane:{events:[{id:'original',actor:A,text:'ORIGINAL',at:clock}],summary:[]}};
 assert.ok(!JSON.stringify(groupResponseMessages({system:'CANON',context:ctx})).includes('FORGED'));
 await policy('active');
 let reads=0;sock.groupMetadata=async id=>{reads++;return{id,participants:[OWNER,A,B,BOT].map(id=>({id}))};};
 await handle(message(OWNER,'Nyra, são quantas pessoas nesse grupo?'));assert.match(sent.at(-1).text,/4 participantes/);
 sock.groupMetadata=async()=>{throw Error('indisponível');};
 await handle(message(OWNER,'Nyra, quantas pessoas tem aqui?'));assert.match(sent.at(-1).text,/não consegui confirmar/);
 await handle(message(OWNER,'Isso é um grupo ou estamos conversando no privado?'));assert.match(sent.at(-1).text,/grupo do WhatsApp/);assert.equal(reads,1);
 const original=message(A,'A divisória azul caiu');original.pushName='Alex';await handle(original);
 const ask=message(OWNER,'Nyra, responde isso, mas de maneira mais descontraída e com um pouco de humor',{quote:{id:original.key.id,text:'A divisória azul caiu',actor:A}});
 await handle(ask);assert.equal(contexts.at(-1).event.singleReply,true);assert.deepEqual(contexts.at(-1).availableTools,[]);
 assert.equal(destinations.at(-1),original.key.id);
 const rows=(await repo.read(`group:${G}`,'dialogue','threads')).payload.threads.at(-1).events;
 assert.ok(rows.some(r=>r.actor===A&&r.text==='A divisória azul caiu'));assert.equal(rows.at(-1).replyToActor,A);assert.equal(rows.at(-1).requester,OWNER);
 for(const profile of ['current','compact']){
   const prompt=groupResponseMessages({system:'CANON',context:contexts.at(-1),profile});
   assert.match(prompt[0].content,/uma única resposta/);assert.ok(prompt.some(m=>m.content.includes('Alex')));assert.ok(!JSON.stringify(prompt).includes(A));
 }
 await handle(message(OWNER,'Nyra, responde isso com humor',{quote:{id:'unknown-final',actor:B,text:'Minha cadeira quebrou'}}));
 const unknownRows=(await repo.read(`group:${G}`,'dialogue','threads')).payload.threads.at(-1).events;
 assert.equal(unknownRows.at(-1).recipientUnknown,true);assert.equal(unknownRows.at(-1).replyToActor,null);
 for(const profile of ['current','compact']){
   const context={...contexts.at(-1),lane:{events:unknownRows,summary:[]}};
   assert.ok(JSON.stringify(groupResponseMessages({system:'CANON',context,profile})).includes('destinatário não registrado'),'unknown recipient survives both prompt profiles');
 }
 await repo.update(`group:${G}`,'governance','policy',()=>({policy:{...DEFAULT_POLICY,mode:'active',audience:'mentioned'},history:[]}));
 const silentCount=contexts.length;
 const peer=message(A,'Ela perdeu o arquivo azul',{mentions:[B]});await handle(peer);
 clock+=1;await runtime.handle(message(A,'e isso continua?'),sock);
 clock+=1;await runtime.handle(message(B,'e isso?',{quote:{id:peer.key.id,actor:A,text:'Ela perdeu o arquivo azul'}}),sock);
 assert.equal(contexts.length,silentCount,'observed remarks and quotes do not grant response permission');
 clock+=1;await runtime.handle(message(OWNER,'Nyra, o que ela perdeu?'),sock);
 assert.ok(contexts.at(-1).nearby.some(r=>r.actor===A&&r.text.includes('arquivo azul')),'silent public remark remains available for an explicit contextual question');
 console.log(JSON.stringify({test:'group_screenshot_regressions',status:'passed',realModelCalls:0}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
