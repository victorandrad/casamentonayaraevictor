import type { FastifyInstance, FastifyReply } from 'fastify';
import { rateLimiter, SESSION_COOKIE, userFromSession } from '../auth.ts';
import { config } from '../config.ts';
import { renovarTokenOAuth, type ParOAuth } from '../tokensClaude.ts';
import { buscarCliente, criarCodigo, redirectValido, registrarCliente, trocarCodigo, type ClienteOAuth } from '../oauth.ts';

// Claude's login for the MCP server (OAuth 2.1, as the MCP spec asks). After "claude mcp add", Claude
// finds everything here on its own:
//   /.well-known/oauth-protected-resource       → who logs in for /api/mcp (this site)
//   /.well-known/oauth-authorization-server     → the addresses below
//   POST /api/oauth/registrar                   → Claude registers itself (dynamic registration)
//   GET/POST /api/oauth/autorizar               → page where the owner, logged in the panel, allows it
//   POST /api/oauth/token                       → code (+ PKCE) for a token of the Claude access, and
//                                                 refresh_token for a new one when it runs out (no browser)
// The token is the same kind the panel creates (Configurações › Acesso do Claude): listed and revocable there.
const SITE = config.siteUrl.replace(/\/+$/, '');
export const RECURSO_MCP = `${SITE}/api/mcp`;
export const METADADOS_RECURSO = `${SITE}/.well-known/oauth-protected-resource/api/mcp`;

const registroLimiter = rateLimiter(20, 60 * 60_000);
const tokenLimiter = rateLimiter(30, 15 * 60_000);

const escapar = (texto: string) =>
  texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// A small page in the site's colors (no scripts: just a form and links).
function pagina(titulo: string, corpo: string, extraHead = '') {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${escapar(titulo)} · Nayara &amp; Victor</title>${extraHead}
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#faf6f1;font-family:Georgia,'Times New Roman',serif;color:#4a3f3a}
main{max-width:440px;margin:24px;padding:36px 32px;background:#fff;border:1px solid #eadfd6;border-radius:22px;text-align:center}
.marca{font-size:28px;letter-spacing:2px;color:#9c5f5d;margin:0 0 6px}.marca em{font-style:italic}
h1{font-weight:400;font-size:24px;margin:8px 0 14px}p,li{font-family:system-ui,sans-serif;font-size:15px;line-height:1.55}
ul{text-align:left;padding-left:20px;margin:12px 0 18px}small{display:block;color:#8a7d76;font-family:system-ui,sans-serif;font-size:13px;margin-top:16px}
.botoes{display:flex;gap:10px;justify-content:center;margin-top:22px}
button,.botao{font-family:system-ui,sans-serif;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;padding:13px 22px;border-radius:999px;border:1px solid #9c5f5d;cursor:pointer;text-decoration:none}
.primario{background:#9c5f5d;color:#fff}.secundario{background:#fff;color:#9c5f5d}
</style></head><body><main><p class="marca">N<em>&amp;</em>V</p>${corpo}</main></body></html>`;
}

const erroPagina = (reply: FastifyReply, status: number, mensagem: string) =>
  reply.code(status).type('text/html; charset=utf-8').header('cache-control', 'no-store').send(pagina('Não foi possível conectar', `<h1>Não foi possível conectar o Claude</h1><p>${escapar(mensagem)}</p>`));

// Back to Claude by a link (and an automatic refresh), not a redirect: the site's CSP (form-action)
// would block a form being redirected to another address.
function voltarAoClaude(reply: FastifyReply, destino: string, titulo: string, texto: string) {
  return reply
    .type('text/html; charset=utf-8')
    .header('cache-control', 'no-store')
    .send(
      pagina(
        titulo,
        `<h1>${escapar(titulo)}</h1><p>${escapar(texto)}</p><div class="botoes"><a class="botao primario" href="${escapar(destino)}">Voltar ao Claude</a></div>`,
        `<meta http-equiv="refresh" content="0;url=${escapar(destino)}">`,
      ),
    );
}

type PedidoAutorizacao = {
  response_type?: string;
  client_id?: string;
  redirect_uri?: string;
  code_challenge?: string;
  code_challenge_method?: string;
  state?: string;
  resource?: string;
  scope?: string;
};

// Checks the request's parameters. Problems with the client or its return address are shown here
// (never sent to an address that wasn't registered); the others go back to Claude.
async function validarPedido(p: PedidoAutorizacao): Promise<{ cliente: ClienteOAuth; redirectUri: string; erro?: string } | { falha: string }> {
  const cliente = p.client_id ? await buscarCliente(p.client_id) : null;
  if (!cliente) return { falha: 'Este Claude não está registrado no site. Remova o servidor e adicione de novo com claude mcp add.' };
  const redirectUri = p.redirect_uri ?? (cliente.redirectUris.length === 1 ? cliente.redirectUris[0] : '');
  if (!cliente.redirectUris.includes(redirectUri)) return { falha: 'O endereço de volta não é o que este Claude registrou.' };
  if (p.response_type !== 'code') return { cliente, redirectUri, erro: 'unsupported_response_type' };
  if (!p.code_challenge || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge) || p.code_challenge_method !== 'S256') return { cliente, redirectUri, erro: 'invalid_request' };
  if (p.resource && p.resource.replace(/\/+$/, '') !== RECURSO_MCP) return { cliente, redirectUri, erro: 'invalid_target' };
  return { cliente, redirectUri };
}

function comParametros(base: string, params: Record<string, string | undefined>) {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
  return url.toString();
}

export async function oauthRoutes(app: FastifyInstance) {
  // The spec's forms (application/x-www-form-urlencoded): the token request and the permission page.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, corpo, feito) => {
    feito(null, Object.fromEntries(new URLSearchParams(corpo as string)));
  });

  const recurso = async () => ({
    resource: RECURSO_MCP,
    authorization_servers: [SITE],
    bearer_methods_supported: ['header'],
    resource_name: 'Painel do casamento de Nayara & Victor',
  });
  app.get('/.well-known/oauth-protected-resource', recurso);
  app.get('/.well-known/oauth-protected-resource/api/mcp', recurso);

  app.get('/.well-known/oauth-authorization-server', async () => ({
    issuer: SITE,
    authorization_endpoint: `${SITE}/api/oauth/autorizar`,
    token_endpoint: `${SITE}/api/oauth/token`,
    registration_endpoint: `${SITE}/api/oauth/registrar`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ['painel'],
  }));

  app.post<{ Body: { redirect_uris?: unknown; client_name?: unknown } }>('/api/oauth/registrar', async (req, reply) => {
    if (registroLimiter.hit(req.ip)) return reply.code(429).send({ error: 'slow_down', error_description: 'Muitos registros seguidos.' });
    const uris = req.body?.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > 5 || !uris.every((u) => typeof u === 'string' && u.length <= 500 && redirectValido(u))) {
      return reply.code(400).send({ error: 'invalid_redirect_uri', error_description: 'Endereços de volta precisam ser https:// ou http://localhost.' });
    }
    const nome = typeof req.body.client_name === 'string' && req.body.client_name.trim() ? req.body.client_name.trim().slice(0, 100) : 'Claude';
    const cliente = await registrarCliente(nome, uris as string[]);
    return reply.code(201).send({
      client_id: cliente.id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: cliente.nome,
      redirect_uris: cliente.redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  });

  app.get<{ Querystring: PedidoAutorizacao }>('/api/oauth/autorizar', async (req, reply) => {
    const pedido = await validarPedido(req.query);
    if ('falha' in pedido) return erroPagina(reply, 400, pedido.falha);
    if (pedido.erro) return voltarAoClaude(reply, comParametros(pedido.redirectUri, { error: pedido.erro, state: req.query.state }), 'Pedido inválido', 'Volte ao Claude e tente de novo.');

    const usuario = await userFromSession(req.cookies[SESSION_COOKIE]);
    // Not logged in: the panel's login, which comes back here afterwards.
    if (!usuario) return reply.redirect(`/painel?depois=${encodeURIComponent(req.url)}`);
    if (!usuario.dono) return erroPagina(reply, 403, `Você entrou como ${usuario.email}. Só o dono do painel pode conectar o Claude.`);

    const campos = { ...req.query, redirect_uri: pedido.redirectUri };
    const ocultos = Object.entries(campos)
      .filter(([, v]) => typeof v === 'string')
      .map(([k, v]) => `<input type="hidden" name="${escapar(k)}" value="${escapar(v as string)}">`)
      .join('');
    return reply
      .type('text/html; charset=utf-8')
      .header('cache-control', 'no-store')
      .send(
        pagina(
          'Conectar o Claude',
          `<h1>Conectar o Claude ao painel?</h1>
<p><strong>${escapar(pedido.cliente.nome)}</strong> vai poder, conversando com vocês:</p>
<ul><li>cadastrar e editar presentes e categorias</li><li>criar e editar convites</li><li>moderar os recados</li><li>ver os presentes recebidos e o resumo</li><li>ligar ou desligar os botões de presentear</li></ul>
<p>Ele não alcança a sua conta, os usuários do painel nem o Mercado Pago.</p>
<form method="post" action="/api/oauth/autorizar">${ocultos}<div class="botoes">
<button class="secundario" name="decisao" value="negar">Cancelar</button><button class="primario" name="decisao" value="permitir">Permitir</button></div></form>
<small>Conectado como ${escapar(usuario.email)}. O acesso aparece em Configurações › Acesso do Claude, onde pode ser revogado.</small>`,
        ),
      );
  });

  app.post<{ Body: PedidoAutorizacao & { decisao?: string } }>('/api/oauth/autorizar', async (req, reply) => {
    const corpo = req.body ?? {};
    const pedido = await validarPedido(corpo);
    if ('falha' in pedido) return erroPagina(reply, 400, pedido.falha);
    if (pedido.erro) return voltarAoClaude(reply, comParametros(pedido.redirectUri, { error: pedido.erro, state: corpo.state }), 'Pedido inválido', 'Volte ao Claude e tente de novo.');
    const usuario = await userFromSession(req.cookies[SESSION_COOKIE]);
    if (!usuario?.dono) return erroPagina(reply, 403, 'Entre no painel com a conta do dono e tente de novo.');
    if (corpo.decisao !== 'permitir') {
      return voltarAoClaude(reply, comParametros(pedido.redirectUri, { error: 'access_denied', state: corpo.state }), 'Conexão cancelada', 'O Claude não recebeu acesso ao painel.');
    }
    const codigo = await criarCodigo(pedido.cliente.id, usuario.id, pedido.redirectUri, corpo.code_challenge!);
    return voltarAoClaude(reply, comParametros(pedido.redirectUri, { code: codigo, state: corpo.state, iss: SITE }), 'Claude conectado', 'Pode voltar ao Claude.');
  });

  app.post<{ Body: Record<string, string | undefined> }>('/api/oauth/token', async (req, reply) => {
    reply.header('cache-control', 'no-store');
    if (tokenLimiter.hit(req.ip)) return reply.code(429).send({ error: 'slow_down' });
    const b = req.body ?? {};
    const resposta = (par: ParOAuth) => ({ access_token: par.valor, token_type: 'Bearer', expires_in: par.expiraEm, refresh_token: par.renovacao, scope: 'painel' });

    if (b.grant_type === 'refresh_token') {
      if (!b.refresh_token || !b.client_id) return reply.code(400).send({ error: 'invalid_request' });
      const par = await renovarTokenOAuth(b.refresh_token, b.client_id);
      if (!par) return reply.code(400).send({ error: 'invalid_grant', error_description: 'Acesso revogado no painel: conecte o Claude de novo.' });
      return resposta(par);
    }

    if (b.grant_type !== 'authorization_code') return reply.code(400).send({ error: 'unsupported_grant_type' });
    if (!b.code || !b.client_id || !b.redirect_uri || !b.code_verifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(b.code_verifier)) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const par = await trocarCodigo({ codigo: b.code, clienteId: b.client_id, redirectUri: b.redirect_uri, codeVerifier: b.code_verifier });
    if (!par) return reply.code(400).send({ error: 'invalid_grant', error_description: 'Código inválido, expirado ou já usado.' });
    return resposta(par);
  });
}
