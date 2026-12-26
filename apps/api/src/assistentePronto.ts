// The questions almost everyone asks, answered without calling Claude: no tokens, no wait. Only whole
// questions with a single possible answer are here; anything worded differently goes to the model.
import { casamento, locais, perguntasDoAssistente } from '@nv/shared/config';
import type { RespostaChat } from '@nv/shared/types';
import { FRASE_DA_ACAO } from './assistenteAcoes.ts';

const { cerimonia } = locais;

const horario: RespostaChat = {
  texto: `A cerimônia é às ${cerimonia.horario}, no ${casamento.diaSemana.toLowerCase()}, ${casamento.dataExtenso}, na ${cerimonia.nome}, em Itu.`,
};
const igreja: RespostaChat = {
  texto: `A cerimônia é na ${cerimonia.nome}: R. Gagliano Micai, s/n, Vila Cleto, Itu, SP. Fica a cerca de 100 km de São Paulo, pela Rodovia Castelo Branco. ${cerimonia.maps}`,
};
const traje: RespostaChat = {
  texto:
    'O traje é esporte fino. Tons suaves e terrosos, como rosé, bege, verde-oliva e marrom, combinam com a celebração; branco e off-white ficam para a noiva. Padrinhos e madrinhas seguem as cores combinadas com os noivos.',
};
const presenca: RespostaChat = { texto: FRASE_DA_ACAO.presenca, acao: { tipo: 'presenca', vai: null } };
const recado: RespostaChat = { texto: 'Que bom! O que você gostaria de escrever para os noivos? Se preferir, eu sugiro um texto.' };
const denada: RespostaChat = { texto: 'De nada! Se precisar de mais alguma coisa, é só chamar.' };

// Without accents, punctuation or capitals: "Qual é o traje?" and "qual e o traje" are the same.
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const sugestoes: Record<(typeof perguntasDoAssistente)[number], RespostaChat> = {
  'Que horas é a cerimônia?': horario,
  'Como chego à igreja?': igreja,
  'Qual é o traje?': traje,
  'Quero confirmar presença': presenca,
  'Quero deixar um recado': recado,
};
const variacoes: Array<[RespostaChat, string[]]> = [
  [horario, ['Que horas é o casamento?', 'Qual o horário da cerimônia?', 'Qual o horário do casamento?', 'Que dia é o casamento?', 'Quando é o casamento?', 'Qual a data do casamento?']],
  [igreja, ['Onde é a cerimônia?', 'Onde é a igreja?', 'Onde fica a igreja?', 'Qual o endereço da igreja?', 'Endereço da igreja']],
  [traje, ['Qual o traje?', 'Que roupa usar?', 'Com que roupa eu vou?', 'Qual o dress code?', 'Posso ir de branco?']],
  [presenca, ['Quero confirmar minha presença', 'Quero confirmar a presença', 'Confirmar presença', 'Confirmar minha presença']],
  [recado, ['Quero deixar um recado para os noivos', 'Deixar um recado', 'Deixar recado']],
  [denada, ['Obrigado', 'Obrigada', 'Muito obrigado', 'Muito obrigada', 'Valeu', 'Ok, obrigado', 'Ok, obrigada']],
];

const prontas = new Map<string, RespostaChat>([
  ...Object.entries(sugestoes).map(([pergunta, resposta]) => [normalizar(pergunta), resposta] as const),
  ...variacoes.flatMap(([resposta, perguntas]) => perguntas.map((p) => [normalizar(p), resposta] as const)),
]);

export const respostaPronta = (pergunta: string): RespostaChat | null => prontas.get(normalizar(pergunta)) ?? null;
