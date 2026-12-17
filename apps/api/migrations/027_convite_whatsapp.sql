-- Sending the invites by WhatsApp from the panel: the family's number (digits only, with country
-- code) and when the invite was last sent, so the panel can list who still hasn't received it.
ALTER TABLE convidados ADD COLUMN telefone text;
ALTER TABLE convidados ADD COLUMN enviado_em timestamptz;
