const DEFAULT_SETTINGS = { title: 'Awards', open: '0' };
const ADMIN_LISTS = { questions: 'text', nominees: 'name' };
const MAX_PHOTO_BASE64 = 300_000;
const json = (data, status = 200) => Response.json(data, { status });
const fail = (status, error) => json({ error }, status);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return new Response('No encontrado', { status: 404 });
    try {
      return await route(request, url.pathname, env);
    } catch (err) {
      console.error(err);
      return fail(500, 'Error interno');
    }
  },
};

async function route(request, pathname, env) {
  const db = env.DB;
  const method = request.method;

  if (pathname === '/api/ballot' && method === 'GET') {
    const [settings, questions, nominees] = await Promise.all([
      getSettings(db),
      list(db, 'SELECT id, text, kind FROM questions ORDER BY id'),
      list(db, 'SELECT id, name, photo_v FROM nominees ORDER BY name COLLATE NOCASE'),
    ]);
    const voted = (await list(db, 'SELECT nominee_id FROM voters')).map((v) => v.nominee_id);
    return json({ title: settings.title, open: settings.open === '1', questions, nominees, voted });
  }

  const photo = pathname.match(/^\/api\/photo\/(\d+)$/);
  if (photo && method === 'GET') {
    const row = await db.prepare('SELECT photo FROM nominees WHERE id = ?').bind(Number(photo[1])).first();
    if (!row?.photo) return fail(404, 'No encontrado');
    // La URL lleva ?v=photo_v, que cambia con cada foto nueva, así que se puede cachear para siempre.
    return new Response(Uint8Array.from(atob(row.photo), (c) => c.charCodeAt(0)), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  }

  if (pathname === '/api/vote' && method === 'POST') {
    return vote(db, await readJson(request));
  }

  if (pathname.startsWith('/api/admin/')) {
    const expected = `Bearer ${encodeURIComponent(env.ADMIN_PASSWORD || '')}`;
    if (!env.ADMIN_PASSWORD || request.headers.get('Authorization') !== expected) {
      return fail(401, 'No autorizado');
    }
    return admin(db, method, pathname, request);
  }

  return fail(404, 'No encontrado');
}

async function vote(db, body) {
  const settings = await getSettings(db);
  if (settings.open !== '1') return fail(403, 'La votación está cerrada.');

  const [questions, nominees] = await Promise.all([
    list(db, 'SELECT id, text, kind FROM questions ORDER BY id'),
    list(db, 'SELECT id FROM nominees'),
  ]);
  if (!questions.length) return fail(400, 'Todavía no hay preguntas cargadas.');
  const nomineeIds = new Set(nominees.map((n) => n.id));

  const voterId = body.voterId;
  if (!nomineeIds.has(voterId)) return fail(400, 'Elegí tu nombre.');
  const already = await db.prepare('SELECT 1 FROM voters WHERE nominee_id = ?').bind(voterId).first();
  if (already) return fail(409, 'Esa persona ya votó.');

  const statements = [db.prepare('INSERT INTO voters (nominee_id) VALUES (?)').bind(voterId)];
  for (const question of questions) {
    if (question.kind === 'duo') {
      const pair = body.answers?.[question.id] ?? [null, null];
      const valid =
        Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] && pair.every((id) => nomineeIds.has(id));
      if (!valid) return fail(400, `Elegí 2 personas distintas en "${question.text}".`);
      statements.push(
        db
          .prepare(
            'INSERT INTO duo_votes (voter_id, question_id, nominee_a, nominee_b) SELECT id, ?, ?, ? FROM voters WHERE nominee_id = ?',
          )
          .bind(question.id, Math.min(...pair), Math.max(...pair), voterId),
      );
      continue;
    }

    // Cada pregunta llega como [1.º, 2.º, 3.º]; un puesto sin elegir es null y no suma puntos.
    const picks = body.answers?.[question.id] ?? [null, null, null];
    const chosen = Array.isArray(picks) ? picks.filter((id) => id !== null) : [];
    const valid =
      Array.isArray(picks) &&
      picks.length === 3 &&
      new Set(chosen).size === chosen.length &&
      chosen.every((id) => nomineeIds.has(id));
    if (!valid) return fail(400, `No repitas personas en "${question.text}".`);
    if (!chosen.length) return fail(400, `Elegí al menos una persona en "${question.text}".`);
    picks.forEach((nomineeId, i) => {
      if (nomineeId === null) return;
      statements.push(
        db
          .prepare(
            'INSERT INTO votes (voter_id, question_id, nominee_id, rank) SELECT id, ?, ?, ? FROM voters WHERE nominee_id = ?',
          )
          .bind(question.id, nomineeId, i + 1, voterId),
      );
    });
  }

  // batch() es transaccional: o se guarda el voto completo o nada.
  try {
    await db.batch(statements);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return fail(409, 'Esa persona ya votó.');
    }
    throw err;
  }
  return json({ ok: true });
}

async function admin(db, method, pathname, request) {
  if (pathname === '/api/admin/state' && method === 'GET') {
    const [settings, questions, nominees, voters, results, duoResults] = await Promise.all([
      getSettings(db),
      list(db, 'SELECT id, text, kind FROM questions ORDER BY id'),
      list(db, 'SELECT id, name, photo_v FROM nominees ORDER BY name COLLATE NOCASE'),
      list(db, 'SELECT v.id, n.name, v.created_at FROM voters v JOIN nominees n ON n.id = v.nominee_id ORDER BY v.id DESC'),
      list(
        db,
        `SELECT question_id, nominee_id,
                SUM(4 - rank) AS points,
                SUM(rank = 1) AS first, SUM(rank = 2) AS second, SUM(rank = 3) AS third
         FROM votes GROUP BY question_id, nominee_id`,
      ),
      list(
        db,
        `SELECT question_id, nominee_a, nominee_b, COUNT(*) AS votes
         FROM duo_votes GROUP BY question_id, nominee_a, nominee_b ORDER BY votes DESC`,
      ),
    ]);
    return json({ settings, questions, nominees, voters, results, duoResults });
  }

  if (pathname === '/api/admin/settings' && method === 'PUT') {
    const body = await readJson(request);
    const next = {
      title: String(body.title ?? '').trim().slice(0, 100) || DEFAULT_SETTINGS.title,
      open: body.open ? '1' : '0',
    };
    await db.batch(
      Object.entries(next).map(([key, value]) =>
        db
          .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
          .bind(key, value),
      ),
    );
    return json({ ok: true });
  }

  const photo = pathname.match(/^\/api\/admin\/nominees\/(\d+)\/photo$/);
  if (photo && method === 'PUT') {
    // El admin manda la foto ya achicada como data URL JPEG; photo: null la quita.
    const body = await readJson(request);
    let data = null;
    if (body.photo !== null) {
      const parts = String(body.photo ?? '').match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/);
      if (!parts || parts[1].length > MAX_PHOTO_BASE64) return fail(400, 'La foto no es válida o es demasiado grande.');
      data = parts[1];
    }
    await db
      .prepare('UPDATE nominees SET photo = ?, photo_v = ? WHERE id = ?')
      .bind(data, data && Date.now().toString(36), Number(photo[1]))
      .run();
    return json({ ok: true });
  }

  const kind = pathname.match(/^\/api\/admin\/questions\/(\d+)\/kind$/);
  if (kind && method === 'PUT') {
    const body = await readJson(request);
    if (body.kind !== 'person' && body.kind !== 'duo') return fail(400, 'Tipo de pregunta inválido.');
    const id = Number(kind[1]);
    // Los votos de cada tipo se guardan distinto, así que no se pueden convertir.
    const voted = await db
      .prepare('SELECT 1 FROM votes WHERE question_id = ?1 UNION ALL SELECT 1 FROM duo_votes WHERE question_id = ?1')
      .bind(id)
      .first();
    if (voted) return fail(409, 'Esa pregunta ya tiene votos: no se puede cambiar el tipo.');
    await db.prepare('UPDATE questions SET kind = ? WHERE id = ?').bind(body.kind, id).run();
    return json({ ok: true });
  }

  const match = pathname.match(/^\/api\/admin\/(questions|nominees|voters)(?:\/(\d+))?$/);
  if (!match) return fail(404, 'No encontrado');
  const [, table, id] = match;

  if (method === 'POST' && !id && ADMIN_LISTS[table]) {
    const body = await readJson(request);
    const items = (Array.isArray(body.items) ? body.items : [])
      .map((item) => String(item).trim().slice(0, 300))
      .filter(Boolean);
    if (!items.length) return fail(400, 'No hay nada para agregar.');
    const insert = db.prepare(`INSERT INTO ${table} (${ADMIN_LISTS[table]}) VALUES (?)`);
    await db.batch(items.map((item) => insert.bind(item)));
    return json({ ok: true });
  }

  if (method === 'DELETE' && id) {
    await db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(Number(id)).run();
    return json({ ok: true });
  }

  return fail(405, 'Método no permitido');
}

async function getSettings(db) {
  const rows = await list(db, 'SELECT key, value FROM settings');
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

async function list(db, sql) {
  return (await db.prepare(sql).all()).results;
}

async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    return {};
  }
}
