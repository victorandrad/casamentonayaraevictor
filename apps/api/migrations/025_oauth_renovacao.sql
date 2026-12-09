-- Renovação automática do login do Claude (OAuth refresh_token): o token que o Claude recebe pelo
-- login passa a vencer (7 dias) e vem com um token de renovação, que o Claude troca sozinho por um
-- token novo, sem abrir o navegador. A conexão continua sendo uma linha só no painel (revogar corta as duas).
-- Tokens criados à mão no painel seguem sem validade e sem renovação (colunas nulas).
ALTER TABLE tokens_claude
  ADD COLUMN expira_em     timestamptz,
  ADD COLUMN refresh_hash  text UNIQUE,
  ADD COLUMN cliente_id    text REFERENCES oauth_clientes(id) ON DELETE CASCADE;
