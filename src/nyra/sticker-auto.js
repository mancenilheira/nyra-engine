'use strict';
const normalize=text=>String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function automaticStickerEligible(event,policy){
    const rule=policy.stickerAuto;
    if(!rule||rule.mode==='off'||policy.mode==='locked'||policy.output==='emojis'||!policy.tools.includes('sticker.create'))return false;
    if(!event.media||!['image','video'].includes(event.media.type)||event.media.privateMedia||event.forwarded||event.edited)return false;
    if(policy.ignored.some(id=>event.actor.aliases?.includes(id)||id===event.actor.id))return false;
    const selected=rule.mode==='all'||rule.mode==='owner'&&event.actor.owner||rule.mode==='selected'&&rule.members?.some(id=>id===event.actor.id||event.actor.aliases?.includes(id));
    if(!selected)return false;
    // Automatic conversion is standing permission, never priority over the sender's current request.
    const text=normalize(event.text);
    if(/[?？]|\b(?:nao|sem|so|apenas|somente|analisa|analise|analisar|descrev\w*|explica\w*|o que|quem|como|fundo|legenda|escrev\w*|remove\w*|retira\w*|recort\w*|corta\w*|pare|se eu|por exemplo|ele disse|ela disse)\b|^\//.test(text))return false;
    return true;
}
module.exports={automaticStickerEligible};
