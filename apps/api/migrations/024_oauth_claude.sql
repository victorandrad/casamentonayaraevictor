-- Login do Claude por OAuth (MCP): o Claude se registra sozinho (cliente), o dono permite numa página
-- do site e o Claude troca o código por um token do Acesso do Claude (tokens_claude).
CREATE TABLE oauth_clientes (
  id             text PRIMARY KEY,
  nome           text NOT NULL,
  redirect_uris  text[] NOT NULL,
  criado_em      timestamptz NOT NULL DEFAULT now()
);

-- Códigos de autorização: valem 5 minutos e uma vez só; só o hash fica guardado.
CREATE TABLE oauth_codigos (
  codigo_hash     text PRIMARY KEY,
  cliente_id      text NOT NULL REFERENCES oauth_clientes(id) ON DELETE CASCADE,
  usuario_id      integer NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  redirect_uri    text NOT NULL,
  code_challenge  text NOT NULL,
  expira_em       timestamptz NOT NULL
);
