# IntakeFlow

Client intake, needs assessments, program enrollment and waitlists for a social services organization.

Built with Next.js 16 (App Router), Clerk for sign-in, and Convex for the database and backend functions.

## Roles

- **Admin**: everything, plus managing users and the audit log.
- **Program Manager**: programs, slots, staff assignments, and all client and intake records.
- **Intake Worker**: client records, intake forms, applications, enrollments and waitlists.
- **Client User**: their own linked client record's applications, enrollments and waitlist entries (without staff notes or scores), and the list of open programs.

Anyone can create a sign-in, but new accounts start as an inactive Client User and see a "Waiting for access" screen. An Admin activates them on the Users page, sets their role, and for Client Users links them to a client record.

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in your dev Convex and Clerk values
npx convex dev               # pushes functions and keeps them in sync
npm run dev
```

## Production setup

1. **Clerk:** create a production instance on your own domain, add a JWT template named `convex`, and copy its issuer URL.
2. **Convex:** create a production deployment, then:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://clerk.<your-domain> --prod
   npx convex env set OPENROUTER_API_KEY ... --prod
   npx convex env set OPENROUTER_MODEL nvidia/nemotron-3-super-120b-a12b:free --prod   # optional
   npx convex deploy
   ```
3. **Vercel:** set the variables in `.env.example` for Production, pointing at the production Convex URL and the `pk_live_`/`sk_live_` Clerk keys.
4. **First admin:** sign in once on the live site, then activate yourself from the CLI:
   ```bash
   npx convex run users:activateAdmin '{"email":"you@example.org"}' --prod
   ```
   After that, manage everyone else from the app.

`convex/seed.ts` is an internal mutation with demo data for development only; don't run it against production.
