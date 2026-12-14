# Kraftwood Factory

Kraftwood Factory is an app in the Kraftwood mother workspace. It uses the same Supabase project as Kraftwood Attendance.

## Shared database schema

The canonical Supabase configuration, schema migrations, tests, seed data, and Edge Functions live in the mother repo's `../supabase/` directory. This app repo does not contain a schema copy. Make schema changes there and run `supabase db push --linked` from the mother repo root so both apps use the same migration history.

See the [mother repo README](../README.md) for the workspace structure and shared database workflow.

## Local development

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env` using the same Supabase project settings as the attendance app. Run `pnpm lint`, `pnpm typecheck`, and `pnpm build` for local checks.

## Factory rollout

1. Test the shared migrations through `0018_factory_diagram_storage.sql` and `supabase/tests/0007_factory.test.sql` in a disposable Supabase project. These migrations seed production statuses, create the private bucket and install triggers on shared tables. Verify that existing Attendance accounts and worksite operations still work. Apply the migrations before enabling Factory traffic.
2. Keep the existing `create-supervisor` Edge Function available. Creating an account uses the shared identity system. A Factory grant is a separate action. Check Settings if account creation succeeds and access provisioning fails.
3. The browser uploads diagrams directly to private Supabase Storage with the signed-in manager's session. The Next.js route uses the same session to prepare JPEG previews with Sharp, Canvas and PDF.js. No service-role key is needed. Test image and PDF uploads in the target environment. HEIC support depends on the host decoder.
4. Configure database and private object storage backups separately and test restores. Retired statuses, cleared items, previous files and event history remain stored. There is no automatic Factory purge. Check capacity periodically. Do not remove the private bucket during rollback.

### Android

Set `CAPACITOR_SERVER_URL` to the hosted HTTPS Factory origin. The default localhost origin is for local development. Install the JDK and Android SDK required by the checked-in Gradle project (compile SDK 36). Run `pnpm cap:sync`, `pnpm android:build` and `pnpm android:check-version`. Enable `NEXT_PUBLIC_ANDROID_RELEASE` only after publishing a tested APK. Like Attendance, the included release helper stages a debug APK for internal testing. Use a signed release build for production distribution.

Check camera permissions, file selection, offline drafts, upload retry, back navigation, account switching, revocation and updates on a device. Managers can use cached lists and text drafts in a loaded session. Startup and authoritative saves require connectivity. Signing out clears local drafts and pending uploads. Supervisors require connectivity and receive rendered previews only. Screen capture cannot be prevented by web controls.
