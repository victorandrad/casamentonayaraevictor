// What the assistant can do besides answering. Each tool only prepares a card in the conversation: the
// guest reviews it and taps the button, and the page then calls the same routes as the site's own forms.
// The model never writes anything by itself, so a misunderstanding costs a tap on "close", not a wrong RSVP.
import type Anthropic from '@anthropic-ai/sdk';
import { precoComTaxa } from '@nv/shared/taxas';
import type { AcaoAssistente, MensagemChat, Presente, Taxa } from '@nv/shared/types';
import { z } from 'zod';
import { comMapas, conferirResposta, semMapas } from './assistentePrompt.ts';

const PRESENCA: Anthropic.Tool = {
  name: 'confirmar_presenca',
  description:
    'Cartão para responder, ou mudar, quem do convite vem. Use quando a pessoa disser que vem, que não vem ou que quer confirmar. O cartão pede o código e lista as pessoas: não pergunte nada antes.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['resposta'],
    properties: {
      resposta: {
        type: 'string',
        enum: ['todos_vao', 'ninguem_vai', 'escolher'],
        description: 'Na dúvida, escolher.',
      },
    },
  },
};

const RECADO: Anthropic.Tool = {
  name: 'deixar_recado',
  description:
    'Cartão com um recado para o mural público dos noivos. Use quando a pessoa já disse o que escrever ou pediu que você sugira o texto.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['mensagem', 'nome'],
    properties: {
      mensagem: { type: 'string', description: 'Com as palavras da pessoa; só reescreva se ela pedir. Até 600 caracteres.' },
      nome: { type: 'string', description: 'Quem assina; vazio se a pessoa não disse.' },
    },
  },
};

const CARRINHO: Anthropic.Tool = {
  name: 'adicionar_ao_carrinho',
  description:
    'Cartão para pôr no carrinho presentes que a pessoa escolheu. Se o pedido servir para vários itens da lista, pergunte qual.',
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
            numero: { type: 'integer', description: 'Número na lista_de_presentes.' },
            quantidade: { type: 'integer', description: 'Em geral, 1.' },
          },
        },
      },
    },
  },
};

// The cart only goes along with the list of gifts.
export const ferramentas = (comLista: boolean) => (comLista ? [PRESENCA, RECADO, CARRINHO] : [PRESENCA, RECADO]);

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
// Gifts that can still be given, in the order that numbers them for the model (never the real ids).
const aVenda = (presentes: Presente[]) => presentes.filter((p) => p.disponivel !== 0);

// The list is the largest text of all, so it only goes along when the guest is talking about gifts: a general
// word for it, or a word from a gift's name.
const DE_PRESENTES = /present|carrinho|compr|lista|cota|pix|reais|r\$|pre[cç]o|valor|cust|barat|car[oa]s?\b|lua de mel/i;
const palavras = (texto: string) => texto.toLowerCase().match(/[\p{L}]{4,}/gu) ?? [];

export function falaDePresentes(mensagens: MensagemChat[], presentes: Presente[]): boolean {
  const ditas = mensagens.filter((m) => m.de === 'convidado').map((m) => m.texto);
  if (mensagens.some((m) => m.acao?.tipo === 'carrinho') || ditas.some((t) => DE_PRESENTES.test(t))) return true;
  // Without the final "s", so "panela" finds "Jogo de panelas".
  const raiz = (p: string) => p.replace(/s$/, '');
  const nomes = new Set(presentes.flatMap((p) => palavras(p.nome)).map(raiz));
  return ditas.flatMap(palavras).some((p) => nomes.has(raiz(p)));
}

export function listaDePresentes(presentes: Presente[], taxa: Taxa): string {
  const linhas = aVenda(presentes).map(
    (p, i) => `${i + 1}. ${p.nome}: ${reais(precoComTaxa(p.valorCentavos, taxa))}${p.disponivel === null ? ' (cota)' : ''}`,
  );
  return `<lista_de_presentes>\nValores em reais. Cota pode repetir.\n${linhas.join('\n')}\n</lista_de_presentes>`;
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
    const mensagem = comMapas(lido.data.mensagem, null).slice(0, 600);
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
    return { role: m.de === 'convidado' ? 'user' : 'assistant', content: nota + semMapas(m.texto) };
  });
