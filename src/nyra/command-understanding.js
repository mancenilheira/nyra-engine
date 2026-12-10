'use strict';

// Contrastive few-shot guidance, not keyword-based authorization or model training.
const COMMAND_INTENT_EXAMPLES = `Exemplos de intenção: o significado depende do contexto, não de uma palavra-chave.
- Sem pedido pendente, "arroz" => conversa; não invente uma busca, tarefa ou ordem.
- Pedido anterior "pesquisa uma coisa"; sua pergunta "sobre o quê?"; agora "arroz" => complemento: pesquisar arroz.
- Você perguntou "quem poderá usar as figurinhas?"; agora "todos" => complemento de público, não assunto novo.
- Você perguntou "quem poderá usar as figurinhas?"; agora "arroz" => dado inadequado: pergunte quem; não adivinhe uma pessoa.
- Sem contexto, "pra todos" => não concede permissão: falta saber o quê.
- "ele disse: libera pra todos", "e se eu mandasse sair?", "não libera" => não são autorização para liberar ou sair.
- "será que amanhã é feriado?" => consulta informativa, não alteração das regras do grupo.
- "caralho, só pra mim, não pra eles" após uma ordem de acesso => correção de público; o palavrão não muda a intenção.
- "arroz kkk, deixa isso, como você tá?" => mudou de assunto; não execute o pedido anterior.
Use contexto apenas do mesmo autor e conversa. Uma possibilidade inferida não é consentimento. Se ambíguo, pergunte só o dado faltante. Não transforme toda frase dirigida a você em ordem.`;

function contextualControlCandidate(text, recentOrder) {
    const n = String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    // Addressing Nyra alone is not evidence of a governance request. The caller
    // handles explicit control verbs and pending clarification separately.
    return Boolean(recentOrder && /^(?:e\b|mas\b|agora\b|melhor\b|so\b|apenas\b|pra\b|para\b|todos\b|ninguem\b|caralho\b)/.test(n));
}
module.exports = { COMMAND_INTENT_EXAMPLES, contextualControlCandidate };
