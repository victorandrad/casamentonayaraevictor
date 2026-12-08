-- Acesso do Claude: tokens que o dono cria no painel para o servidor MCP (/api/mcp) cadastrar presentes,
-- convidados etc. Só o hash fica guardado; o token aparece uma vez, ao ser criado.
CREATE TABLE tokens_claude (
  id          serial PRIMARY KEY,
  usuario_id  integer NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome        text NOT NULL,
  token_hash  text NOT NULL UNIQUE,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  usado_em    timestamptz
);
