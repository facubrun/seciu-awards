-- Preguntas de dúo. Correr una sola vez sobre una base creada antes de este cambio.
ALTER TABLE questions ADD COLUMN kind TEXT NOT NULL DEFAULT 'person' CHECK (kind IN ('person', 'duo'));

CREATE TABLE IF NOT EXISTS duo_votes (
  voter_id INTEGER NOT NULL REFERENCES voters(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  nominee_a INTEGER NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  nominee_b INTEGER NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  PRIMARY KEY (voter_id, question_id),
  CHECK (nominee_a < nominee_b)
);
