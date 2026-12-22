const app = document.getElementById('app');
let password = sessionStorage.getItem('adminPassword') || '';

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.flat());
  return el;
}

function avatar(nominee) {
  return nominee.photo_v
    ? h('img', { className: 'avatar', src: `/api/photo/${nominee.id}?v=${nominee.photo_v}`, alt: '' })
    : h('span', { className: 'avatar' }, nominee.name.trim().charAt(0).toUpperCase());
}

// Recorta la foto al centro y la achica a 256×256 para que pese pocos KB.
async function resizePhoto(file) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  canvas
    .getContext('2d')
    .drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL('image/jpeg', 0.85);
}

function photoButtons(nominee) {
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
  input.addEventListener('change', async () => {
    if (!input.files[0]) return;
    try {
      await act('PUT', `nominees/${nominee.id}/photo`, { photo: await resizePhoto(input.files[0]) });
    } catch {
      alert('No se pudo leer esa imagen.');
    }
  });
  return [
    input,
    h('button', { type: 'button', className: 'link neutral', onclick: () => input.click() }, nominee.photo_v ? 'Cambiar foto' : 'Subir foto'),
    nominee.photo_v
      ? h(
          'button',
          { type: 'button', className: 'link', onclick: () => act('PUT', `nominees/${nominee.id}/photo`, { photo: null }) },
          'Quitar foto',
        )
      : [],
  ];
}

function kindButton(question) {
  const next = question.kind === 'duo' ? 'person' : 'duo';
  return h(
    'button',
    {
      type: 'button',
      className: 'link neutral',
      onclick: () => act('PUT', `questions/${question.id}/kind`, { kind: next }),
    },
    next === 'duo' ? 'Hacer dúo' : 'Hacer individual',
  );
}

async function api(method, path, body) {
  const res = await fetch('/api/admin/' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + encodeURIComponent(password),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    password = '';
    sessionStorage.removeItem('adminPassword');
    renderLogin('Contraseña incorrecta.');
    throw new Error('No autorizado');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

// Ejecuta una acción del admin y vuelve a dibujar todo con el estado nuevo.
async function act(method, path, body) {
  try {
    await api(method, path, body);
    await refresh();
  } catch (err) {
    if (err.message !== 'No autorizado') alert(err.message);
  }
}

async function refresh() {
  render(await api('GET', 'state'));
}

function renderLogin(errorText) {
  const input = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const form = h(
    'form',
    { className: 'card' },
    h('label', {}, 'Contraseña de administración', input),
    errorText ? h('p', { className: 'error' }, errorText) : [],
    h('button', { type: 'submit', className: 'block' }, 'Entrar'),
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    password = input.value;
    sessionStorage.setItem('adminPassword', password);
    refresh().catch(() => {});
  });
  app.replaceChildren(h('h1', {}, 'Admin'), form);
}

function settingsCard(state) {
  const title = h('input', { type: 'text', value: state.settings.title, maxLength: 100 });
  const open = h('input', { type: 'checkbox', checked: state.settings.open === '1' });
  const form = h(
    'form',
    { className: 'card' },
    h('h2', {}, 'Configuración'),
    h('label', {}, 'Título', title),
    h('label', { className: 'check' }, open, 'Votación abierta'),
    h('button', { type: 'submit' }, 'Guardar'),
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    act('PUT', 'settings', { title: title.value, open: open.checked });
  });
  return form;
}

function listCard({ heading, table, items, labelOf, placeholder, warning, leading, actions }) {
  const textarea = h('textarea', { placeholder });
  const form = h(
    'form',
    {},
    h('label', {}, 'Agregar (una por línea)', textarea),
    h('button', { type: 'submit' }, 'Agregar'),
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    act('POST', table, { items: textarea.value.split('\n') });
  });
  return h(
    'div',
    { className: 'card' },
    h('h2', {}, `${heading} (${items.length})`),
    h(
      'ul',
      { className: 'rows' },
      items.map((item) =>
        h(
          'li',
          {},
          h('span', { className: 'row-main' }, leading ? leading(item) : [], labelOf(item)),
          h(
            'span',
            { className: 'row-actions' },
            actions ? actions(item) : [],
            h(
              'button',
              {
                type: 'button',
                className: 'link',
                onclick: () => {
                  if (confirm(`¿Borrar "${labelOf(item)}"? ${warning}`)) act('DELETE', `${table}/${item.id}`);
                },
              },
              'Borrar',
            ),
          ),
        ),
      ),
    ),
    form,
  );
}

// Podio de los tres primeros, en el orden clásico: 2.º, 1.º, 3.º.
function podium(entries) {
  const medals = ['🥇', '🥈', '🥉'];
  return h(
    'div',
    { className: 'podium' },
    [1, 0, 2]
      .filter((i) => entries[i])
      .map((i) => {
        const { people, score } = entries[i];
        return h(
          'div',
          { className: `podium-step place-${i + 1}` },
          h(
            'div',
            { className: 'podium-person' },
            h('div', { className: 'podium-avatars' }, people.map(avatar)),
            h('div', { className: 'podium-name' }, people.map((p) => p.name).join(' y ')),
          ),
          h(
            'div',
            { className: 'podium-block' },
            h('span', { className: 'medal' }, medals[i]),
            h('span', {}, score),
          ),
        );
      }),
  );
}

function duoResults(state, question, nomineeById) {
  const entries = state.duoResults
    .filter((r) => r.question_id === question.id)
    .map((r) => ({
      people: [nomineeById.get(r.nominee_a), nomineeById.get(r.nominee_b)],
      score: r.votes === 1 ? '1 voto' : `${r.votes} votos`,
    }));
  return h(
    'div',
    { className: 'result-group' },
    h('h3', {}, question.text),
    entries.length ? podium(entries) : [],
    entries.length
      ? h(
          'ul',
          { className: 'rows' },
          entries.map(({ people, score }, i) =>
            h(
              'li',
              {},
              h('span', {}, `${i + 1}. ${people.map((p) => p.name).join(' y ')}`),
              h('span', { className: 'points' }, score),
            ),
          ),
        )
      : h('p', { className: 'muted small' }, 'Sin votos todavía.'),
  );
}

function resultsCard(state) {
  const nomineeById = new Map(state.nominees.map((n) => [n.id, n]));
  const groups = state.questions.map((question) => {
    if (question.kind === 'duo') return duoResults(state, question, nomineeById);
    const rows = state.results
      .filter((r) => r.question_id === question.id)
      .sort((a, b) => b.points - a.points || b.first - a.first || b.second - a.second);
    return h(
      'div',
      { className: 'result-group' },
      h('h3', {}, question.text),
      rows.length
        ? podium(rows.map((r) => ({ people: [nomineeById.get(r.nominee_id)], score: `${r.points} pts` })))
        : [],
      rows.length
        ? h(
            'ul',
            { className: 'rows' },
            rows.map((row, i) =>
              h(
                'li',
                {},
                h(
                  'span',
                  {},
                  `${i + 1}. ${nomineeById.get(row.nominee_id).name} `,
                  h(
                    'span',
                    { className: 'muted small' },
                    `(${row.first}× 1.º · ${row.second}× 2.º · ${row.third}× 3.º)`,
                  ),
                ),
                h('span', { className: 'points' }, `${row.points} pts`),
              ),
            ),
          )
        : h('p', { className: 'muted small' }, 'Sin votos todavía.'),
    );
  });
  return h(
    'div',
    { className: 'card' },
    h('h2', {}, 'Resultados'),
    groups.length ? groups : h('p', { className: 'muted small' }, 'No hay preguntas cargadas.'),
  );
}

function votersCard(state) {
  return h(
    'div',
    { className: 'card' },
    h('h2', {}, `Votantes (${state.voters.length})`),
    h(
      'ul',
      { className: 'rows' },
      state.voters.map((voter) =>
        h(
          'li',
          {},
          h('span', {}, voter.name),
          h(
            'button',
            {
              type: 'button',
              className: 'link',
              onclick: () => {
                if (confirm(`¿Borrar el voto de ${voter.name}? Va a poder votar de nuevo.`)) {
                  act('DELETE', `voters/${voter.id}`);
                }
              },
            },
            'Borrar voto',
          ),
        ),
      ),
    ),
  );
}

function render(state) {
  app.replaceChildren(
    h('h1', {}, 'Admin (Lu)'),
    h(
      'p',
      { className: state.settings.open === '1' ? 'ok' : 'muted' },
      state.settings.open === '1' ? 'La votación está abierta.' : 'La votación está cerrada.',
    ),
    settingsCard(state),
    listCard({
      heading: 'Preguntas',
      table: 'questions',
      items: state.questions,
      labelOf: (q) => q.text,
      placeholder: '',
      warning: 'También se borran los votos de esa pregunta.',
      leading: (q) => (q.kind === 'duo' ? h('span', { className: 'badge' }, 'Dúo') : []),
      actions: kindButton,
    }),
    listCard({
      heading: 'Postulados',
      table: 'nominees',
      items: state.nominees,
      labelOf: (n) => n.name,
      placeholder: 'Nombre Apellido',
      warning: 'También se borran los votos que recibió y el voto que hizo.',
      leading: avatar,
      actions: photoButtons,
    }),
    resultsCard(state),
    votersCard(state),
    h('button', { type: 'button', onclick: () => refresh().catch(() => {}) }, 'Actualizar'),
  );
}

if (password) refresh().catch(() => {});
else renderLogin();
