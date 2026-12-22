const app = document.getElementById('app');
const RANKS = ['1.º puesto — 3 puntos', '2.º puesto — 2 puntos', '3.º puesto — 1 punto'];
const DUO_LABELS = ['Primera persona del dúo', 'Segunda persona del dúo'];

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.flat());
  return el;
}
const THANKS_PHRASES = [
  'Ahora sí, podés volver a hacer como que trabajas.',
  'Pronto. Esto fue lo más productivo que hiciste hoy.',
  'Ya hiciste lo mas importante del día. Ahora, sale castrobo?'
];

function avatar(nominee) {
  return nominee.photo_v
    ? h('img', { className: 'avatar', src: `/api/photo/${nominee.id}?v=${nominee.photo_v}`, alt: '' })
    : h('span', { className: 'avatar' }, nominee.name.trim().charAt(0).toUpperCase());
}

function message(title, text) {
  app.replaceChildren(
    h('img', { className: 'logo', src: '/logo.png', alt: '' }),
    h('h1', { className: 'center' }, title),
    h('p', { className: 'muted center' }, text),
  );
}

function thanks() {
  const count = h('p', { className: 'center counter' });
  app.replaceChildren(
    h('img', { className: 'logo', src: '/logo.png', alt: '' }),
    h('h1', { className: 'center' }, '¡Gracias por votar!'),
    h('p', { className: 'center phrase' }, THANKS_PHRASES[Math.floor(Math.random() * THANKS_PHRASES.length)]),
    count,
  );
  const update = () =>
    fetch('/api/ballot')
      .then((res) => res.json())
      .then(({ voted }) => {
        count.textContent = voted.length === 1 ? 'Ya votó 1 persona.' : `Ya votaron ${voted.length} personas.`;
      })
      .catch(() => {});
  update();
  setInterval(update, 15000);
}

// Una misma persona no puede ocupar dos puestos en la misma pregunta.
function syncSelects(selects) {
  const chosen = selects.map((s) => s.value);
  selects.forEach((select, i) => {
    for (const option of select.options) {
      option.disabled = option.value !== '' && chosen.some((value, j) => j !== i && value === option.value);
    }
  });
}

function isComplete({ question, selects }) {
  return question.kind === 'duo' ? selects.every((s) => s.value) : selects.some((s) => s.value);
}

function render(ballot) {
  document.title = ballot.title;
  if (!ballot.open) return message(ballot.title, 'La votación está cerrada.');
  if (!ballot.questions.length || !ballot.nominees.length) {
    return message(ballot.title, 'La votación todavía no está lista.');
  }

  const voter = h(
    'select',
    { required: true },
    h('option', { value: '' }, 'Elegí tu nombre…'),
    ballot.nominees.map((nominee) => {
      const voted = ballot.voted.includes(nominee.id);
      return h('option', { value: String(nominee.id), disabled: voted }, voted ? `${nominee.name} (ya votó)` : nominee.name);
    }),
  );
  const error = h('p', { className: 'error', hidden: true });
  const submit = h('button', { type: 'submit', className: 'block' }, 'Enviar voto');

  const groups = ballot.questions.map((question) => {
    const labels = question.kind === 'duo' ? DUO_LABELS : RANKS;
    const selects = labels.map(() =>
      h(
        'select',
        {},
        h('option', { value: '' }, 'Sin elegir'),
        ballot.nominees.map((nominee) => h('option', { value: String(nominee.id) }, nominee.name)),
      ),
    );
    // Al lado de cada select se muestra la foto (o la inicial) de la persona elegida.
    const slots = selects.map(() => h('span', { className: 'pick-slot' }));
    const card = h(
      'div',
      { className: 'card' },
      h('h2', {}, question.text),
      question.kind === 'duo' ? h('p', { className: 'muted small' }, 'Elegí un dúo: las 2 personas son obligatorias y forman un solo voto.') : [],
      selects.map((select, i) => h('label', {}, labels[i], h('span', { className: 'pick' }, slots[i], select))),
      h('p', { className: 'missing-note small' }, 'Te falta completar esta pregunta.'),
    );
    const group = { question, selects, card };
    selects.forEach((select, i) =>
      select.addEventListener('change', () => {
        syncSelects(selects);
        const nominee = ballot.nominees.find((n) => String(n.id) === select.value);
        slots[i].replaceChildren(...(nominee ? [avatar(nominee)] : []));
        if (isComplete(group)) card.classList.remove('missing');
        if (!form.querySelector('.missing')) error.hidden = true;
      }),
    );
    return group;
  });

  const form = h(
    'form',
    {},
    h(
      'p',
      { className: 'muted intro' },
      'En cada pregunta tenés que elegir al menos una persona y podés elegir hasta 3 distintas. No hace falta completar los 3 puestos.',
    ),
    h(
      'div',
      { className: 'card' },
      h('label', {}, 'Quién sos', voter),
    ),
    groups.map(({ card }) => card),
    error,
    submit,
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const missing = groups.filter((group) => !isComplete(group));
    groups.forEach((group) => group.card.classList.toggle('missing', missing.includes(group)));
    if (missing.length) {
      error.textContent = 'Te falta alguna pregunta por completar.';
      error.hidden = false;
      missing[0].card.scrollIntoView({ block: 'center' });
      return;
    }
    error.hidden = true;
    submit.disabled = true;
    const answers = Object.fromEntries(
      groups.map(({ question, selects }) => [question.id, selects.map((s) => (s.value ? Number(s.value) : null))]),
    );
    try {
      const res = await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voterId: Number(voter.value), answers }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      thanks();
      window.scrollTo(0, 0);
    } catch (err) {
      error.textContent = err.message || 'No se pudo enviar el voto. Probá de nuevo.';
      error.hidden = false;
      submit.disabled = false;
    }
  });

  app.replaceChildren(form);
}

fetch('/api/ballot')
  .then((res) => res.json())
  .then(render)
  .catch(() => message('Votación', 'No se pudo cargar la votación. Recargá la página.'));
