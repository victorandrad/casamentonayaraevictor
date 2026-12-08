import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { config } from '../config.ts';
import { copiarFotoDaInternet } from '../fotoDaInternet.ts';
import { ErroApi, criarServidorMcp, type ChamarApi, type Fotos } from '../mcpFerramentas.ts';
import { ImagemInvalida, LADO_PRESENTE, salvarImagem, TIPOS_ACEITOS } from '../uploads.ts';
import { FORMATO_TOKEN, usuarioDoToken } from '../tokensClaude.ts';
import { METADADOS_RECURSO } from './oauth.ts';

// The site's MCP server, for Claude: POST /api/mcp with "Authorization: Bearer nv_…", a token of the
// Claude access, which Claude gets by logging in (OAuth, routes/oauth.ts) or that is created in the panel. Stateless: each request gets its own server, and the tools
// call the panel's routes inside this process (app.inject), with the same token.
// Temporary addresses to send photos from a computer (tool link_para_enviar_fotos): valid for 15
// minutes and a few files, kept in memory (one API instance; a restart just asks for a new one).
const VALIDADE_ENVIO = 15 * 60_000;
const FOTOS_POR_LINK = 20;
const linksDeEnvio = new Map<string, { expira: number; restantes: number }>();

function novoLinkDeEnvio(site: string) {
  const agora = Date.now();
  for (const [chave, link] of linksDeEnvio) if (link.expira < agora) linksDeEnvio.delete(chave);
  const chave = randomBytes(24).toString('base64url');
  linksDeEnvio.set(chave, { expira: agora + VALIDADE_ENVIO, restantes: FOTOS_POR_LINK });
  return { url: `${site}/api/mcp/fotos/${chave}`, expiraEm: new Date(agora + VALIDADE_ENVIO), envios: FOTOS_POR_LINK };
}

export async function mcpRoutes(app: FastifyInstance) {
  const site = config.siteUrl.replace(/\/+$/, '');
  const naoAutorizado = (reply: FastifyReply) =>
    reply
      .code(401)
      // Where Claude finds how to log in (OAuth): after "claude mcp add", it opens the panel to allow it.
      .header('www-authenticate', `Bearer resource_metadata="${METADADOS_RECURSO}"`)
      .send({ erro: 'Conecte o Claude pelo login do painel (OAuth) ou use um token do Acesso do Claude: Authorization: Bearer nv_…' });

  app.post('/mcp', async (req: FastifyRequest, reply: FastifyReply) => {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
    if (!FORMATO_TOKEN.test(token) || !(await usuarioDoToken(token))) return naoAutorizado(reply);

    const api: ChamarApi = async (metodo, caminho, corpo) => {
      const r = await app.inject({
        method: metodo,
        url: `/api/admin${caminho}`,
        headers: { authorization: `Bearer ${token}`, ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}) },
        payload: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
      if (r.statusCode === 204) return undefined as never;
      const dados = r.body ? JSON.parse(r.body) : undefined;
      if (r.statusCode >= 400) throw new ErroApi(`${dados?.erro ?? dados?.message ?? 'Erro na API'} (HTTP ${r.statusCode})`);
      return dados;
    };

    const fotos: Fotos = { copiar: copiarFotoDaInternet, linkDeEnvio: () => novoLinkDeEnvio(site) };
    const servidor = criarServidorMcp(api, site, fotos);
    const transporte = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    reply.hijack();
    reply.raw.on('close', () => {
      void transporte.close();
      void servidor.close();
    });
    try {
      await servidor.connect(transporte);
      await transporte.handleRequest(req.raw, reply.raw, req.body);
    } catch (error) {
      req.log.error(error);
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Erro interno' }, id: null }));
      }
    }
  });

  // A photo sent with the temporary address (curl -F foto=@arquivo.jpg <url>).
  app.post<{ Params: { chave: string } }>(
    '/mcp/fotos/:chave',
    { schema: { params: { type: 'object', required: ['chave'], properties: { chave: { type: 'string', pattern: '^[A-Za-z0-9_-]{32}$' } } } } },
    async (req, reply) => {
      const link = linksDeEnvio.get(req.params.chave);
      if (!link || link.expira < Date.now() || link.restantes <= 0) {
        return reply.code(410).send({ erro: 'Este endereço de envio expirou. Peça outro ao Claude (link_para_enviar_fotos).' });
      }
      const arquivo = await req.file();
      if (!arquivo) return reply.code(400).send({ erro: 'Envie a foto no campo "foto": curl -F foto=@arquivo.jpg <endereço>.' });
      if (!TIPOS_ACEITOS.includes(arquivo.mimetype) && arquivo.mimetype !== 'application/octet-stream') {
        return reply.code(400).send({ erro: 'Formato não aceito. Envie JPG, PNG, WebP, HEIC ou AVIF.' });
      }
      let conteudo: Buffer;
      try {
        conteudo = await arquivo.toBuffer();
      } catch {
        return reply.code(413).send({ erro: 'A imagem é muito grande. O limite é 10 MB.' });
      }
      try {
        const url = await salvarImagem(conteudo, LADO_PRESENTE);
        link.restantes -= 1;
        return reply.code(201).send({ url });
      } catch (error) {
        if (error instanceof ImagemInvalida) return reply.code(400).send({ erro: error.message });
        throw error;
      }
    },
  );

  // Stateless server: no event stream to open (GET) and no session to close (DELETE).
  const semSessao = async (_req: FastifyRequest, reply: FastifyReply) =>
    reply.code(405).header('allow', 'POST').send({ jsonrpc: '2.0', error: { code: -32000, message: 'Use POST.' }, id: null });
  app.get('/mcp', semSessao);
  app.delete('/mcp', semSessao);
}
