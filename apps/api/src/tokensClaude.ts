import { randomBytes } from 'node:crypto';
import type { TokenClaude, TokenClaudeCriado, Usuario } from '@nv/shared/types';
import { ehDono, sha256 } from './auth.ts';
import { query, queryOne } from './db.ts';

// Acesso do Claude: the owner creates a token in the panel and gives it to Claude, which calls the
// site's MCP server (/api/mcp, routes/mcp.ts) with it.
// The token acts as the user who created it, but only on the list, guests and messages (see
// ROTAS_FORA_DO_TOKEN in routes/admin.ts). Only its sha256 is stored.
export const FORMATO_TOKEN = /^nv_[A-Za-z0-9_-]{43}$/;
export const FORMATO_RENOVACAO = /^nvr_[A-Za-z0-9_-]{43}$/;

// Login by OAuth (oauth.ts): the token lasts a week and comes with a refresh token. Claude trades the
// refresh token for a new pair on its own when the token runs out (or gets a 401), so the connection
// never asks to log in again while it is in use. A refresh gives a new token on the same row and keeps
// the refresh token: rotating it would make two Claude windows renewing at once lock each other out.
export const VALIDADE_OAUTH_SEGUNDOS = 7 * 24 * 60 * 60;
export type ParOAuth = { valor: string; renovacao: string; expiraEm: number };
const novoValor = (prefixo: string) => `${prefixo}${randomBytes(32).toString('base64url')}`;

type Linha = { id: number; nome: string; criado_em: Date; usado_em: Date | null };
const paraToken = (l: Linha): TokenClaude => ({
  id: l.id,
  nome: l.nome,
  criadoEm: l.criado_em.toISOString(),
  usadoEm: l.usado_em?.toISOString() ?? null,
});

export async function listarTokens(): Promise<TokenClaude[]> {
  return (await query<Linha>('SELECT id, nome, criado_em, usado_em FROM tokens_claude ORDER BY id DESC')).map(paraToken);
}

export async function criarToken(usuarioId: number, nome: string): Promise<TokenClaudeCriado> {
  const valor = novoValor('nv_');
  const linha = await queryOne<Linha>(
    'INSERT INTO tokens_claude (usuario_id, nome, token_hash) VALUES ($1, $2, $3) RETURNING id, nome, criado_em, usado_em',
    [usuarioId, nome, sha256(valor)],
  );
  return { token: paraToken(linha!), valor };
}

export async function criarTokenOAuth(usuarioId: number, nome: string, clienteId: string): Promise<ParOAuth> {
  const valor = novoValor('nv_');
  const renovacao = novoValor('nvr_');
  await query(
    `INSERT INTO tokens_claude (usuario_id, nome, token_hash, refresh_hash, cliente_id, expira_em)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))`,
    [usuarioId, nome, sha256(valor), sha256(renovacao), clienteId, VALIDADE_OAUTH_SEGUNDOS],
  );
  return { valor, renovacao, expiraEm: VALIDADE_OAUTH_SEGUNDOS };
}

// A new token for the connection (the previous one stops working). Null when the connection was
// revoked in the panel, or the refresh token is unknown or belongs to another client.
export async function renovarTokenOAuth(renovacao: string, clienteId: string): Promise<ParOAuth | null> {
  if (!FORMATO_RENOVACAO.test(renovacao)) return null;
  const valor = novoValor('nv_');
  const linha = await queryOne<{ id: number }>(
    `UPDATE tokens_claude SET token_hash = $1, expira_em = now() + make_interval(secs => $2)
     WHERE refresh_hash = $3 AND cliente_id = $4 RETURNING id`,
    [sha256(valor), VALIDADE_OAUTH_SEGUNDOS, sha256(renovacao), clienteId],
  );
  return linha ? { valor, renovacao, expiraEm: VALIDADE_OAUTH_SEGUNDOS } : null;
}

export async function revogarToken(id: number): Promise<boolean> {
  return !!(await queryOne<{ id: number }>('DELETE FROM tokens_claude WHERE id = $1 RETURNING id', [id]));
}

export async function usuarioDoToken(valor: string): Promise<Usuario | null> {
  if (!FORMATO_TOKEN.test(valor)) return null;
  const linha = await queryOne<Omit<Usuario, 'dono'>>(
    `UPDATE tokens_claude t SET usado_em = now() FROM usuarios u
     WHERE t.token_hash = $1 AND u.id = t.usuario_id AND (t.expira_em IS NULL OR t.expira_em > now())
     RETURNING u.id, u.email, u.nome`,
    [sha256(valor)],
  );
  return linha ? { ...linha, dono: ehDono(linha.email) } : null;
}
