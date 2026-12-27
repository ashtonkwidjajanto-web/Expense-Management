# Expense-Management

Expense management for a small team: upload receipts, have Claude read them, review the details, group expenses into reports, and submit them for approval.

**Stack:** React, TypeScript, Vite and Tailwind; Supabase (Auth, Postgres, Storage, Edge Functions); Claude API. There is no separate backend server.

## How it works

1. A receipt is uploaded to a private Storage bucket and recorded in `receipts`.
2. The user enters the details beside the receipt and saves. This is the default.
   If automatic reading is turned on (`VITE_RECEIPT_READING=on`), the `extract-receipt` Edge Function checks ownership, claims the receipt so it can't be read twice at once, sends the file to Claude, validates the result, and creates an unreviewed expense.
3. The user corrects and confirms the expense. The original AI output stays in `receipts.extracted`.
4. Reviewed expenses are grouped into a report and submitted. An admin approves it or rejects it with a reason.

Permissions are enforced in the database with row-level security, column grants, triggers and functions. The checks in `src/auth/permissions.ts` only decide what the interface shows.

| Path | Contents |
| --- | --- |
| `src/pages`, `src/features`, `src/components` | Pages, feature components, shared UI |
| `src/auth` | Session handling, route guards, UI permission checks |
| `src/data` | All Supabase queries |
| `src/lib` | Money, CSV, validation, formatting |
| `src/config/app.ts` | File types, size limit, currencies |
| `supabase/migrations` | `0001_init.sql` (core schema), `0002_app_support.sql` (additions for the app), `0003`–`0009` (edit protection, bulk adding, report dates, mismatch reasons, report contents, categories and factories, monthly totals) |
| `supabase/functions` | `extract-receipt`, `invite-user`, shared validation |
| `supabase/tests`, `tests` | Database security tests, unit tests |

## Monthly workbook

Admin > Monthly workbook downloads one Excel file for the whole company: a summary by category and factory, approved expenses, expenses not yet approved, and items needing attention. Totals count approved expenses only, by transaction date. Before a file is created, every expense is checked against totals calculated by the database (`monthly_totals`); if they differ, or anything changed in the meantime, no file is created.

## Run locally

You need Node 20.19 or later, Docker, and the [Supabase CLI](https://supabase.com/docs/guides/local-development).

```bash
npm install
supabase start                 # prints the local API URL and anon key
supabase db reset              # applies migrations and fictional seed data
cp .env.example .env.local     # fill in the URL and anon key
cp supabase/functions/.env.example supabase/functions/.env   # add your Anthropic API key
supabase functions serve --env-file supabase/functions/.env  # in a second terminal
npm run dev                    # http://localhost:5173
```

Seed accounts, all with the password `Password123!`: `alex.admin@example.com` (admin), `maria.member@example.com`, `sam.member@example.com`. Local invitation and reset emails appear at http://localhost:54324.

## Test

```bash
npm test             # unit tests
npm run test:db      # database security and workflow tests (needs `supabase start`)
npm run build        # typecheck and production build
```

## Deploy

**Supabase**

1. Create a project, then run `supabase link --project-ref <ref>` and `supabase db push`.
   If `0001_init.sql` was already run by hand in the SQL editor, first run `supabase migration repair --status applied 0001`.
   Never run `seed.sql` in production.
2. Copy `supabase/functions/.env.example` to `supabase/functions/.env`, set the real values (`SITE_URL` is your deployed address), then:
   ```bash
   supabase secrets set --env-file supabase/functions/.env
   supabase functions deploy extract-receipt invite-user
   ```
3. In Authentication settings, turn off new user sign-ups, set the Site URL, and add `https://<your-site>/reset-password` as a redirect URL.
4. Set up custom SMTP. Supabase's built-in email is limited and meant for testing.

**Render (static site):** build command `npm install && npm run build`, publish directory `dist`, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and add a rewrite from `/*` to `/index.html`.

**Or Vercel:** import the repo, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and deploy. `vercel.json` handles routing.

**First admin:** add a user in the Supabase dashboard, then run this in the SQL editor:

```sql
update public.profiles set role = 'admin' where email = 'you@example.com';
```

Invite everyone else from Admin > Team. Roles can only be changed in the SQL editor.

## Settings

| Setting | Where |
| --- | --- |
| Automatic receipt reading | `VITE_RECEIPT_READING` (`off` by default). Turn on only after deploying `extract-receipt` with its API key |
| Claude model | `ANTHROPIC_MODEL` secret (default `claude-sonnet-4-6`) |
| Categories and factories | Admin > Categories & factories. Entries can be renamed or turned off, never deleted |
| Upload limit | `VITE_MAX_UPLOAD_MB` and the bucket's `file_size_limit` (new migration) |

## Good to know

- Every expense has one category and one factory. Expenses from before factories existed show as "Unassigned", and need a factory before their report can be submitted.
- A save or approval is refused if the record changed since it was opened.
- A report can't be submitted with expenses dated outside its period, or with amounts that don't add up and no reason given.
- Run new migrations before deploying the app version that needs them.
- Photos over 5 MB can be stored but not read automatically. PDFs can use the full 10 MB.
- Admins can approve their own reports, so a team with one admin isn't stuck.
- Amounts are stored with two decimal places, and currencies are never converted.