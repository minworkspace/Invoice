# Hostinger PDF archive cutover

Confirm the production branch and suspend automatic deployment before merging. Prepare the candidate with [the build-only instructions](../README.md#production-deployment-flow) and retain the manual fallback before scheduling the cutover. Use a build environment that matches the target Linux architecture and Node.js runtime. Keep the release in maintenance with older workers stopped until archive verification and smoke tests pass.

## Back up and verify

1. Freeze all document and settings writes. Capture a coordinated backup of MySQL and the complete `STORAGE_ROOT`. Include any legacy files in the previous release's `public/uploads` and `public/generated-pdfs`. Copy those files to the same relative locations in the persistent root if needed. Resolve conflicting copies to the actual issued bytes before capturing the baseline.
2. Rehearse the cutover and restore on isolated copies. Run the preflight from a source checkout with the release dependencies installed and its Prisma Client generated. Set the intended `DATABASE_URL` and an absolute persistent `STORAGE_ROOT` outside the release. Use an operator-only directory outside the checkout for the manifest.

   ```sh
   yarn pdf:preflight capture /absolute/private/legacy-baseline.json
   ```

   A passing preflight checks every referenced PDF for a readable file, PDF header and trailer, size, and SHA-256 fingerprint. On a versioned database it also checks the current PDF pointers against the archive. Console output contains counts. The private manifest includes internal document IDs and per-file results. The command returns a failure for a missing, unreadable, or invalid file, a pointer mismatch, or an unfinished migration. Recover the exact original files and capture to a new manifest path. Keep maintenance in place if originals are unavailable and obtain an explicit decision on the affected records.

3. Verify preservation beyond the PDF manifest. Record table counts and compare existing rows by primary key, including company and customer settings, logo and chop references, users, document relationships, payments, and number sequences. Make a private SHA-256 inventory of the full storage tree and any old release files used by the app. Verify the database dump and all files on restored copies. Resolve same-path conflicts before copying. Keep the retained `.next-static-builds` cache in the full backup and account for cache changes separately when comparing business files.
4. Verify each existing logo and chop reference against its stored image bytes and the candidate URL on isolated copies. Check historic flat upload directories and older filename conventions. Confirm the image is served and embedded in a fresh synthetic PDF where applicable. Keep maintenance active if a referenced asset is missing, routed to the wrong bytes, or returns an error. Recover the original image or prepare an explicitly approved, checksum-verified path correction. The PDF preflight alone does not cover image URLs or unreferenced uploads.

## Migrate and release

With the old workers stopped and the coordinated backups verified, use the frozen baseline for all three commands. Run each command only after the previous one succeeds.

```sh
yarn pdf:preflight verify /absolute/private/legacy-baseline.json
yarn prisma migrate deploy
yarn pdf:preflight verify /absolute/private/legacy-baseline.json --require-archive
```

The last check requires the versioned schema and an exact match for every baseline version. Run it before issuing additional versions. Keep all PDF storage behind the app, block direct legacy PDF paths at the origin and edge, and purge cached public PDF URLs. Start the reviewed artifact with `yarn start`. In an approved synthetic tenant verify private access, archived and new version downloads, mobile invoice actions, payment filters, and ordinary repeated navigation before reopening traffic. Compare legacy auto-generated receipts with payment evidence before treating settlement reports as authoritative.

Before lifting maintenance, require zero unexpected changes in existing rows and business file fingerprints. Expected schema and row changes are the issued PDF archive and version pointers. Confirm the same absolute `STORAGE_ROOT` is readable and writable across both the candidate and fallback releases. After versioned writes begin, switch only the application when using the fallback. Restoring a pre-cutover database and storage pair discards later writes and files unless they are reconciled first.

## Roll back

- **Before migration.** Keep PDF delivery blocked at public paths. Resume the previous release only after confirming the schema and storage are still at the pre-cutover state.
- **If migration stops partway.** Keep maintenance active. Record the failed migration status and preserve the failed database and storage for diagnosis. MySQL can retain DDL from earlier statements. A bare retry does not recover this state. Before reopening writes, restore the matching database and storage backup into isolated replacement locations, verify the legacy manifest without `--require-archive`, confirm schema and migration history match the pre-cutover database, then select the correct recovery target with operator approval. A forward repair is also possible after explicitly reconciling each completed migration step and validating the archive manifest.
- **After the archive migration.** Use a version-capable app with the upgraded database and storage. A pre-version writer can overwrite or delete archived bytes. Any restore to a pre-cutover snapshot requires approval and reconciliation of post-cutover records and PDFs.

### Manual app fallback after the archive migration

Use `c1b5a56792b0db6af192fe9651f454e4f0278795` as the version-capable fallback base. Its original image filter rejects some managed legacy filenames, including names with spaces. If the inventory contains such names, pin a fallback revision that includes the reviewed image compatibility fix and verify it before cutover. The fallback base predates `build:artifact`. Run this build-only sequence from a fresh checkout of the chosen fallback revision.

```bash
corepack enable
export YARN_NODE_LINKER=node-modules
yarn install --immutable
yarn prisma generate
yarn next build
node scripts/prepare-standalone-deploy.mjs
```

Retain the complete `.next/standalone` directory, including hidden files and static assets. Record its source revision and checksum with the packaged artifact. Rehearse the host's manual release switch with this artifact before relying on it in production. Keep the fallback available outside the host's deployment history.

1. Keep maintenance active, stop the candidate workers, and preserve the current database and storage together. From the reviewed source checkout, run `yarn pdf:preflight capture /absolute/private/post-cutover.json` against that upgraded database and storage. The fresh manifest includes versions issued since the original cutover baseline.
2. Extract the fallback into a separate release directory. Point the app launcher at that standalone directory and run `yarn start` with the existing runtime configuration, including the upgraded `DATABASE_URL` and the same `STORAGE_ROOT`. Keep automatic builds and migrations disabled, and confirm the active revision before testing.
3. Verify the fresh manifest with `yarn pdf:preflight verify /absolute/private/post-cutover.json --require-archive` from the reviewed source checkout against that same database and storage. Require zero differences. Sign in and download an original and a newer pinned PDF version. Confirm the bytes match the captured fingerprints, that direct legacy PDF paths remain blocked, and that existing logo and chop URLs still serve their original bytes.
4. Reopen traffic only after the verification and smoke tests pass. If the fallback cannot be activated or verified, keep maintenance active and fix forward.

### hPanel Instant Rollback

The hPanel check is pending until a separate managed Hostinger Node.js plan is available. Rehearse it there with a temporary domain, its own database and persistent storage, and synthetic data. After the archive migration passes, deploy the version-capable fallback first, then the candidate. Issue Version 2 and use **Deployments → Roll back** to select the recorded fallback. Verify the active revision and compare both pinned PDFs on the same upgraded database and storage. Use the independently rehearsed manual switch while hPanel Instant Rollback remains pending. Treat database and storage recovery as separate operations.
