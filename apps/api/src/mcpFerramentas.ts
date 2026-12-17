import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

// The tools of the site's MCP server (/api/mcp, routes/mcp.ts). Each one calls the panel's own routes
// (/api/admin/...) with the caller's token, so the same validation and the same limits of the
// Claude access apply (ROTAS_FORA_DO_TOKEN in routes/admin.ts).
export class ErroApi extends Error {}
export type ChamarApi = <T>(metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', caminho: string, corpo?: unknown) => Promise<T>;
// Photos: a copy of an image from the internet, and a temporary address to send files from a computer.
export type Fotos = {
  copiar: (url: string) => Promise<string>;
  linkDeEnvio: () => { url: string; expiraEm: Date; envios: number };
};

// ---------- Tipos da API (o que interessa aqui) ----------
type Categoria = { id: number; nome: string; icone: string; ordem: number };
type Presente = {
  id: string;
  categoriaId: number;
  nome: string;
  valorCentavos: number;
  fotoUrl: string | null;
  quantidadeMaxima: number | null;
  disponivel: number | null;
  presenteados: number;
  foraDoSite: number;
  emPagamento: number;
};
type Convidado = {
  id: number;
  codigo: string;
  nome: string;
  limiteAcompanhantes: number;
  integrantes: Array<{ id: number; nome: string; livre: boolean; rotulo: string | null; vai: boolean | null }>;
  recepcao: boolean;
  telefone: string | null;
  enviadoEm: string | null;
  resposta: { status: string; acompanhantes: number; mensagem: string; respondidoEm?: string } | null;
};
type Pessoa = { nome: string; livre?: boolean };
type Recado = { id: number; nome: string; mensagem: string; criadoEm: string; visivel: boolean };
type Pedido = {
  numero: string;
  status: string;
  nome: string;
  email: string;
  mensagem: string;
  subtotalCentavos: number;
  totalCentavos: number;
  itens: Array<{ nome: string; quantidade: number; valorCentavos: number }>;
  criadoEm: string;
  pagoEm: string | null;
  formaPagamento: string | null;
  liquidoCentavos: number | null;
};
type Configuracoes = { taxa: { percentual: number; fixoCentavos: number }; presentear: boolean };

// ---------- Ajudantes ----------
const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const centavos = (valor: number) => Math.round(valor * 100);
const ok = (texto: string) => ({ content: [{ type: 'text' as const, text: texto }] });
const falha = (texto: string) => ({ content: [{ type: 'text' as const, text: texto }], isError: true });

// Any error becomes a message to Claude instead of breaking the conversation.
function tentar<A>(fn: (args: A) => Promise<ReturnType<typeof ok>>) {
  return async (args: A) => {
    try {
      return await fn(args);
    } catch (error) {
      return falha(error instanceof ErroApi || error instanceof Error ? error.message : String(error));
    }
  };
}

const ICONES = ['gift', 'cocktail', 'home', 'heart', 'rings', 'cheers', 'plane', 'camera', 'calendar'] as const;
const IDS_ICONES = 'gift (presente), cocktail (cozinha/bar), home (casa), heart (coração), rings (alianças), cheers (brinde), plane (viagem/lua de mel), camera (fotos), calendar (agenda)';

function descreverPresente(site: string, p: Presente, categorias: Categoria[]) {
  const categoria = categorias.find((c) => c.id === p.categoriaId)?.nome ?? `categoria ${p.categoriaId}`;
  const quantidade =
    p.quantidadeMaxima === null
      ? `cota (sem limite), ${p.presenteados + p.foraDoSite} recebida(s)`
      : `${p.disponivel} de ${p.quantidadeMaxima} disponível(is)`;
  const extras = [
    p.foraDoSite ? `${p.foraDoSite} dado(s) fora do site` : '',
    p.emPagamento ? `${p.emPagamento} em pagamento agora` : '',
    p.fotoUrl ? `foto: ${p.fotoUrl.startsWith('/') ? site + p.fotoUrl : p.fotoUrl}` : 'sem foto',
  ].filter(Boolean);
  return `- ${p.nome} · ${reais(p.valorCentavos)} · ${categoria} · ${quantidade} · ${extras.join(' · ')} · id ${p.id}`;
}

async function categoriaPorNomeOuId(api: ChamarApi, valor: string | number): Promise<Categoria> {
  const categorias = await api<Categoria[]>('GET', '/categorias');
  const achada =
    typeof valor === 'number' || /^\d+$/.test(valor)
      ? categorias.find((c) => c.id === Number(valor))
      : categorias.find((c) => c.nome.toLocaleLowerCase('pt-BR') === valor.trim().toLocaleLowerCase('pt-BR'));
  if (!achada) {
    throw new Error(`Categoria "${valor}" não encontrada. Existentes: ${categorias.map((c) => `${c.nome} (${c.id})`).join(', ') || 'nenhuma'}.`);
  }
  return achada;
}

// A photo already on the site (/api/uploads/..., from link_para_enviar_fotos or the panel) is used as
// is; a link to an image on the internet is downloaded and the site keeps its own copy.
async function resolverFoto(fotos: Fotos, site: string, foto: string | undefined | null): Promise<string | null | undefined> {
  if (foto === undefined) return undefined;
  if (foto === null || foto === '') return null;
  const propria = foto.startsWith(site) ? foto.slice(site.length) : foto;
  if (/^\/api\/uploads\/[a-f0-9]{32}\.webp$/.test(propria)) return propria;
  if (/^https?:\/\/\S+$/.test(foto)) return fotos.copiar(foto);
  throw new Error('A foto precisa ser o link de uma imagem (https://…) ou o endereço devolvido pelo envio (/api/uploads/…). Para um arquivo do computador, use link_para_enviar_fotos.');
}

const FOTO = z
  .string()
  .describe(
    'Foto do presente: o link de uma imagem da internet (o site baixa e guarda uma cópia; use o endereço da imagem em si, não o da página) ' +
      'ou o endereço /api/uploads/… devolvido pelo envio de um arquivo (link_para_enviar_fotos).',
  );
const QUANTIDADE = z
  .number()
  .int()
  .min(1)
  .max(1000)
  .nullable()
  .describe('Quantas vezes pode ser dado: 1 = presente único, N = limitado, null = cota (sem limite, ex.: "Cota lua de mel").');
const ID_PRESENTE = z.string().uuid().describe('id do presente (UUID), de listar_presentes.');

export function criarServidorMcp(api: ChamarApi, site: string, fotos: Fotos): McpServer {
  const servidor = new McpServer(
    { name: 'casamento-nayara-victor', version: '0.1.0' },
    {
      instructions:
        'Painel do site do casamento de Nayara & Victor (28/08/2027). Valores em reais; os convidados pagam o valor mais a taxa do pagamento, que o site soma sozinho. ' +
        'Antes de criar presentes, veja as categorias (listar_categorias) e os presentes que já existem, para não duplicar. ' +
        'Confirme com a pessoa antes de remover qualquer coisa.',
    },
  );

  servidor.registerTool(
    'resumo',
    { title: 'Resumo do casamento', description: 'Números do painel: convidados, respostas, recados, presentes recebidos e valores.', annotations: { readOnlyHint: true } },
    tentar(async () => {
      const r = await api<Record<string, number>>('GET', '/resumo');
      return ok(
        [
          `Convidados (convites): ${r.convidados} · responderam ${r.responderam} · confirmados ${r.confirmados} (${r.pessoasConfirmadas} pessoas) · recusaram ${r.recusaram} · pendentes ${r.pendentes}`,
          `Recados: ${r.recados} (${r.recadosOcultos} ocultos)`,
          `Presentes na lista: ${r.presentes} · recebidos: ${r.presentesRecebidos}`,
          `Recebido: ${reais(r.totalRecebidoCentavos)} · taxas: ${reais(r.totalTaxasCentavos)} · líquido: ${reais(r.totalLiquidoCentavos)}`,
        ].join('\n'),
      );
    }),
  );

  // ----- Categorias -----
  servidor.registerTool(
    'listar_categorias',
    { title: 'Listar categorias', description: 'Categorias da lista de presentes, na ordem do site.', annotations: { readOnlyHint: true } },
    tentar(async () => {
      const categorias = await api<Categoria[]>('GET', '/categorias');
      return ok(categorias.map((c) => `- ${c.nome} (id ${c.id}, ícone ${c.icone})`).join('\n') || 'Nenhuma categoria.');
    }),
  );

  servidor.registerTool(
    'criar_categoria',
    {
      title: 'Criar categoria',
      description: 'Cria uma categoria na lista de presentes.',
      inputSchema: { nome: z.string().min(1).max(60), icone: z.enum(ICONES).default('gift').describe(`Ícone: ${IDS_ICONES}.`) },
    },
    tentar(async ({ nome, icone }: { nome: string; icone: string }) => {
      const c = await api<Categoria>('POST', '/categorias', { nome, icone });
      return ok(`Categoria criada: ${c.nome} (id ${c.id}).`);
    }),
  );

  servidor.registerTool(
    'editar_categoria',
    {
      title: 'Editar categoria',
      description: 'Muda o nome ou o ícone de uma categoria.',
      inputSchema: { id: z.number().int().min(1), nome: z.string().min(1).max(60).optional(), icone: z.enum(ICONES).optional().describe(`Ícone: ${IDS_ICONES}.`) },
    },
    tentar(async ({ id, nome, icone }: { id: number; nome?: string; icone?: string }) => {
      const atual = await categoriaPorNomeOuId(api, id);
      const c = await api<Categoria>('PUT', `/categorias/${id}`, { nome: nome ?? atual.nome, icone: icone ?? atual.icone });
      return ok(`Categoria atualizada: ${c.nome} (ícone ${c.icone}).`);
    }),
  );

  servidor.registerTool(
    'remover_categoria',
    {
      title: 'Remover categoria',
      description: 'Remove uma categoria. Se ela tiver presentes, informe mover_para (id da categoria que recebe os presentes).',
      inputSchema: { id: z.number().int().min(1), mover_para: z.number().int().min(1).optional() },
      annotations: { destructiveHint: true },
    },
    tentar(async ({ id, mover_para }: { id: number; mover_para?: number }) => {
      await api('DELETE', `/categorias/${id}${mover_para ? `?moverPara=${mover_para}` : ''}`);
      return ok(`Categoria ${id} removida${mover_para ? `; os presentes foram para a categoria ${mover_para}` : ''}.`);
    }),
  );

  // ----- Presentes -----
  servidor.registerTool(
    'listar_presentes',
    {
      title: 'Listar presentes',
      description: 'Presentes da lista com valor (o que os noivos recebem, sem a taxa), categoria, quantidade disponível e id.',
      inputSchema: { categoria: z.union([z.string(), z.number()]).optional().describe('Só desta categoria (nome ou id).') },
      annotations: { readOnlyHint: true },
    },
    tentar(async ({ categoria }: { categoria?: string | number }) => {
      const [categorias, presentes] = await Promise.all([api<Categoria[]>('GET', '/categorias'), api<Presente[]>('GET', '/presentes')]);
      const filtro = categoria === undefined ? null : (await categoriaPorNomeOuId(api, categoria)).id;
      const lista = presentes.filter((p) => filtro === null || p.categoriaId === filtro);
      return ok(lista.length ? `${lista.length} presente(s):\n${lista.map((p) => descreverPresente(site, p, categorias)).join('\n')}` : 'Nenhum presente.');
    }),
  );

  servidor.registerTool(
    'criar_presente',
    {
      title: 'Criar presente',
      description: 'Cadastra um presente na lista. O valor é o que os noivos recebem; o site soma a taxa do pagamento para o convidado.',
      inputSchema: {
        nome: z.string().min(1).max(120),
        valor: z.number().min(0).max(1_000_000).describe('Valor em reais, ex.: 249.90.'),
        categoria: z.union([z.string(), z.number()]).describe('Nome ou id da categoria.'),
        quantidade: QUANTIDADE.default(1),
        foto: FOTO.optional(),
      },
    },
    tentar(async (a: { nome: string; valor: number; categoria: string | number; quantidade: number | null; foto?: string }) => {
      const categoria = await categoriaPorNomeOuId(api, a.categoria);
      const p = await api<Presente>('POST', '/presentes', {
        categoriaId: categoria.id,
        nome: a.nome,
        valorCentavos: centavos(a.valor),
        quantidadeMaxima: a.quantidade,
        fotoUrl: (await resolverFoto(fotos, site, a.foto)) ?? null,
      });
      return ok(`Presente criado:\n${descreverPresente(site, p, [categoria])}`);
    }),
  );

  servidor.registerTool(
    'editar_presente',
    {
      title: 'Editar presente',
      description: 'Muda nome, valor, categoria, quantidade ou foto de um presente. Só os campos informados mudam.',
      inputSchema: {
        id: ID_PRESENTE,
        nome: z.string().min(1).max(120).optional(),
        valor: z.number().min(0).max(1_000_000).optional().describe('Valor em reais.'),
        categoria: z.union([z.string(), z.number()]).optional().describe('Nome ou id da categoria.'),
        quantidade: QUANTIDADE.optional(),
        foto: FOTO.nullable().optional().describe('Nova foto (link de uma imagem da internet ou /api/uploads/… do envio); null tira a foto.'),
      },
    },
    tentar(async (a: { id: string; nome?: string; valor?: number; categoria?: string | number; quantidade?: number | null; foto?: string | null }) => {
      const [categorias, presentes] = await Promise.all([api<Categoria[]>('GET', '/categorias'), api<Presente[]>('GET', '/presentes')]);
      const atual = presentes.find((p) => p.id === a.id);
      if (!atual) throw new Error('Presente não encontrado. Use listar_presentes para ver os ids.');
      const foto = await resolverFoto(fotos, site, a.foto);
      const p = await api<Presente>('PUT', `/presentes/${a.id}`, {
        categoriaId: a.categoria === undefined ? atual.categoriaId : (await categoriaPorNomeOuId(api, a.categoria)).id,
        nome: a.nome ?? atual.nome,
        valorCentavos: a.valor === undefined ? atual.valorCentavos : centavos(a.valor),
        quantidadeMaxima: a.quantidade === undefined ? atual.quantidadeMaxima : a.quantidade,
        fotoUrl: foto === undefined ? atual.fotoUrl : foto,
      });
      return ok(`Presente atualizado:\n${descreverPresente(site, p, categorias)}`);
    }),
  );

  servidor.registerTool(
    'remover_presente',
    {
      title: 'Remover presente',
      description: 'Tira um presente da lista (os pedidos já pagos continuam registrados).',
      inputSchema: { id: ID_PRESENTE },
      annotations: { destructiveHint: true },
    },
    tentar(async ({ id }: { id: string }) => {
      await api('DELETE', `/presentes/${id}`);
      return ok('Presente removido da lista.');
    }),
  );

  servidor.registerTool(
    'marcar_dado_fora_do_site',
    {
      title: 'Marcar presente dado fora do site',
      description: 'Registra quantas unidades de um presente foram dadas fora do site (em mãos, Pix direto…); contam como presenteadas. 0 desfaz.',
      inputSchema: { id: ID_PRESENTE, quantidade: z.number().int().min(0).max(1000) },
    },
    tentar(async ({ id, quantidade }: { id: string; quantidade: number }) => {
      await api('PUT', `/presentes/${id}/fora-do-site`, { quantidade });
      return ok(quantidade ? `Marcado: ${quantidade} unidade(s) dada(s) fora do site.` : 'Desfeito: nenhuma unidade fora do site.');
    }),
  );

  servidor.registerTool(
    'botoes_presentear',
    {
      title: 'Ligar ou desligar os botões de presentear',
      description:
        'Desligados, a lista continua no site só para ver: somem os botões e o carrinho e o site não aceita novos pagamentos. Sem o parâmetro ligado, só mostra como está.',
      inputSchema: { ligado: z.boolean().optional() },
    },
    tentar(async ({ ligado }: { ligado?: boolean }) => {
      const c = ligado === undefined ? await api<Configuracoes>('GET', '/configuracoes') : await api<Configuracoes>('PUT', '/configuracoes', { presentear: ligado });
      return ok(c.presentear ? 'Botões de presentear: ligados (os convidados podem presentear pelo site).' : 'Botões de presentear: desligados (a lista só aparece para ver).');
    }),
  );

  servidor.registerTool(
    'link_para_enviar_fotos',
    {
      title: 'Link para enviar fotos do computador',
      description:
        'Cria um endereço temporário para enviar fotos de presentes que estão no computador. Envie cada arquivo com ' +
        'curl -F foto=@/caminho/da/foto.jpg <url> (um arquivo por envio): a resposta traz o endereço /api/uploads/… para usar no campo foto ' +
        'de criar_presente ou editar_presente. Formatos: JPG, PNG, WebP, HEIC ou AVIF, até 10 MB cada.',
      annotations: { readOnlyHint: false },
    },
    tentar(async () => {
      const link = fotos.linkDeEnvio();
      return ok(
        `Endereço de envio (vale até ${link.expiraEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}, para até ${link.envios} fotos):\n` +
          `${link.url}\n\nPara cada foto: curl -sS -F "foto=@/caminho/da/foto.jpg" "${link.url}"\n` +
          'A resposta é {"url":"/api/uploads/….webp"}: passe esse endereço no campo foto do presente.',
      );
    }),
  );

  // ----- Presentes recebidos -----
  servidor.registerTool(
    'listar_pedidos',
    {
      title: 'Listar presentes recebidos',
      description: 'Pedidos feitos no site (pagos, aguardando Pix, recusados…), com quem deu, os itens, a mensagem e os valores.',
      inputSchema: { so_pagos: z.boolean().default(true).describe('Só os pagos (padrão).') },
      annotations: { readOnlyHint: true },
    },
    tentar(async ({ so_pagos }: { so_pagos: boolean }) => {
      const pedidos = (await api<Pedido[]>('GET', '/pedidos')).filter((p) => !so_pagos || p.status === 'pago');
      return ok(
        pedidos
          .map(
            (p) =>
              `- #${p.numero} · ${p.status} · ${p.nome} <${p.email}> · ${p.itens.map((i) => `${i.quantidade}× ${i.nome}`).join(', ')} · ` +
              `presentes ${reais(p.subtotalCentavos)}, pago ${reais(p.totalCentavos)}${p.liquidoCentavos !== null ? `, líquido ${reais(p.liquidoCentavos)}` : ''}` +
              `${p.formaPagamento ? ` · ${p.formaPagamento}` : ''} · ${new Date(p.pagoEm ?? p.criadoEm).toLocaleString('pt-BR')}` +
              `${p.mensagem ? `\n  “${p.mensagem}”` : ''}`,
          )
          .join('\n') || 'Nenhum pedido.',
      );
    }),
  );

  // ----- Convidados -----
  const linkConvite = (codigo: string) => `${site}/#convite=${codigo}`;

  servidor.registerTool(
    'listar_convidados',
    {
      title: 'Listar convidados',
      description:
        'Convites (famílias) com os integrantes e quem de cada uma confirmou, se vão à recepção, o WhatsApp, se o convite já foi enviado, o recado e o link do convite.',
      inputSchema: { busca: z.string().optional().describe('Só nomes que contêm este texto.') },
      annotations: { readOnlyHint: true },
    },
    tentar(async ({ busca }: { busca?: string }) => {
      const termo = busca?.trim().toLocaleLowerCase('pt-BR');
      const lista = (await api<Convidado[]>('GET', '/convidados')).filter((c) => !termo || c.nome.toLocaleLowerCase('pt-BR').includes(termo));
      return ok(
        lista
          .map(
            (c) =>
              `- ${c.nome} (id ${c.id}) · ${c.recepcao ? 'com recepção' : 'só cerimônia'} · ` +
              `integrantes: ${c.integrantes.map((i) => `${i.livre && i.nome === i.rotulo ? `${i.nome} [nome a preencher pela família]` : i.livre ? `${i.nome} (${i.rotulo})` : i.nome}${i.vai === true ? ' ✓' : i.vai === false ? ' ✗' : ''}`).join(', ')} · ` +
              `${c.resposta ? `respondeu: ${c.integrantes.filter((i) => i.vai).length} de ${c.integrantes.length} vão${c.resposta.mensagem ? ` — “${c.resposta.mensagem}”` : ''}` : 'sem resposta'} · ` +
              `${c.telefone ? `WhatsApp +${c.telefone}` : 'sem WhatsApp'} · ${c.enviadoEm ? 'convite enviado' : 'convite não enviado'} · ` +
              linkConvite(c.codigo),
          )
          .join('\n') || 'Nenhum convidado.',
      );
    }),
  );

  const DADOS_CONVIDADO = {
    nome: z.string().min(1).max(120).describe('Nome no convite, ex.: "Família Silva" ou "João e Maria".'),
    integrantes: z
      .array(
        z.object({
          nome: z.string().min(1).max(80).describe('Nome da pessoa, ou um rótulo como "Filho 1" quando o nome ainda não é conhecido.'),
          livre: z.boolean().optional().describe('true quando o nome não é conhecido: a família escreve o nome ao confirmar.'),
        }),
      )
      .min(1)
      .max(11)
      .describe('Todas as pessoas da família convidadas, na ordem do convite. Cada uma confirma presença separadamente.'),
    recepcao: z.boolean().describe('Convidado também para a recepção (só esses veem o endereço dela no site).'),
    telefone: z
      .string()
      .max(30)
      .optional()
      .describe('WhatsApp da família, com DDD (ex.: "(11) 98765-4321"); de outro país, com o código do país. Vazio ("") apaga.'),
  };

  servidor.registerTool(
    'criar_convidado',
    { title: 'Criar convidado', description: 'Cria um convite e devolve o link para enviar ao convidado.', inputSchema: DADOS_CONVIDADO },
    tentar(async ({ nome, integrantes, recepcao, telefone }: { nome: string; integrantes: Pessoa[]; recepcao: boolean; telefone?: string }) => {
      const c = await api<Convidado>('POST', '/convidados', {
        nome,
        integrantes: integrantes.map((i) => ({ nome: i.nome, livre: !!i.livre })),
        recepcao,
        ...(telefone !== undefined ? { telefone } : {}),
      });
      return ok(`Convite criado: ${c.nome} (id ${c.id}) · link: ${linkConvite(c.codigo)}`);
    }),
  );

  servidor.registerTool(
    'editar_convidado',
    {
      title: 'Editar convidado',
      description:
        'Muda nome, integrantes, recepção ou WhatsApp de um convite. Só os campos informados mudam. Os integrantes informados substituem a lista toda: ' +
        'quem tem o mesmo nome (ou a mesma posição, quando o nome muda) mantém a resposta dada.',
      inputSchema: { id: z.number().int().min(1), nome: DADOS_CONVIDADO.nome.optional(), integrantes: DADOS_CONVIDADO.integrantes.optional(), recepcao: DADOS_CONVIDADO.recepcao.optional(), telefone: DADOS_CONVIDADO.telefone },
    },
    tentar(async (a: { id: number; nome?: string; integrantes?: Pessoa[]; recepcao?: boolean; telefone?: string }) => {
      const atual = (await api<Convidado[]>('GET', '/convidados')).find((c) => c.id === a.id);
      if (!atual) throw new Error('Convidado não encontrado. Use listar_convidados para ver os ids.');
      // Keep each member's id (and answer): same name first, then the same position.
      const usados = new Set<number>();
      const integrantes = a.integrantes
        ? a.integrantes.map((p, n) => {
            const mesmoNome = (i: Convidado['integrantes'][number]) =>
              [i.nome, i.rotulo].some((n) => n?.toLocaleLowerCase('pt-BR') === p.nome.toLocaleLowerCase('pt-BR'));
            const igual = atual.integrantes.find((i) => !usados.has(i.id) && mesmoNome(i));
            const mesmo = igual ?? (atual.integrantes[n] && !usados.has(atual.integrantes[n].id) ? atual.integrantes[n] : undefined);
            if (mesmo) usados.add(mesmo.id);
            const livre = p.livre ?? (mesmo?.livre === true && mesmo.rotulo?.toLocaleLowerCase('pt-BR') === p.nome.toLocaleLowerCase('pt-BR'));
            return { ...(mesmo ? { id: mesmo.id } : {}), nome: livre ? (mesmo?.rotulo && !p.livre ? mesmo.rotulo : p.nome) : p.nome, livre };
          })
        : atual.integrantes.map(({ id, nome, livre, rotulo }) => ({ id, nome: livre ? rotulo! : nome, livre }));
      const c = await api<Convidado>('PUT', `/convidados/${a.id}`, {
        nome: a.nome ?? atual.nome,
        integrantes,
        recepcao: a.recepcao ?? atual.recepcao,
        ...(a.telefone !== undefined ? { telefone: a.telefone } : {}),
      });
      return ok(
        `Convite atualizado: ${c.nome} · ${c.recepcao ? 'com recepção' : 'só cerimônia'} · ${c.telefone ? `WhatsApp +${c.telefone}` : 'sem WhatsApp'} · integrantes: ${c.integrantes.map((i) => (i.livre ? `${i.rotulo} [nome a preencher pela família]` : i.nome)).join(', ')}.`,
      );
    }),
  );

  servidor.registerTool(
    'remover_convidado',
    {
      title: 'Remover convidado',
      description: 'Apaga um convite e a resposta dele. O link do convite para de funcionar.',
      inputSchema: { id: z.number().int().min(1) },
      annotations: { destructiveHint: true },
    },
    tentar(async ({ id }: { id: number }) => {
      await api('DELETE', `/convidados/${id}`);
      return ok('Convite removido.');
    }),
  );

  // ----- Recados -----
  servidor.registerTool(
    'listar_recados',
    { title: 'Listar recados', description: 'Recados deixados no mural do site, visíveis e ocultos.', annotations: { readOnlyHint: true } },
    tentar(async () => {
      const recados = await api<Recado[]>('GET', '/recados');
      return ok(
        recados.map((r) => `- [${r.visivel ? 'visível' : 'oculto'}] ${r.nome} (id ${r.id}, ${new Date(r.criadoEm).toLocaleDateString('pt-BR')}): “${r.mensagem}”`).join('\n') ||
          'Nenhum recado.',
      );
    }),
  );

  servidor.registerTool(
    'mostrar_recado',
    { title: 'Mostrar ou ocultar recado', description: 'Mostra (visivel: true) ou oculta (false) um recado no mural do site.', inputSchema: { id: z.number().int().min(1), visivel: z.boolean() } },
    tentar(async ({ id, visivel }: { id: number; visivel: boolean }) => {
      await api('PATCH', `/recados/${id}`, { visivel });
      return ok(visivel ? 'Recado visível no mural.' : 'Recado oculto.');
    }),
  );

  servidor.registerTool(
    'remover_recado',
    { title: 'Remover recado', description: 'Apaga um recado de vez.', inputSchema: { id: z.number().int().min(1) }, annotations: { destructiveHint: true } },
    tentar(async ({ id }: { id: number }) => {
      await api('DELETE', `/recados/${id}`);
      return ok('Recado apagado.');
    }),
  );

  return servidor;
}
