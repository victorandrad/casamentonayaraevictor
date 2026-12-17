-- Each invite is a family: its members are listed by name, and each one confirms on their own.
-- `livre`: the name isn't known yet: `nome` is a label ("Filho 1") and the family types the real one
-- (`nome_familia`) when confirming.
-- `vai`: null until the family answers. The respostas row keeps the answer's date and message, and
-- its status/acompanhantes are derived from the members (sim when anyone goes).
CREATE TABLE integrantes (
  id            serial PRIMARY KEY,
  convidado_id  integer NOT NULL REFERENCES convidados(id) ON DELETE CASCADE,
  nome          text NOT NULL,
  livre         boolean NOT NULL DEFAULT false,
  nome_familia  text,
  ordem         smallint NOT NULL DEFAULT 0,
  vai           boolean
);
CREATE INDEX integrantes_convidado_idx ON integrantes (convidado_id, ordem);

-- Existing invites: the title is only what goes on the envelope ("Maria & João Silva"), so it is split
-- into people ("Maria", "João Silva"); the rest of the people the invite allowed become open members
-- ("Acompanhante 1"). An answer already given is kept. The panel (or the import) then puts the real
-- names in.
INSERT INTO integrantes (convidado_id, nome, livre, ordem, vai)
SELECT b.id,
       CASE WHEN g < cardinality(b.partes) THEN b.partes[g + 1] ELSE 'Acompanhante ' || (g - cardinality(b.partes) + 1) END,
       g >= cardinality(b.partes),
       g,
       CASE WHEN b.status IS NULL THEN NULL WHEN b.status = 'sim' THEN g <= b.acompanhantes ELSE false END
FROM (
  SELECT c.id, c.limite_acompanhantes, r.status, r.acompanhantes,
         regexp_split_to_array(trim(c.nome), '\s+(?:e|&)\s+') AS partes
  FROM convidados c
  LEFT JOIN respostas r ON r.convidado_id = c.id
) b
CROSS JOIN LATERAL generate_series(0, greatest(b.limite_acompanhantes, cardinality(b.partes) - 1)) AS g;

-- The companion limit now follows the member count.
UPDATE convidados c SET limite_acompanhantes = n.total - 1
  FROM (SELECT convidado_id, count(*) AS total FROM integrantes GROUP BY convidado_id) n
 WHERE n.convidado_id = c.id AND c.limite_acompanhantes <> n.total - 1;
