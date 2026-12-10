'use strict';
const {createSerialQueue}=require('./runtime-store');
const {isGroup}=require('./group-governance');

function createWhatsAppDispatcher(handleMessage,onError=()=>{}){
    const privateQueue=createSerialQueue();
    const seen=new Map();
    return async({messages,type})=>{
        if(type!=='notify')return;
        // A batch is not a single message. Private chats stay ordered; emergency group controls must overtake work.
        await Promise.all((messages||[]).map(msg=>{
            const run=async()=>{
                const key=msg?.key?.id && JSON.stringify([msg.key.remoteJid,msg.key.id,!!msg.key.fromMe]);
                if(!isGroup(msg?.key?.remoteJid) && key){
                    const now=Date.now();
                    if(seen.get(key)>now)return;
                    for(const [id,until] of seen)if(until<=now)seen.delete(id);
                    while(seen.size>=2000)seen.delete(seen.keys().next().value);
                    seen.set(key,now+5*60*1000);
                }
                return handleMessage(msg);
            };
            const pending=isGroup(msg?.key?.remoteJid)?Promise.resolve().then(run):privateQueue(msg?.key?.remoteJid||'unknown',run);
            return pending.catch(onError);
        }));
    };
}
module.exports={createWhatsAppDispatcher};
