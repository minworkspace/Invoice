# Hostinger PDF archive cutover

Confirm the production branch and suspend automatic deployment before merging. Prepare the candidate with [the build-only instructions](../README.md#production-deployment-flow) and retain the manual fallback before scheduling the cutover. Use a build environment that matches the target Linux architecture and Node.js runtime. Keep the release in maintenance with older workers stopped until archive verification and smoke tests pass.

## Back up and verify

1. Freeze all document and settings writes. Capture a coordinated backup of MySQL and the complete `STORAGE_ROOT`. Include any legacy files in the previous release's `public/uploads` and `public/generated-pdfs`. Copy those files to the same relative locations in the persistent root if needed. Resolve conflicting copies to the actual issued bytes before capturing the baseline.
2. Rehearse the cutover and restore on isolated copies. Run the preflight from a source checkout with the release dependencies installed and its Prisma Client generated. Set the intended `DATABASE_URL` and an absolute persistent `STORAGE_ROOT` outside the release. Use an operator-only directory outside the checkout for the manifest.

   ```sh
   yarn pdf:preflight capture /absolute/private/legacy-baseline.json
   ```

   A passing preflight checks every readable PDF's header, trailer, size, and SHA-256 fingerprint. Format 2 baselines record the exact stored path and issue date for each version. Recapture a format 1 baseline from the verified backup before applying this release. Preflight checks the current pointers against the archive and rejects duplicate references, unexpected absences, unreadable or invalid files, and incomplete migrations. Console output contains counts. Keep detailed inventories private.

3. Verify preservation beyond the PDF manifest. Record table counts and compare existing rows by primary key, including company and customer settings, logo and chop references, users, document relationships, payments, and number sequences. Make a private SHA-256 inventory of the full storage tree and any old release files used by the app. Verify the database dump and all files on restored copies. Resolve same-path conflicts before copying. Keep the retained `.next-static-builds` cache in the full backup and account for cache changes separately when comparing business files.
4. Verify each existing logo and chop reference against its stored image bytes and the candidate URL on isolated copies. Check historic flat upload directories and older filename conventions. Confirm the image is served and embedded in a fresh synthetic PDF where applicable. Keep maintenance active if a referenced asset is missing, routed to the wrong bytes, or returns an error. Recover the original image or prepare an explicitly approved, checksum-verified path correction. The PDF preflight alone does not cover image URLs or unreferenced uploads.

### Explicit approval for missing legacy originals

Recover original bytes if available. For originals confirmed absent from the matched backup and historical search, get owner approval for the exact affected records before considering production. A strict capture writes a private diagnostic inventory and exits with an error on missing files. Use that inventory to review the missing Version 1 entries against the paired backup. Do not approve an unreadable file, invalid PDF, broken symlink, changed reference, or a missing version issued by the versioned app.

Create a separate owner-readable JSON file outside the repository, build directory, and persistent upload tree. The approval format is `{"format":1,"entries":[...]}`. Each entry contains `companyId`, `documentType`, `documentId`, `version` (always `1`), `pdfKey` (the exact stored value), and `issuedAt` (the recorded UTC ISO timestamp or `null`). Do not commit, upload to a public directory, or include the approval in an artifact. Preserve the reviewed bytes and record the SHA-256 separately. Set `INVOICE_PDF_MISSING_APPROVAL` to its absolute path and `INVOICE_PDF_MISSING_APPROVAL_SHA256` to that reviewed digest in the operator environment and in any app allowed to issue PDFs during the cutover or rollback.

Capture a new baseline with those settings and record its reviewed digest in `INVOICE_PDF_BASELINE_SHA256` for verification. Require zero new gaps, zero unused approvals, zero duplicates, and no reference or byte drift. Use the same approval and pinned baseline across the migration. If a file unexpectedly appears at an approved path, stop, validate its provenance, and obtain an updated approval and baseline before serving it as an original.

The archive migration retains the original Version 1 path and historical issue date. The app shows **Original PDF unavailable** and withholds its download. For an approved and still-absent original, an authorized user can issue a replacement one document at a time from its current saved details. The new version has a separate issuance timestamp and a visible replacement footer. Existing document dates, payments, numbering, and original archive entries are retained. Receipt issuance still requires a recorded payment.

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

When missing-original approval is enabled, use a fallback that also includes the reviewed replacement policy and receives the same pinned approval. A previously built version-aware release can read newer files, but it must stay out of service for writes because it can issue an unlabeled replacement. Retain the separate operator tools for preflight and migration.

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
   Record the fresh reviewed baseline digest before verifying it with missing-original approval enabled.
2. Extract the fallback into a separate release directory. Point the app launcher at that standalone directory and run `yarn start` with the existing runtime configuration, including the upgraded `DATABASE_URL` and the same `STORAGE_ROOT`. Give the app user write access to the extracted `.next/static` directory and `STORAGE_ROOT/.next-static-builds`. Startup copies retained browser assets between these directories, and a read-only release can fail at this step. Keep automatic builds and migrations disabled, and confirm the active revision before testing.
3. Verify the fresh manifest with `yarn pdf:preflight verify /absolute/private/post-cutover.json --require-archive` from the reviewed source checkout against that same database and storage. Require zero differences. Sign in and download an original and a newer pinned PDF version. Confirm the bytes match the captured fingerprints, that direct legacy PDF paths remain blocked, and that existing logo and chop URLs still serve their original bytes.
4. Reopen traffic only after the verification and smoke tests pass. If the fallback cannot be activated or verified, keep maintenance active and fix forward.

### hPanel Instant Rollback

The hPanel check is pending until a separate managed Hostinger Node.js plan is available. Rehearse it there with a temporary domain, its own database and persistent storage, and synthetic data. After the archive migration passes, deploy the version-capable fallback first, then the candidate. Issue Version 2 and use **Deployments → Roll back** to select the recorded fallback. Verify the active revision and compare both pinned PDFs on the same upgraded database and storage. Use the independently rehearsed manual switch while hPanel Instant Rollback remains pending. Treat database and storage recovery as separate operations.
