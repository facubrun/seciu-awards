-- Saca el mail: cada votante pasa a ser un postulado. Correr una sola vez.
-- votes y duo_votes se reconstruyen antes de borrar voters: si no, DROP TABLE voters
-- dispararía el ON DELETE CASCADE y se perderían los votos.
CREATE TABLE voters_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nominee_id INTEGER NOT NULL UNIQUE REFERENCES nominees(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 'kiki' es el único voto previo cuyo nombre no coincide con un postulado.
INSERT INTO voters_new (id, nominee_id, created_at)
SELECT v.id, n.id, v.created_at
FROM voters v
JOIN nominees n
  ON lower(trim(n.name)) = lower(trim(v.name))
  OR (lower(trim(v.name)) = 'kiki' AND n.name = 'Kiara');

CREATE TABLE votes_new (
  voter_id INTEGER NOT NULL REFERENCES voters_new(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  nominee_id INTEGER NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 3),
  PRIMARY KEY (voter_id, question_id, rank),
  UNIQUE (voter_id, question_id, nominee_id)
);
INSERT INTO votes_new SELECT * FROM votes WHERE voter_id IN (SELECT id FROM voters_new);

CREATE TABLE duo_votes_new (
  voter_id INTEGER NOT NULL REFERENCES voters_new(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  nominee_a INTEGER NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  nominee_b INTEGER NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  PRIMARY KEY (voter_id, question_id),
  CHECK (nominee_a < nominee_b)
);
INSERT INTO duo_votes_new SELECT * FROM duo_votes WHERE voter_id IN (SELECT id FROM voters_new);

DROP TABLE votes;
DROP TABLE duo_votes;
DROP TABLE voters;
ALTER TABLE voters_new RENAME TO voters;
ALTER TABLE votes_new RENAME TO votes;
ALTER TABLE duo_votes_new RENAME TO duo_votes;
