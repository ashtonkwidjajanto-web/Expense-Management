# Expense Management

Done: database and security (step 1), sign-in, password reset and roles (step 2).

## Database
1. Create a Supabase project, then run `supabase/migrations/0001_init.sql` once in its SQL editor.
2. In Auth settings, turn off new sign-ups.
3. In Auth > URL Configuration, set the Site URL to your app's address and add `<address>/update-password` to the redirect URLs.
4. Invite yourself under Authentication > Users, then run:

       update profiles set role = 'admin'
       where id = (select id from auth.users where email = 'you@example.com');

## Run locally
Copy `.env.example` to `.env`, fill in both values, then `npm install` and `npm run dev`.

## Render (Static Site)
Build command `npm install && npm run build`, publish directory `dist`, add both `VITE_` variables,
and add a rewrite from `/*` to `/index.html`.

The `VITE_` values are public by design. Never add the service role key or Anthropic key to them.
