// The site's assistant: guests ask, Claude answers from what assistentePrompt.ts tells it. The couple
// registers the API key in the panel; it is kept encrypted and never goes back to a browser.
// Conversations aren't stored: each question arrives with the ones before it.
import Anthropic from '@anthropic-ai/sdk';
import type { AssistenteAdmin, ConvitePublico, MensagemChat, RespostaChat } from '@nv/shared/types';
import { acaoDaFerramenta, falaDePresentes, ferramentas, FRASE_DA_ACAO, listaDePresentes, paraOModelo } from './assistenteAcoes.ts';
import { respostaPronta } from './assistentePronto.ts';
import { comMapas, conferirResposta, REGRAS_E_FATOS, SEM_INFORMACAO, situacaoAtual } from './assistentePrompt.ts';
import { query, queryOne } from './db.ts';
import { cifrar, decifrar } from './mercadopagoConta.ts';
import { getPresentear, getTaxa, listPresentes } from './repo.ts';

// The couple's choice: always the cheapest model.
const MODELO = 'claude-haiku-5-5';
// Questions the whole site may ask in a day. Each costs around US$ 0.001, so even someone trying to burn
// the credit stays near US$ 1 a day.
export const LIMITE_DIARIO = 1000;

export class ChaveRecusada extends Error {}
export class AssistenteIndisponivel extends Error {}
export class LimiteDoDia extends Error {}

type Linha = { chave: string; final: string; ligado: boolean; salva_em: Date };
const ler = () => queryOne<Linha>('SELECT chave, final, ligado, salva_em FROM assistente');

// authToken: null, so the only credential ever used is the couple's key.
const cliente = (apiKey: string) => new Anthropic({ apiKey, authToken: null, timeout: 45_000, maxRetries: 1 });

// The last failure, for the couple to see in the panel (no credit, revoked key). In memory only.
let ultimoErro: AssistenteAdmin['ultimoErro'] = null;
const anotarErro = (mensagem: string) => {
  ultimoErro = { quando: new Date().toISOString(), mensagem: mensagem.slice(0, 300) };
};

// ---- Panel ----

export async function situacao(): Promise<AssistenteAdmin> {
  const [linha, uso] = await Promise.all([
    ler(),
    queryOne<{ hoje: number; mes: number }>(
      `SELECT coalesce(sum(perguntas) FILTER (WHERE dia = h.hoje), 0)::int AS hoje, coalesce(sum(perguntas), 0)::int AS mes
         FROM assistente_uso, (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS hoje) h
        WHERE dia >= date_trunc('month', h.hoje)::date`,
    ),
  ]);
  return {
    chave: linha && { final: linha.final, salvaEm: linha.salva_em.toISOString() },
    ligado: linha?.ligado ?? false,
    perguntasHoje: uso?.hoje ?? 0,
    perguntasMes: uso?.mes ?? 0,
    limiteDiario: LIMITE_DIARIO,
    ultimoErro,
  };
}

// Looking the model up is free and proves the key works before it replaces the current one.
export async function salvarChave(chave: string, usuarioId: number): Promise<void> {
  try {
    await cliente(chave).models.retrieve(MODELO);
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      throw new ChaveRecusada('A Anthropic não reconheceu essa chave. Confira se ela foi copiada inteira e tente de novo.');
    }
    throw error;
  }
  await query(
    `INSERT INTO assistente (id, chave, final, salva_por) VALUES (1, $1, $2, $3)
     ON CONFLICT (id) DO UPDATE
        SET chave = EXCLUDED.chave, final = EXCLUDED.final, salva_em = now(), salva_por = EXCLUDED.salva_por`,
    [cifrar(chave), chave.slice(-4), usuarioId],
  );
  ultimoErro = null;
}

export const ligar = (ligado: boolean) => query('UPDATE assistente SET ligado = $1', [ligado]);

export const removerChave = async () => {
  await query('DELETE FROM assistente');
  ultimoErro = null;
};

// ---- Guests ----

export const disponivel = async () => (await ler())?.ligado ?? false;

// Counts the question, or refuses it when the day's limit is reached.
async function contarPergunta(): Promise<void> {
  const contou = await queryOne<{ perguntas: number }>(
    `INSERT INTO assistente_uso (dia, perguntas) VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date, 1)
     ON CONFLICT (dia) DO UPDATE SET perguntas = assistente_uso.perguntas + 1 WHERE assistente_uso.perguntas < $1
     RETURNING perguntas`,
    [LIMITE_DIARIO],
  );
  if (!contou) throw new LimiteDoDia();
}

export async function responder(mensagens: MensagemChat[], convite: ConvitePublico | null): Promise<RespostaChat> {
  const linha = await ler();
  if (!linha?.ligado) throw new AssistenteIndisponivel('desligado');
  const pronta = respostaPronta(mensagens.at(-1)!.texto);
  if (pronta) return pronta;
  let chave: string;
  try {
    chave = decifrar(linha.chave);
  } catch {
    anotarErro('A chave guardada não pôde ser lida (a senha do banco mudou?). Cadastre a chave de novo.');
    throw new AssistenteIndisponivel('chave ilegível');
  }
  const [presentear, taxa] = await Promise.all([getPresentear(), getTaxa()]);
  const presentes = presentear ? await listPresentes() : [];
  const comLista = presentear && falaDePresentes(mensagens, presentes);
  await contarPergunta();

  try {
    const resposta = await cliente(chave).messages.create({
      model: MODELO,
      // Thinking counts too; the answers themselves are a few sentences.
      max_tokens: 4000,
      // Short answers from a short text: little to think about, and thinking is billed as output.
      output_config: { effort: 'low' },
      system: [
        { type: 'text', text: REGRAS_E_FATOS, cache_control: { type: 'ephemeral' } },
        ...(comLista ? [{ type: 'text' as const, text: listaDePresentes(presentes, taxa), cache_control: { type: 'ephemeral' as const } }] : []),
        { type: 'text', text: situacaoAtual({ convite, presentear, agora: new Date() }) },
      ],
      tools: ferramentas(comLista),
      messages: paraOModelo(mensagens),
    });
    ultimoErro = null;
    if (resposta.stop_reason === 'refusal') {
      return { texto: 'Não consigo ajudar com isso. Se for algo do casamento, tente perguntar de outro jeito.' };
    }
    const texto = resposta.content
      .flatMap((bloco) => (bloco.type === 'text' ? [bloco.text] : []))
      .join('')
      .trim();
    // Cut off mid-call, a tool's input may be incomplete.
    const chamada = resposta.stop_reason === 'tool_use' ? resposta.content.find((bloco) => bloco.type === 'tool_use') : undefined;
    const acao = chamada && acaoDaFerramenta(chamada.name, chamada.input, { presentear, presentes, taxa });
    if (acao) {
      const conferido = conferirResposta(texto, convite);
      return { texto: !texto || conferido === SEM_INFORMACAO ? FRASE_DA_ACAO[acao.tipo] : comMapas(texto, convite), acao };
    }
    if (chamada) return { texto: 'Não consegui preparar isso. Pode me dizer de outro jeito?' };
    if (!texto) throw new AssistenteIndisponivel(`resposta vazia (${resposta.stop_reason})`);
    return { texto: comMapas(conferirResposta(texto, convite), convite) };
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      anotarErro(`${error.status ?? 'sem conexão'}: ${error.message}`);
      throw new AssistenteIndisponivel(error.message, { cause: error });
    }
    throw error;
  }
}
