-- kind 'person' = hasta 3 personas con puntos; 'duo' = una pareja, que suma un voto.
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'person' CHECK (kind IN ('person', 'duo'))
);

CREATE TABLE IF NOT EXISTS nominees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  -- Foto en base64 (JPEG chico, achicado por el admin) y su versión para la caché.
  photo TEXT,
  photo_v TEXT
);

-- Quien vota es uno de los postulados; el UNIQUE garantiza un solo voto por persona.
CREATE TABLE IF NOT EXISTS voters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nominee_id INTEGER NOT NULL UNIQUE REFERENCES nominees(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- rank 1 = 3 puntos, rank 2 = 2 puntos, rank 3 = 1 punto.
CREATE TABLE IF NOT EXISTS votes (
  voter_id INTEGER NOT NULL REFERENCES voters(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  nominee_id INTEGER NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 3),
  PRIMARY KEY (voter_id, question_id, rank),
  UNIQUE (voter_id, question_id, nominee_id)
);

-- nominee_a < nominee_b: así Ana + Beto y Beto + Ana son el mismo dúo.
CREATE TABLE IF NOT EXISTS duo_votes (
  voter_id INTEGER NOT NULL REFERENCES voters(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  nominee_a INTEGER NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  nominee_b INTEGER NOT NULL REFERENCES nominees(id) ON DELETE CASCADE,
  PRIMARY KEY (voter_id, question_id),
  CHECK (nominee_a < nominee_b)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
