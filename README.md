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

## Inventory

Inventory is part of Factory at `/inventory` and uses the same organization and sign-in. Owners and admins always have Inventory access. Supervisors need both Factory access and the Inventory toggle granted from **Factory Access**. Inventory is desktop-only.

The **Configure** screen is organization-wide. Open it from Go To, the Gateway, or F12. Inventory operators (including owners and admins) can show or hide optional fields, change captions, and reorder fields by screen. Required stock identity, posting, reporting and period fields stay protected. Hiding a field preserves its stored value. All users in the organization see the same configured screens.

Add extra typed stock-item attributes under **Masters → Custom fields**, then assign each field to a material family. The fields appear on that family's stock-item form and can also be configured. Arbitrary new fields are not supported on voucher and report forms; Configure adjusts the fields those screens already provide.

Inventory schema lives in the mother repo's `../supabase/migrations/`, not in this app repository. The Inventory configuration store and RPCs are installed by `0029_inventory_ui_configuration.sql`. From the mother repo root, apply reviewed migrations with `pnpm db:push:linked`. No Edge Function deployment is needed for Inventory configuration.

## Factory rollout

1. Test the shared migrations through `0034_factory_final_product_images.sql` and `supabase/tests/0007_factory.test.sql` in a disposable Supabase project. These migrations seed production statuses, create the private bucket and install triggers on shared tables. Verify that existing Attendance accounts and worksite operations still work. Apply the migrations before enabling Factory traffic.
2. Keep the existing `create-supervisor` Edge Function available. Creating an account uses the shared identity system. A Factory grant is a separate action. Check Settings if account creation succeeds and access provisioning fails.
3. The browser uploads diagrams and final product photos directly to private Supabase Storage with the signed-in manager's session. The Next.js route uses the same session to prepare JPEG previews with Sharp, Canvas and PDF.js. No service-role key is needed. Test image and PDF uploads in the target environment. HEIC support depends on the host decoder.
4. Configure database and private object storage backups separately and test restores. Retired statuses, cleared items, previous files and event history remain stored. There is no automatic Factory purge. Check capacity periodically. Do not remove the private bucket during rollback.

### Android

Set `CAPACITOR_SERVER_URL` to the hosted HTTPS Factory origin. The default localhost origin is for local development. Install the JDK and Android SDK required by the checked-in Gradle project (compile SDK 36). Run `pnpm cap:sync`, `pnpm android:build` and `pnpm android:check-version`. Enable `NEXT_PUBLIC_ANDROID_RELEASE` only after publishing a tested APK. Like Attendance, the included release helper stages a debug APK for internal testing. Use a signed release build for production distribution.

Check camera permissions, file selection, offline drafts, upload retry, back navigation, account switching, revocation and updates on a device. Managers can use cached lists and text drafts in a loaded session. Startup and authoritative saves require connectivity. Signing out clears local drafts and pending uploads. Supervisors require connectivity and receive rendered previews only. Screen capture cannot be prevented by web controls.
