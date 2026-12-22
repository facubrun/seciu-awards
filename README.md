# seciu-awards

Votación de premios. Cloudflare Workers + D1 (SQLite), HTML/JS sin build.

- `/` — formulario de votación (pensado para celular).
- `/admin` — preguntas, postulados (con foto opcional), abrir/cerrar la votación, resultados
  con podio y votantes.

Cada votante elige su nombre de la lista de postulados, y cada nombre vota una sola vez. No se
guarda ningún dato personal, pero tampoco se verifica la identidad: alguien podría votar con el
nombre de otro, y esa persona lo notaría al ver que ya figura como que votó. En cada pregunta se
elige al menos una persona y hasta 3 distintas (3, 2 y 1 punto); no hace falta completar los puestos.

Una pregunta se puede marcar como dúo desde el admin (botón "Hacer dúo"): el votante debe elegir una
pareja, y gana la más votada. El tipo no se puede cambiar una vez que la pregunta tiene votos.

## Probar en local

```sh
npm install
npm run db:local      # crea las tablas en la base local
npm run dev           # http://localhost:8787  (admin: contraseña "admin", ver .dev.vars)
```

## Desplegar (gratis)

Hace falta una cuenta de Cloudflare (plan gratuito).

```sh
npx wrangler login
npx wrangler d1 create seciu-awards     # copiar el database_id a wrangler.jsonc
npm run db:remote                       # crea las tablas en producción
npm run deploy                          # crea el Worker y muestra la URL https://seciu-awards.<cuenta>.workers.dev
npx wrangler secret put ADMIN_PASSWORD  # contraseña del admin
```

Si la base ya existía, aplicar una sola vez, en orden, las migraciones que le falten:

```sh
npx wrangler d1 execute seciu-awards --remote --file=migrations/001_duos.sql
npx wrangler d1 execute seciu-awards --remote --file=migrations/002_sin_mail.sql
```

Después: entrar a `/admin`, cargar preguntas y postulados, y marcar "Votación abierta".
