-- When the invite's letter was first opened. The owl and the envelope play only until then; after that the
-- letter opens straight on its text, on any device. Kept here so the browser holds nothing about the invite.
ALTER TABLE convidados ADD COLUMN carta_vista_em timestamptz;
