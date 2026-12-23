-- Assistente do site (perguntas dos convidados respondidas pelo Claude). A chave da API é cadastrada no
-- painel e fica cifrada, como a conta do Mercado Pago. Sem linha aqui, o assistente não aparece no site.
CREATE TABLE assistente (
  id         smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  chave      text NOT NULL,
  final      text NOT NULL,
  ligado     boolean NOT NULL DEFAULT true,
  salva_em   timestamptz NOT NULL DEFAULT now(),
  salva_por  integer REFERENCES usuarios(id) ON DELETE SET NULL
);

-- Só a contagem do dia (limite do site e uso no painel): as conversas não são guardadas.
CREATE TABLE assistente_uso (
  dia        date PRIMARY KEY,
  perguntas  integer NOT NULL DEFAULT 0
);
