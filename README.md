# Invoice App MVP

Custom multi-company invoice, quotation, and receipt generator built with Next.js App Router, TypeScript, Tailwind CSS, Prisma, MySQL, and Yarn.

## What Is Included

- Multi-user email/password login with an HTTP-only session cookie.
- Company-scoped tenancy using `companyId` on business records.
- Company settings for document prefixes, starting numbers, padding, default notes, payment info, and remarks.
- Safe document numbering through `DocumentNumberSequence`.
- Database-level unique constraints for company document numbers:
  - `companyId + invoiceNumber`
  - `companyId + quotationNumber`
  - `companyId + receiptNumber`
- Quotation to invoice conversion.
- Invoice to receipt generation with duplicate receipt prevention.
- Editable invoices and quotations after creation.
- PDF metadata: `pdfUrl`, `pdfGeneratedAt`, and `pdfNeedsRegeneration`.
- PDFs stored privately and served through authenticated document routes.
- Lightweight storage abstraction in `lib/storage` with a local provider for uploads and generated PDFs.
- WhatsApp send modal with editable number, prefilled message, `wa.me` link, and send log.
- Search/filter pages for invoices, quotations, receipts, and customers.
- Customer document history page.
- Dashboard metrics and recent documents.
- Super admin overview under `/admin` for tenant, user, document, activity, storage, and health summaries.
- Selectable document templates: `classic` and `clean`.

## Setup

1. Install dependencies:

```bash
yarn install
```

2. Install and start MySQL locally.

With Homebrew:

```bash
brew install mysql
brew services start mysql
```

Or with Docker:

```bash
docker run --name invoice-mysql -e MYSQL_ROOT_PASSWORD=password -e MYSQL_DATABASE=invoice_app -p 3306:3306 -d mysql:8
```

3. Create the local database if you are using Homebrew MySQL:

```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS invoice_app CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

If your local root user has no password, use:

```bash
mysql -u root -e "CREATE DATABASE IF NOT EXISTS invoice_app CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

4. Create your environment file:

```bash
cp .env.example .env
```

5. Update `.env` with your MySQL connection.

Prisma is configured for MySQL in `prisma/schema.prisma`:

```prisma
datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL")
}
```

The required URL format is:

```text
mysql://USER:PASSWORD@HOST:PORT/DATABASE
```

Example for the Docker command above:

```env
DATABASE_URL="mysql://root:password@127.0.0.1:3306/invoice_app"
AUTH_SECRET="replace-with-a-long-random-secret"
NEXT_PUBLIC_APP_URL="http://localhost:3000"
SUPER_ADMIN_EMAIL="owner@example.com"
SUPER_ADMIN_PASSWORD="change-this-password"
SUPER_ADMIN_NAME="System Owner"
BOOTSTRAP_SUPER_ADMIN_TOKEN="replace-with-a-long-random-bootstrap-token"
SEED_DEMO_DATA="true"
```

If your local MySQL root user has no password, use:

```env
DATABASE_URL="mysql://root@127.0.0.1:3306/invoice_app"
```

Next.js and Prisma both read `.env` from the project root. Restart `yarn dev` after changing `.env`.

6. Generate Prisma Client:

```bash
yarn prisma generate
```

7. Run the migration:

```bash
yarn prisma migrate dev
```

8. Seed the super admin and local demo data:

```bash
yarn seed
```

9. Start development:

```bash
yarn dev
```

Open `http://localhost:3000`.

10. Run the database health check whenever you want a quick Prisma + MySQL diagnostic:

```bash
yarn db:health
curl http://localhost:3000/api/health/db
```

If login/register shows a database setup message, check:

- `.env` exists in the project root.
- `DATABASE_URL` starts with `mysql://` or `mysqls://`.
- MySQL is running on the host and port in `DATABASE_URL`.
- The `invoice_app` database exists.
- `yarn prisma migrate dev` has completed.

Demo login after seeding with `SEED_DEMO_DATA="true"`:

```text
Email: demo@example.com
Password: password123
```

`yarn seed` always creates or updates the Super Admin from `SUPER_ADMIN_*` variables. Demo company data is only created when `SEED_DEMO_DATA="true"`. Super admin pages are available at `/admin`; normal company users are redirected away from those routes.

## Useful Commands

```bash
yarn install
yarn dev
yarn build
yarn start
yarn db:health
yarn prisma generate
yarn prisma migrate dev
yarn prisma migrate deploy
yarn seed
```

## Docker MySQL Commands

Create the MySQL 8 container:

```bash
docker run --name invoice-mysql -e MYSQL_ROOT_PASSWORD=password -e MYSQL_DATABASE=invoice_app -p 3306:3306 -d mysql:8
```

Check the container:

```bash
docker ps -a
docker logs invoice-mysql
docker exec invoice-mysql mysql -uroot -ppassword -e "SHOW DATABASES;"
docker exec invoice-mysql mysql -uroot -ppassword -D invoice_app -e "SHOW TABLES;"
```

Full local recovery flow with demo data enabled:

```bash
yarn db:health
yarn prisma migrate dev --name init
SEED_DEMO_DATA=true yarn seed
```

## PDF Handling

PDFs are generated with `pdfkit` in Node.js and saved to:

```text
STORAGE_ROOT/private-pdfs/company-{companyId}/issued/{invoice|quotation|receipt}/{documentId}
```

The live preview uses the editable document. **Issue PDF** saves an immutable copy. **Issue new PDF version** creates a new file with a separate version number. Edits leave every issued file intact. Use **Issued versions** on the document detail page to open or download an exact version, including after cancellation.

The PDF renderer is centralized in `lib/pdf.ts` so invoice, quotation, and receipt templates can diverge later without changing the data model.

Template keys are stored on each document (`templateKey`) and company defaults live in Company Settings. Each issued PDF captures the values, template and images used at issuance. Historical links include `?version=N`. The unversioned route serves the latest eligible issue for compatibility.

The version migration registers previously stored PDFs as version 1 at their existing paths and keeps their stored generation dates. It cannot recover files already missing or overwritten by an older release. Hard deletion is blocked for documents with an issued PDF, invoices with an issued linked receipt, and companies with issued PDFs. Cancel a document or disable a company to retain its records.

For rollout, back up MySQL and the complete storage root together, including any legacy PDF folders. Stop older application workers before applying the version migration so they cannot replace legacy files. Use a version-capable build for rollbacks against the upgraded database and storage. Keep legacy file locations accessible to authenticated downloads. Remove proxy or CDN rules that serve the storage folders directly and purge cached public PDF URLs.

## Document amounts and dates

Record the amount actually received on a sent or confirmed invoice before generating a receipt. A partial receipt leaves the unpaid balance outstanding. Invoices with a linked receipt take their recorded payment from that receipt. Paid status follows the amount received, including the refundable deposit in the amount due.

Line quantities and prices are rounded to two decimal places before multiplication. Each line is rounded to cents before summing, including in the live preview. Existing totals are kept until a document is edited.

Document date inputs, displays and filters follow the server's local calendar. Keep the application server timezone consistent between releases because existing records store date-times.

## Local Storage

All file operations should go through `lib/storage`:

```ts
saveFile()
deleteFile()
getFileUrl()
getStorageUsage()
```

The current provider is `LocalStorageProvider`. With the development defaults, logos/chops live under `public/uploads` and new PDFs under `.invoice-storage/private-pdfs`. In production the absolute `STORAGE_ROOT` directory stays outside the release. Company logo and chop URLs remain public. PDF preview and downloads resolve through the tenant-checked API and send `Cache-Control: private, no-store`.

Company assets are stored as file paths/URLs only. MySQL does not store base64 images or PDF blobs. Logo/chop uploads are limited to 2MB and validated by MIME type plus basic file signatures. PNG and JPEG are supported so the same asset can be embedded reliably in generated PDFs.

## Hostinger Node.js Notes

- Use Node.js 20 LTS or newer if your Hostinger plan offers it. The app declares `node >=20.11.0` in `package.json`.
- `.nvmrc` and `.node-version` are included with `20.11.0` so hosts that read version files pick a compatible runtime.
- Confirm that your exact Hostinger product has Node.js app support. Hostinger's public support docs route Node.js apps to VPS/CloudPanel-style hosting when standard Web/Cloud hosting does not provide root access.
- This app uses `output: "standalone"` in `next.config.ts`. From the source repo root, `yarn start` runs `node .next/standalone/server.js`. Inside the generated `.next/standalone` deploy folder, the post-build script rewrites the copied start script to `node server.js`, because that folder already contains `server.js` at its root.
- It avoids Vercel-only storage and serverless-only assumptions.
- Set the Hostinger Node.js app startup command to `yarn start`.
- Set `NEXT_PUBLIC_APP_URL` to your production URL so WhatsApp messages include correct links.
- Set `STORAGE_ROOT` to an absolute writable directory outside the deployed application folder. The app auto-creates nested upload/PDF folders and copies any surviving legacy files from `public/uploads` on startup without overwriting persistent files.
- Back up both MySQL and `STORAGE_ROOT`. The database contains document metadata, while generated PDFs, logos, and chops live on disk. A database backup alone does not contain uploaded assets.
- Do not run `yarn seed` automatically in production. Use it manually only when you intentionally want to create or update the Super Admin. Keep `SEED_DEMO_DATA=false` in production.
- Future storage migration path: implement `S3StorageProvider` or `CloudflareR2StorageProvider` behind `lib/storage` without changing invoice/PDF/logo business logic.

### Production Environment Variables

Configure these in Hostinger, not in git:

```env
DATABASE_URL="mysql://USER:PASSWORD@HOST:3306/DATABASE"
AUTH_SECRET="a-long-random-production-secret"
NEXT_PUBLIC_APP_URL="https://your-domain.com"
STORAGE_ROOT="/home/USER/invoice-app-storage"
```

`STORAGE_ROOT` must not be inside the Git checkout, `.next`, `public`, or the Hostinger release directory. Use a directory owned by the hosting account that remains in place between deployments. It is required at production startup; the app deliberately refuses to start without it rather than risk writing customer assets into a disposable release directory.

Admin bootstrap and optional seed variables:

```env
SUPER_ADMIN_EMAIL="owner@example.com"
SUPER_ADMIN_PASSWORD="replace-with-a-strong-password"
SUPER_ADMIN_NAME="System Owner"
BOOTSTRAP_SUPER_ADMIN_TOKEN="replace-with-a-long-random-bootstrap-token"
SEED_DEMO_DATA="false"
```

### Production Super Admin Bootstrap

Hostinger SSH may not expose `node`, `npm`, or `yarn` in the same way as the build environment. To avoid needing `prisma db seed` in production, the app provides a guarded one-time bootstrap endpoint:

```text
POST /api/bootstrap-super-admin
```

Before calling it, configure these Hostinger environment variables:

```env
SUPER_ADMIN_EMAIL="owner@example.com"
SUPER_ADMIN_PASSWORD="replace-with-a-strong-password"
SUPER_ADMIN_NAME="System Owner"
BOOTSTRAP_SUPER_ADMIN_TOKEN="replace-with-a-long-random-bootstrap-token"
SEED_DEMO_DATA="false"
```

Then call the endpoint from your local machine:

```bash
curl -X POST "https://your-domain.com/api/bootstrap-super-admin" \
  -H "x-bootstrap-token: replace-with-a-long-random-bootstrap-token"
```

The route checks whether any `SUPER_ADMIN` already exists. If one exists, it returns success and does not create a duplicate. If none exists and the token is valid, it creates the System Administration company and the first `SUPER_ADMIN` using the `SUPER_ADMIN_*` variables.

After the first successful bootstrap, remove `BOOTSTRAP_SUPER_ADMIN_TOKEN` from Hostinger or rotate it to a new unused value. The route is still protected by the token and will not create duplicates when a Super Admin already exists.

If you can run Yarn normally and prefer the seed script, create or update only the Super Admin in production by keeping `SEED_DEMO_DATA=false` and running:

```bash
SEED_DEMO_DATA=false yarn seed
```

Generate a strong `AUTH_SECRET` locally with:

```bash
openssl rand -base64 32
```

### Production Deployment Flow

After uploading the repository to Hostinger and configuring environment variables:

```bash
corepack enable
yarn install --immutable
yarn run build
yarn start
```

Hostinger only needs `yarn run build` as the build command. The build script now runs these steps in order:

- `node scripts/print-database-target.mjs`
- `prisma generate`
- `prisma migrate deploy`
- `next build`
- `node scripts/prepare-standalone-deploy.mjs`

The database target check prints whether `DATABASE_URL` exists, where it was read from, plus the parsed host, port, database name, and username. It never prints the password. If `prisma migrate deploy` fails, the build fails immediately, which keeps deployment errors explicit instead of shipping a half-ready app. Do not use `yarn prisma migrate dev` in production.

If the build log says the database host is `localhost` or `127.0.0.1`, confirm that Hostinger lists `localhost` as the MySQL host for that exact database. Some Hostinger environments use `localhost`; others provide a separate MySQL hostname. The production `DATABASE_URL` should always use the host shown in Hostinger for the selected database.

### Standalone Output Contents

After `yarn build`, the deployable Hostinger folder is `.next/standalone`.

The post-build deploy prep now makes sure this folder includes:

- `server.js`
- `package.json`
- `node_modules`
- `node_modules/prisma`
- `node_modules/@prisma`
- `public`
- `tmp`
- `scripts/prepare-storage.mjs`
- `scripts/prepare-static-assets.mjs`
- `scripts/storage-root.mjs`
- `prisma/schema.prisma`
- `prisma/migrations`
- `.next/static`

The deploy prep verifies that every file from `.next/static` was copied into
`.next/standalone/.next/static`. A missing or incomplete static bundle now fails the build instead of
publishing an app whose authenticated pages return chunk `404` errors.

It also removes copied env files from the standalone output, so `.env` and `.env.example` are not shipped as deployment artifacts.

The `package.json` copied into `.next/standalone` is adjusted for Hostinger's runtime root:

```json
"start": "node server.js"
```

If Hostinger runs `yarn start` from the standalone folder, this avoids a startup crash from looking for `.next/standalone/server.js` inside an already-standalone deployment directory.

The generated `server.js` also includes a small runtime Node version check. If Hostinger is using an older runtime, the app logs:

```text
Invoice App requires Node.js >= 20.11.0.
```

When that appears, change the Hostinger Node.js runtime/version setting to Node 20 LTS or newer, then rebuild and restart. Next.js 15 relies on modern Web APIs such as `Request`, so older Node runtimes can produce a 503 before the app can render any page.

If a browser tab was left open during a deployment, it can briefly reference JavaScript chunks from
the previous build. Page and RSC responses are sent with `no-store`, and the root page includes a
single guarded cache-busting reload for missing Next.js chunks. If a browser still shows old chunk
`404` errors after deployment, close that tab or clear the site's cached website data once, then open
the login page again.

### Running Prisma Migrations On Hostinger

At application startup, `scripts/prepare-storage.mjs` verifies that persistent storage is writable and creates its required folders before `server.js` starts. `scripts/prepare-static-assets.mjs` also retains the current and two previous hashed Next.js static bundles under `STORAGE_ROOT/.next-static-builds`. This keeps tabs opened before a deployment functional after the release changes. If storage or static assets cannot be prepared, startup fails clearly rather than serving a partial deployment.

If you deploy from the standalone output folder, the normal Hostinger deployment path is:

```bash
yarn run build
```

because the build script already runs Prisma generate and Prisma migrate deploy before preparing `.next/standalone`.

If you ever need to run Prisma manually from the deployed standalone app directory, run the commands from inside the folder that contains `server.js` and `package.json`.

Example production flow inside the deployed folder:

```bash
yarn install
yarn prisma generate
yarn prisma migrate deploy
yarn start
```

`yarn prisma migrate deploy` needs the deployed `prisma/schema.prisma` and `prisma/migrations`, so those are copied into `.next/standalone/prisma` during `yarn build`.

### Production MySQL Notes

- Create a production MySQL database and user in Hostinger.
- Grant only the privileges needed for this app database.
- Use the Hostinger MySQL host, port, database name, username, and password in `DATABASE_URL`.
- URL-encode special characters in the database password. For example, `#` becomes `%23`, `@` becomes `%40`, `%` becomes `%25`, `/` becomes `%2F`, `?` becomes `%3F`, and `&` becomes `%26`.
- If Prisma reports `P1000`, the app reached MySQL but MySQL rejected the username/password for that host. Re-enter the database password in Hostinger and update `DATABASE_URL` with the exact encoded password.
- Keep regular MySQL backups before and after deployments that run migrations.
- `prisma migrate deploy` only applies committed migrations and does not run the demo seed or reset the database. Review new migration SQL before deployment and keep a current backup; application code cannot protect against an intentionally destructive future migration or a hosting-level database deletion.

### Persistent Storage Migration

Before the first deployment containing persistent storage support:

1. Create a writable directory outside the application deployment, for example `/home/USER/invoice-app-storage`. Replace `USER` with the real Hostinger account home path; do not enter the example literally.
2. Set that exact absolute path as `STORAGE_ROOT` in Hostinger. Startup performs a write test and fails clearly if the directory is not persistent or writable.
3. If the current release still contains `public/uploads` or `public/generated-pdfs`, copy those folders into `STORAGE_ROOT` before removing the old release. The startup script also performs this copy automatically when the legacy folders are visible to the new process.
4. Back up `STORAGE_ROOT` together with MySQL after confirming logos, chops, and existing PDFs load.

Files already deleted by an earlier deployment cannot be reconstructed from their database URL. Restore them from a Hostinger backup or re-upload the company logo/chop and regenerate affected PDFs.

### GitHub Safety

The repository intentionally ignores:

- `.env` and local env variants
- `node_modules`
- `.next`
- `public/uploads`
- `public/generated-pdfs`

Only `.gitkeep` placeholders for runtime folders should be committed. Generated PDFs, uploaded logos, uploaded chops, and local database credentials should never be committed.

## Reference PDF

The invoice preview and generated invoice PDF are based on the provided `INVOICE 38318.pdf` reference: large title, top-right UPR mark, FROM/TO/document metadata, dark Description/Price table header, light table body, remarks below the table, and payment/important notes near the page footer.
