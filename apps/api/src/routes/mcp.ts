import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { config } from '../config.ts';
import { ErroApi, criarServidorMcp, type ChamarApi } from '../mcpFerramentas.ts';
import { FORMATO_TOKEN, usuarioDoToken } from '../tokensClaude.ts';
import { METADADOS_RECURSO } from './oauth.ts';

// The site's MCP server, for Claude: POST /api/mcp with "Authorization: Bearer nv_…", a token of the
// Claude access, which Claude gets by logging in (OAuth, routes/oauth.ts) or that is created in the panel. Stateless: each request gets its own server, and the tools
// call the panel's routes inside this process (app.inject), with the same token.
export async function mcpRoutes(app: FastifyInstance) {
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

    const servidor = criarServidorMcp(api, config.siteUrl.replace(/\/+$/, ''));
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

  // Stateless server: no event stream to open (GET) and no session to close (DELETE).
  const semSessao = async (_req: FastifyRequest, reply: FastifyReply) =>
    reply.code(405).header('allow', 'POST').send({ jsonrpc: '2.0', error: { code: -32000, message: 'Use POST.' }, id: null });
  app.get('/mcp', semSessao);
  app.delete('/mcp', semSessao);
}
