// What the assistant can do besides answering. Each tool only prepares a card in the conversation: the
// guest reviews it and taps the button, and the page then calls the same routes as the site's own forms.
// The model never writes anything by itself, so a misunderstanding costs a tap on "close", not a wrong RSVP.
import type Anthropic from '@anthropic-ai/sdk';
import { precoComTaxa } from '@nv/shared/taxas';
import type { AcaoAssistente, MensagemChat, Presente, Taxa } from '@nv/shared/types';
import { z } from 'zod';
import { conferirResposta } from './assistentePrompt.ts';

const PRESENCA: Anthropic.Tool = {
  name: 'confirmar_presenca',
  description:
    'Mostra na conversa o cartão para responder se a pessoa e a família vêm ao casamento, ou para mudar a resposta. Use quando a pessoa disser que vem, que não vem ou que quer confirmar, mesmo sem convite aberto: o cartão pede o código. O cartão lista as pessoas do convite; não pergunte nomes.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['resposta'],
    properties: {
      resposta: {
        type: 'string',
        enum: ['todos_vao', 'ninguem_vai', 'escolher'],
        description: 'todos_vao ou ninguem_vai só quando isso foi dito claramente; nos outros casos, escolher.',
      },
    },
  },
};

const RECADO: Anthropic.Tool = {
  name: 'deixar_recado',
  description:
    'Mostra na conversa o cartão com um recado pronto para publicar no mural dos noivos, que é público. Use quando a pessoa quiser deixar um recado e já tiver dito o que quer escrever, ou pedir que você sugira um texto.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['mensagem', 'nome'],
    properties: {
      mensagem: { type: 'string', description: 'O recado, com as palavras da pessoa. Só reescreva se ela pedir. Até 600 caracteres.' },
      nome: { type: 'string', description: 'Quem assina, se a pessoa disse. Se não disse, deixe vazio: ela preenche no cartão.' },
    },
  },
};

const CARRINHO: Anthropic.Tool = {
  name: 'adicionar_ao_carrinho',
  description:
    'Mostra na conversa o cartão para pôr presentes da lista no carrinho. Use quando a pessoa escolher um ou mais presentes. Se o pedido servir para vários itens da lista, pergunte qual antes.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['itens'],
    properties: {
      itens: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['numero', 'quantidade'],
          properties: {
            numero: { type: 'integer', description: 'O número do presente em <lista_de_presentes>.' },
            quantidade: { type: 'integer', description: '1, a não ser que a pessoa peça mais.' },
          },
        },
      },
    },
  },
};

// The cart only while the couple has the gift buttons on.
export const ferramentas = (presentear: boolean) => (presentear ? [PRESENCA, RECADO, CARRINHO] : [PRESENCA, RECADO]);

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
// Gifts that can still be given, in the order that numbers them for the model (never the real ids).
const aVenda = (presentes: Presente[]) => presentes.filter((p) => p.disponivel !== 0);

export function listaDePresentes(presentes: Presente[], taxa: Taxa): string {
  const linhas = aVenda(presentes).map(
    (p, i) => `${i + 1}. ${p.nome}: ${reais(precoComTaxa(p.valorCentavos, taxa))}${p.disponivel === null ? ' (cota, pode repetir)' : ''}`,
  );
  return `<lista_de_presentes>\n${linhas.join('\n')}\n</lista_de_presentes>`;
}

const entradas = {
  confirmar_presenca: z.object({ resposta: z.enum(['todos_vao', 'ninguem_vai', 'escolher']) }),
  deixar_recado: z.object({ mensagem: z.string().trim().min(1), nome: z.string().trim().default('') }),
  adicionar_ao_carrinho: z.object({
    itens: z.array(z.object({ numero: z.number().int(), quantidade: z.number().int().min(1).max(10) })).min(1).max(20),
  }),
};

type Contexto = { presentear: boolean; presentes: Presente[]; taxa: Taxa };

// The card for a tool call, or null when what the model sent doesn't hold up.
export function acaoDaFerramenta(nome: string, entrada: unknown, { presentear, presentes, taxa }: Contexto): AcaoAssistente | null {
  if (nome === 'confirmar_presenca') {
    const lido = entradas.confirmar_presenca.safeParse(entrada);
    const resposta = lido.success ? lido.data.resposta : 'escolher';
    return { tipo: 'presenca', vai: resposta === 'todos_vao' ? true : resposta === 'ninguem_vai' ? false : null };
  }
  if (nome === 'deixar_recado') {
    const lido = entradas.deixar_recado.safeParse(entrada);
    if (!lido.success) return null;
    const mensagem = lido.data.mensagem.slice(0, 600);
    // Everyone reads the wall: the reception's place can't go there, whoever is writing.
    if (conferirResposta(mensagem, null) !== mensagem) return null;
    return { tipo: 'recado', nome: lido.data.nome.slice(0, 80), mensagem };
  }
  if (nome === 'adicionar_ao_carrinho' && presentear) {
    const lido = entradas.adicionar_ao_carrinho.safeParse(entrada);
    if (!lido.success) return null;
    const lista = aVenda(presentes);
    const itens = lido.data.itens.flatMap(({ numero, quantidade }) => {
      const p = lista[numero - 1];
      if (!p) return [];
      return [{ id: p.id, nome: p.nome, valorCentavos: precoComTaxa(p.valorCentavos, taxa), quantidade: Math.min(quantidade, p.disponivel ?? quantidade) }];
    });
    return itens.length ? { tipo: 'carrinho', itens } : null;
  }
  return null;
}

// Said with the card when the model sends only the tool call.
export const FRASE_DA_ACAO: Record<AcaoAssistente['tipo'], string> = {
  presenca: 'É só conferir e tocar no botão para enviar a resposta.',
  recado: 'Confira o recado e toque no botão para publicar no mural.',
  carrinho: 'Confira os itens e toque no botão para pôr no carrinho.',
};

const ASSUNTO: Record<AcaoAssistente['tipo'], string> = { presenca: 'confirmação de presença', recado: 'recado', carrinho: 'carrinho' };

// The conversation for the model. What happened with a card goes as a note before the guest's next message,
// so it knows whether the button was tapped.
export const paraOModelo = (mensagens: MensagemChat[]): Anthropic.MessageParam[] =>
  mensagens.map((m, i) => {
    const acao = m.de === 'convidado' ? mensagens[i - 1]?.acao : undefined;
    const nota = acao ? `<aviso_do_site>Cartão de ${ASSUNTO[acao.tipo]}: ${acao.feito ? 'a pessoa concluiu' : 'a pessoa ainda não concluiu'}.</aviso_do_site>\n` : '';
    return { role: m.de === 'convidado' ? 'user' : 'assistant', content: nota + m.texto };
  });
