import { createHash, randomBytes } from 'node:crypto';
import { sha256 } from './auth.ts';
import { query, queryOne } from './db.ts';
import { criarTokenOAuth, type ParOAuth } from './tokensClaude.ts';

// OAuth 2.1 for the MCP server (routes/oauth.ts): dynamic client registration, authorization code
// with PKCE (S256) and, in exchange for the code, a token of the Claude access (tokens_claude), which
// the panel lists and can revoke. The token comes with a refresh token (grant refresh_token), so Claude
// renews the login by itself instead of opening the browser again.
export type ClienteOAuth = { id: string; nome: string; redirectUris: string[] };

// Where Claude may be sent back: an https address, or this computer (Claude Code listens on localhost).
export function redirectValido(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash || u.username || u.password) return false;
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

export async function registrarCliente(nome: string, redirectUris: string[]): Promise<ClienteOAuth> {
  const id = `nvc_${randomBytes(16).toString('base64url')}`;
  await query('INSERT INTO oauth_clientes (id, nome, redirect_uris) VALUES ($1, $2, $3)', [id, nome, redirectUris]);
  return { id, nome, redirectUris };
}

export async function buscarCliente(id: string): Promise<ClienteOAuth | null> {
  const linha = await queryOne<{ id: string; nome: string; redirect_uris: string[] }>('SELECT id, nome, redirect_uris FROM oauth_clientes WHERE id = $1', [id]);
  return linha ? { id: linha.id, nome: linha.nome, redirectUris: linha.redirect_uris } : null;
}

export async function criarCodigo(clienteId: string, usuarioId: number, redirectUri: string, codeChallenge: string): Promise<string> {
  const codigo = randomBytes(32).toString('base64url');
  await query('DELETE FROM oauth_codigos WHERE expira_em < now()');
  await query(
    `INSERT INTO oauth_codigos (codigo_hash, cliente_id, usuario_id, redirect_uri, code_challenge, expira_em)
     VALUES ($1, $2, $3, $4, $5, now() + interval '5 minutes')`,
    [sha256(codigo), clienteId, usuarioId, redirectUri, codeChallenge],
  );
  return codigo;
}

// The code is used up even when the exchange fails (a second try with it never works).
export async function trocarCodigo(a: { codigo: string; clienteId: string; redirectUri: string; codeVerifier: string }): Promise<ParOAuth | null> {
  const linha = await queryOne<{ cliente_id: string; usuario_id: number; redirect_uri: string; code_challenge: string; nome: string }>(
    `DELETE FROM oauth_codigos o USING oauth_clientes c
     WHERE o.codigo_hash = $1 AND o.expira_em > now() AND c.id = o.cliente_id
     RETURNING o.cliente_id, o.usuario_id, o.redirect_uri, o.code_challenge, c.nome`,
    [sha256(a.codigo)],
  );
  if (!linha || linha.cliente_id !== a.clienteId || linha.redirect_uri !== a.redirectUri) return null;
  const desafio = createHash('sha256').update(a.codeVerifier).digest('base64url');
  if (desafio !== linha.code_challenge) return null;
  return criarTokenOAuth(linha.usuario_id, linha.nome.slice(0, 60), linha.cliente_id);
}
