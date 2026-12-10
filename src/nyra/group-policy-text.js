'use strict';
const toolNames = { calendar: 'datas e calendário', calculate: 'calculadora', search: 'pesquisa na internet', weather: 'previsão do tempo', holidays: 'feriados', encyclopedia: 'enciclopédia', books: 'busca de livros', 'image.analyze': 'análise de imagens', 'sticker.create': 'criação de figurinhas' };
const modeNames = { locked: 'ficar em silêncio', active: 'conversar', tools_only: 'usar só ferramentas' };
const audienceNames = { owner: 'atender só Operador', mentioned: 'atender os membros quando me chamarem', everyone: 'participar da conversa do grupo, sem responder a tudo' };
const listTools = tools => tools.map(id => toolNames[id] || 'ferramenta autorizada').join(', ') || 'nenhuma';
const autoText = rule => !rule||rule.mode==='off'?'desligado':rule.mode==='all'?'mídias novas de todos':rule.mode==='owner'?'só mídias novas de Operador':`mídias novas de ${rule.members.length} pessoa(s) selecionada(s)`;
function expiryText(expiresAt, timeZone = 'America/Araguaina') {
    return new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(expiresAt));
}
function describeChanges(changes) {
    return changes.map(({field,value}) => {
        if (field === 'mode') return modeNames[value];
        if (field === 'audience') return audienceNames[value];
        if (field === 'output') return value === 'emojis' ? 'responder apenas com emojis' : 'voltar a responder com texto';
        if (field === 'tools') return `ferramentas liberadas: ${listTools(value)}`;
        if (field === 'stickerAuto') return `automático de figurinhas: ${autoText(value)}`;
        if (field === 'ignore' || field === 'unignore') return `${field === 'ignore' ? 'ignorar' : 'voltar a atender'} ${value.length} participante(s) indicado(s)`;
        if (field === 'ttlSeconds') return value === null ? 'manter até você mudar a ordem' : `validade de ${value % 3600 === 0 ? `${value/3600} hora(s)` : value % 60 === 0 ? `${value/60} minuto(s)` : `${value} segundo(s)`}`;
        return '';
    }).filter(Boolean).join('; ');
}
function describePolicy(state, timeZone = 'America/Araguaina') {
    const p = state.policy;
    const active = `${p.mode==='locked'?'Estou em silêncio; conversa e ferramentas estão pausadas. Configuração guardada para quando você liberar:':'Aqui ficou assim:'} ${p.mode==='locked'?'':modeNames[p.mode]+'; '}${audienceNames[p.audience]}; ${p.output === 'emojis' ? 'apenas emojis' : 'texto normal'}. Ferramentas: ${listTools(p.tools)}. Ignorando: ${p.ignored.length ? `${p.ignored.length} participante(s) indicado(s)` : 'ninguém'}.${p.expiresAt ? ` Vale até ${expiryText(p.expiresAt,timeZone)} (${timeZone}).` : ' Vale até você mudar a ordem.'}`;
    return active + ` Automático de figurinhas${p.mode==='locked'?' (pausado)':''}: ${autoText(p.stickerAuto)}.` + (state.history?.length ? '\nOrdens recentes (algumas podem ter sido substituídas):\n' + state.history.slice(-8).map(e => `${expiryText(e.at,timeZone)}: ${e.text}`).join('\n') : '');
}
function groupCommandHelp() {
    return `No grupo você pode me pedir para ${Object.values(modeNames).join(', ')}. Dá para escolher o público: ${Object.values(audienceNames).join('; ')}. “Nyra, quais são as ordens?” consulta a regra daquele grupo. Se citar uma mensagem e disser “Nyra, responde isso”, é só aquela resposta. Explicar os comandos aqui não muda nenhuma regra lá.`;
}
module.exports = { describeChanges, describePolicy, groupCommandHelp };
