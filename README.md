# Velora website

Corporate website, forms and admin area. Next.js, TypeScript, Tailwind CSS, PostgreSQL and Drizzle.

## Run it on your computer

```
npm install
npm run setup
npm run dev
```

Open http://localhost:3100. The admin area is at http://localhost:3100/admin.

`npm run setup` creates `.env.local` with random secrets, prepares the database and adds the starting content. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from that file. You will be asked for a new password. Running setup again never overwrites existing content.

Without `DATABASE_URL`, data is kept in an embedded PostgreSQL in `.data/pg`. Only one program can use it at a time, so stop the website before running `setup`, `backup` or `retention`.

## Go live

1. Create a PostgreSQL database, S3-compatible private storage and an SMTP account.
2. Set the values in `.env.example` on your host. Use your real `https://` address for `SITE_URL`.
3. Run `npm run setup` once with those values, then `npm run build` and `npm start`. See [CONNECT.md](CONNECT.md) for each account to connect.
4. In the admin area, complete the "Before you launch" list.
5. Run `npm run retention` once a day.
6. Point an uptime monitor at `/api/health`, and set `ERROR_WEBHOOK_URL` for error alerts.
7. Switch on daily backups at your database provider. `npm run backup` covers the embedded database only.

Local storage and the embedded database do not work on Vercel, because its disk is temporary. Vercel also limits uploads to 4.5 MB by default, below the 5 MB this site allows.

Behind your own proxy, make sure it sets `X-Real-IP` itself. Rate limits rely on it.

## Still to confirm before launch

- **Technology partners** (Keka, Tranzact, Akamai, HP) are saved unpublished. Publish each one in the admin area only after the partnership and logo use are confirmed.
- **Client logos** and the **number of companies worked with** are hidden until they are filled in (Client logos, and Settings).
- **Three sample jobs** are drafts. Edit one and set its status to Open to list it.
- **Photos** in `public/photos` are free Adobe Stock pictures, not the real team. Replace the Careers photos in the admin area under Career page photos.
- **Ventures** (ZippSalon, StayBuddy, TutorConnect) appear only under About us, on purpose. `/products` redirects to Velora One until they are live.
- **Legal pages** are drafts and need a lawyer's review.

## Checks

```
npm run typecheck
npm test
npm run check:site
```

## Where things are

| Path | What |
| --- | --- |
| `src/content` | Starting content, copied to the database by setup |
| `src/lib/admin-config.ts` | Admin modules, fields and permissions |
| `src/lib/form-defs.ts` | All public forms and their rules |
| `src/components/blocks.tsx` | Page sections |
| `src/db/schema.ts` | Database tables. After a change: `npm run db:generate`, then `npm run setup` |
| `brand` | Original logo and the script that makes web versions |
