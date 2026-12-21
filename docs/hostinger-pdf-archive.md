# Hostinger PDF archive cutover

Keep the release in maintenance until archive verification and smoke tests pass. Confirm the production branch and suspend automatic deployment before merging. Stage the reviewed SHA as a Hostinger-compatible standalone artifact using `yarn install --immutable` and `yarn build:artifact`. The artifact command does not run database migrations. Keep older workers stopped while database and storage changes are in progress.

## Back up and verify

1. Freeze all document and settings writes. Capture a coordinated backup of MySQL and the complete `STORAGE_ROOT`. Include any legacy files in the previous release's `public/uploads` and `public/generated-pdfs`. Copy those files to the same relative locations in the persistent root if needed. Resolve conflicting copies to the actual issued bytes before capturing the baseline.
2. Rehearse the cutover and restore on isolated copies. Run the preflight from a source checkout with the release dependencies installed and its Prisma Client generated. Set the intended `DATABASE_URL` and an absolute persistent `STORAGE_ROOT` outside the release. Use an operator-only directory outside the checkout for the manifest.

   ```sh
   yarn pdf:preflight capture /absolute/private/legacy-baseline.json
   ```

   A passing preflight checks every referenced PDF for a readable file, PDF header and trailer, size, and SHA-256 fingerprint. On a versioned database it also checks the current PDF pointers against the archive. Console output contains counts. The private manifest includes internal document IDs and per-file results. The command returns a failure for a missing, unreadable, or invalid file, a pointer mismatch, or an unfinished migration. Recover the exact original files and capture to a new manifest path. Keep maintenance in place if originals are unavailable and obtain an explicit decision on the affected records.

## Migrate and release

With the old workers stopped and the coordinated backups verified, use the frozen baseline for all three commands. Run each command only after the previous one succeeds.

```sh
yarn pdf:preflight verify /absolute/private/legacy-baseline.json
yarn prisma migrate deploy
yarn pdf:preflight verify /absolute/private/legacy-baseline.json --require-archive
```

The last check requires the versioned schema and an exact match for every baseline version. Run it before issuing additional versions. Keep all PDF storage behind the app, block direct legacy PDF paths at the origin and edge, and purge cached public PDF URLs. Start the reviewed artifact with `yarn start`. In an approved synthetic tenant verify private access, archived and new version downloads, mobile invoice actions, payment filters, and ordinary repeated navigation before reopening traffic. Compare legacy auto-generated receipts with payment evidence before treating settlement reports as authoritative.

## Roll back

- **Before migration.** Keep PDF delivery blocked at public paths. Resume the previous release only after confirming the schema and storage are still at the pre-cutover state.
- **If migration stops partway.** Keep maintenance active. Record the failed migration status and preserve the failed database and storage for diagnosis. MySQL can retain DDL from earlier statements. A bare retry does not recover this state. Before reopening writes, restore the matching database and storage backup into isolated replacement locations, verify the legacy manifest without `--require-archive`, confirm schema and migration history match the pre-cutover database, then select the correct recovery target with operator approval. A forward repair is also possible after explicitly reconciling each completed migration step and validating the archive manifest.
- **After versioned writes.** Keep the upgraded database and storage together. Use a tested version-capable fallback artifact or keep maintenance active and fix forward. Capture a fresh manifest and verify it on the fallback before reopening. A pre-version writer can overwrite or delete archived bytes. Hostinger's instant app rollback changes the app release. Treat database and storage recovery as separate operations. Any restore to a pre-cutover snapshot requires approval and reconciliation of post-cutover records and PDFs.
