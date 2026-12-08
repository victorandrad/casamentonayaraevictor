import { randomBytes } from 'node:crypto';
import type { TokenClaude, TokenClaudeCriado, Usuario } from '@nv/shared/types';
import { ehDono, sha256 } from './auth.ts';
import { query, queryOne } from './db.ts';

// Acesso do Claude: the owner creates a token in the panel and gives it to Claude, which calls the
// site's MCP server (/api/mcp, routes/mcp.ts) with it.
// The token acts as the user who created it, but only on the list, guests and messages (see
// ROTAS_FORA_DO_TOKEN in routes/admin.ts). Only its sha256 is stored.
export const FORMATO_TOKEN = /^nv_[A-Za-z0-9_-]{43}$/;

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
  const valor = `nv_${randomBytes(32).toString('base64url')}`;
  const linha = await queryOne<Linha>(
    'INSERT INTO tokens_claude (usuario_id, nome, token_hash) VALUES ($1, $2, $3) RETURNING id, nome, criado_em, usado_em',
    [usuarioId, nome, sha256(valor)],
  );
  return { token: paraToken(linha!), valor };
}

export async function revogarToken(id: number): Promise<boolean> {
  return !!(await queryOne<{ id: number }>('DELETE FROM tokens_claude WHERE id = $1 RETURNING id', [id]));
}

export async function usuarioDoToken(valor: string): Promise<Usuario | null> {
  if (!FORMATO_TOKEN.test(valor)) return null;
  const linha = await queryOne<Omit<Usuario, 'dono'>>(
    `UPDATE tokens_claude t SET usado_em = now() FROM usuarios u
     WHERE t.token_hash = $1 AND u.id = t.usuario_id
     RETURNING u.id, u.email, u.nome`,
    [sha256(valor)],
  );
  return linha ? { ...linha, dono: ehDono(linha.email) } : null;
}
