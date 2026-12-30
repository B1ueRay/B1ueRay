# Conventions

- Next 16 App Router, all pages server-rendered. `params`/`searchParams` are Promises. Read `node_modules/next/dist/docs` when unsure.
- Locales es (root), en, ru: `src/proxy.ts` rewrites `/en/x` to `/x` with header `x-locale`. Pages exist once. Use `getLocale()` (server), `useLocale()` (client), `Link` from `@/i18n/client` with root paths, `await lp(path)` for redirects, `alternates(path)` in metadata.
- Texts: `defineDict({es,en,ru})` next to the feature in `src/i18n/<area>.ts`. Every visible string in all three languages. Attribute names come from `src/i18n/labels.ts`.
- Mutations: server actions in `src/actions/*.ts` returning `ActionState` (`@/components/ui`). In each action: session (`currentUser`/`requireStaff`), zod validation, ownership check in the SQL where, `rateLimit`. Never trust ids from forms.
- Data: drizzle `db` from `@/db`, schema in `src/db/schema.ts`. Multi-step writes in `db.transaction`. Must work on Postgres and PGlite.
- Emails: `sendEmail` + `emailText(locale)`. In-app: `notify`. Staff actions: `audit`.
- After creating or changing a listing call `refreshDerived(id)`.
- Style: classes in `globals.css` (`wrap btn btn-main btn-obra btn-line btn-bad input field check hint err panel note tag table prose sign`), Tailwind v4 colours `via ink mute line field paper obra ok bad`, radius `rounded-box`. Yellow (`obra`) only for selling or paid things. No all-caps labels, no arrows after button text, no eyebrow labels, no middle dots. Sentence case, plain verbs. Mobile first at 360 px, 44 px targets, labelled inputs, errors tied to fields.
- Never render publicly: VIN, plate, seller email, private seller's address. Phone only through the reveal action.
- Nothing may claim a check that did not happen. No fake numbers, testimonials or partners.
