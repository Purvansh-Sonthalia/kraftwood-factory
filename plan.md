# Kraftwood Factory implementation plan

**For approval · 14 December 2026 · No implementation authorized yet**

Factory shares the organization, accounts and worksites in Kraftwood Attendance. It owns production data and has its own supervisor allowlist. The first release includes the full owner/admin workflow, read-only supervisor access, web and mobile. Materials remain reserved. Work items support a separate final product photo gallery.

## 1. Access and worksite discovery

| Capability | Owner and admin | Enabled supervisor | Other supervisors |
|---|---|---|---|
| Enter Factory | Yes | Yes | No |
| Browse dashboard, worksites and items | Yes | Active sites only | No |
| Search empty sites | Yes | Active sites only | No |
| Search inactive sites and inspect their work | Read-only | No | No |
| View diagrams and PDFs | Yes | In-app viewer only | No |
| Create, edit or reactivate shared sites | Yes | No | No |
| Manage production, files, statuses and access | Yes | No | No |
| View activity, manage recycle bin | Yes | No | No |

- Require an active organization, profile and membership on every request. All supervisors have identical permissions. No Attendance assignment is required or created. A supervisor with Attendance assignments still needs explicit Factory approval.
- Default lists, suggestions, totals and groups include only active sites with at least one live item. Search the entire permitted worksite directory by name or code, including empty sites. Offer an explicit inactive filter for managers. Show a search prompt when no sites qualify. Item search may match item name or site. Keep inactive results clearly marked and separate from live totals.
- Open a newly created site immediately with **Add first work item**. Use shared name, code, address, timezone and active flag. Warn that site edits and deactivation affect both apps. Reactivation is the only change allowed from an inactive site. Prevent moves, restores, uploads and production changes there.
- Block permanent worksite deletion from either app once any Factory item has belonged to it, even after transfer or archival. Offer deactivation. Keep previous site identity in history. No Factory hard-delete action.

## 2. Screens and mobile layout

Use Attendance's app shell, theme tokens, typography, spacing, form controls, alerts, confirmation patterns and light/dark themes. Drawer order is Dashboard, Worksites, Work Items, Activity, Recycle Bin, Settings. Hide unauthorized destinations and guard routes and APIs independently.

**Dashboard.** Four compact totals show sites, items, units and finished percentage. Show quantity by status with tappable filters, then site progress with finished/total units. Managers get a short recent activity feed and one Add menu for item or site. Show overdue and upcoming counts as filters when relevant. Supervisors see production information only. Calculate completion from finished units divided by all live units, with an empty state at zero. Count overdue items only when unfinished and past the target date in site time. Proposed upcoming window is today through the next six days.

**Worksites and All Work Items.** Search stays visible. Put status, priority, due date and site filters in a sheet with active filter count and Clear. Support flat and grouped-by-site views with collapsible groups, stable pagination and preserved scroll/filter state. A status filter matches items with positive units there. Show matching units separately from total quantity. Never count one item twice in totals.

**Item card.** Show name, quantity and a compact finished/total indicator or single status. Show site in flat lists. Only flag urgent/high priority and approaching/overdue dates. Tap for dimensions, notes, full status breakdown, dates and files. Avoid horizontal scrolling or a row of action buttons.

**Create/edit.** Name is the only required input. Trim and reject whitespace-only names. Allow duplicates. Blank quantity becomes 1, reject zero, negatives, decimals and invalid values. Keep an unrestricted multiline dimensions field, optional notes and an Add diagram control. Tuck optional target date and priority (Normal by default, High, Urgent) under More details. Display a single sticky Save action above keyboard and safe area. Use internal UUIDs only. Allow camera and file uploads for final product photos.

**Item detail.** Make Update status the primary manager action. Put Edit, Duplicate, Move and Move to recycle bin in an overflow menu, with Move low in the list. Confirm destination and effects. Move preserves progress and attachments. Duplicate opens a prefilled form with editable quantity, name, notes and dimensions, optional diagram copies and fresh default progress. Proposed defaults clear the deadline and reset priority. Give copied attachments independent captions and removal history.

**Settings.** Manage Statuses shows order, colour, finished flag, new-item default and removal replacement on one page. Factory Access lists shared supervisors with explicit enabled switches, search and Create supervisor. Explain that the account is shared. Allow creation without a site. Leave access off unless explicitly checked. Revocation keeps the account and Attendance assignments intact.

## 3. Production rules

Seed each organization with Pending (grey, default), In Progress (blue), Completed (green, finished) and Dispatched (purple, finished). Labels are editable. Use IDs for logic and text alongside colours. Managers can add, rename, reorder, recolour, mark finished, change default and retire statuses. Show that finished flags change dashboard calculations. Preserve previous definitions in history.

- Every live item starts fully allocated to the organization's default status. Maintain aggregate counts, without assigning serial numbers to individual units.
- **Update all** previews the entire quantity going to one destination. **Update partially** selects a source with available units, a different destination and a positive whole count up to the available balance. Allow backwards movement and rework. Show the resulting breakdown before saving.
- For 10 cabinets split 2 Pending, 3 In Progress, 4 Completed and 1 Dispatched, completion is 5/10. Moving 2 from Completed to In Progress gives 2/5/2/1 and 3/10 finished. Moving all to Dispatched gives 10/10.
- Increases add the difference to the current default. For decreases with several balances require a removal breakdown equal to the decrease. With one balance preview automatic subtraction. Save quantity and balances together.
- Retirement requires an active replacement in the same organization, distinct from the source. Show affected items and units before confirmation. If retiring the default, explicitly confirm the new default. Never retire the last active status. Merge live active-site balances atomically and log each transfer. Preserve retired definitions and replacement links.
- **Inactive and removed items stay frozen.** Leave their old allocations untouched during retirement. On reactivation or restore, follow replacement links to currently active statuses, merge and audit before exposing live totals. Permanently archived items stay frozen. Run reactivation logic for changes originating in Attendance too.

## 4. Retention, files and audit

**Lifecycle.** Worksites, work items, diagrams and final product photos move to a manager-only recycle bin when deleted. Restore returns the record with its relationships and contents. Worksite entries contain their items and media. Bin contents remain until a manager explicitly permanently deletes them. Permanent deletion removes the selected record and its contained records and private media, while preserving audit history. No automatic expiry. Keep recycle data and audit history out of Attendance cleanup routines. Plan storage monitoring, separate database and object backups, version retention and periodic restore tests. Application restrictions alone cannot guarantee survival of infrastructure loss.

**Diagrams.** Allow 0–20 current files per item, including PDFs. Support camera, gallery, multiple file selection, captions, thumbnail grid, fullscreen zoom/pan and PDF page controls. Preserve original resolution. Replacing a file creates a new immutable version. Removal only detaches it. Proposed upload limits are 25 MB per file and JPEG, PNG, WebP, HEIC/HEIF and PDF, subject to device/decoder testing. Validate actual content, size and page/render limits server-side. Reject unsupported or unsafe files with per-file errors. Keep successful attachments when another fails.

**Viewer.** Use a dedicated private bucket and an authenticated server endpoint for every preview/page. For supervisors serve rendered image tiles or PDF pages, with no original URL, download, print, share or open-externally controls. Disable persistent caching. Recheck access on subsequent requests and close on revocation or lost connection. Screenshots and copying pixels already displayed cannot be prevented reliably. Log authorized deliveries, not claims that a person actually looked at a screen.

**Audit.** Owners and admins can filter Activity by date, actor, site, item and action. Record creation, all field changes, allocations, status configuration, file actions, copy/move, lifecycle, shared site changes, supervisor creation/access changes and future material/final-build changes. Record reads including lists, item opens, previews and PDF viewing for all roles. Group page/tile requests by view session while retaining delivery records. Include actor ID and snapshot, role, server time, organization, site/item/entity IDs, old/new values or quantity deltas, source, request ID and outcome. Exclude passwords, tokens, file bytes and signed URLs. Record denied attempts and failures separately at the server boundary because transaction rollback also rolls back audit inserts. Do not let clients write authoritative audit entries. Block mutations if their audit fails. Preserve attribution after account changes or removal.

## 5. Shared Supabase schema

Use new forward migrations in the parent repo's `supabase/migrations` after the current 0014. Recheck numbering before implementation. No schema copy in Factory. Proposed names below are contracts for review. Use UUID keys, timestamptz server times, organization-scoped composite foreign keys and restrictive deletes. Actor IDs and identity snapshots must survive profile/membership deletion. Use created/updated timestamps and actor IDs on mutable business rows.

| New table | Columns and constraints |
|---|---|
| factory_supervisor_access | organization_id, membership_id, user_id, enabled, changed_at/by. Unique organization + membership. Validate the existing membership triple on grant and every read. Retain disabled snapshots without a deletion-blocking membership FK. Never inherit access on re-creation. |
| factory_statuses | id, organization_id, name, colour, sort_order, is_default, counts_as_finished, retired_at/by, replacement_id, version. Unique normalized active name and one active default per organization. Same-org self reference. |
| factory_work_items | id, organization_id, worksite_id, name, quantity integer default 1 check positive, dimensions text, notes text, target_date date, priority, lifecycle, binned_at/by, purging_at, version. Composite FK to worksites(id, organization_id). Check trimmed name, priority and lifecycle consistency. |
| factory_item_sites | organization_id, item_id, worksite_id, first_linked_at/by. Unique triple with restrictive worksite FK. Append on create and first move to each destination. Audit tracks repeated moves. |
| factory_item_status_quantities | organization_id, item_id, status_id, units integer ≥ 0. Unique triple. Retain zero balances. Deferred constraint triggers enforce sum = item quantity at commit and valid live destinations. |
| factory_files | id, organization_id, immutable object_key, original_name, verified_type, byte_size, checksum, upload_state, created_at/by, verified_at. Unique object key. Keep failed/pending records isolated from visible files. |
| factory_item_attachments | id, organization_id, item_id, file_id, kind (diagram or final_build), caption, sort_order, replaces_id, removed_at/by, purging_at. Same-org links. Final product photos allow up to 20 images per item, separate from the diagram limit. Duplicates inherit diagrams only. |
| factory_work_item_materials | id, organization_id, item_id, future inventory_material_id UUID, unit, estimated_quantity numeric, actual_quantity numeric, notes. Nullable nonnegative quantities. No writes until inventory adds a scoped FK, units and stock transaction rules. |
| factory_events | id, organization_id, occurred_at, actor_id, actor_snapshot, role, action, entity_type/id, site_id, item_id, before_data, after_data, source, request_id, view_session_id, outcome. Append-only, immutable historical IDs. |
| factory_requests | organization_id, actor_id, request_id, operation, payload_hash, result_reference, completed_at. Unique organization + actor + request for safe mobile retries. Reauthorize before replay. |

Index live items by organization/site and updated time + ID, due dates and priority, bin by trashed time, positive balances by status/item, current attachments by item/kind/order, site history by site, grants by user and events by organization/time, actor and item. Use indexed normalized search for site names/codes and item names at scale. Add no duplicate worksite, role or user tables.

### Existing objects and required revisions

| Existing object | Planned change |
|---|---|
| organizations | Backfill four defaults for existing organizations and add an after-insert seed trigger covering platform_create_organization and seed scripts. |
| worksites, admin_delete_worksite | Lock and check factory_item_sites before any Attendance deletion. Return a clear deactivate-instead error. Retain restrictive FK as a race guard. Add shared change audit and reactivation triggers. Surface the error in Attendance. |
| organization_memberships, user_profiles, organizations | Track effective access changes. Disable the retained grant on membership deletion, deactivation or role departure. Check profile/org suspension live. Cover admin_delete_supervisor and platform membership changes with triggers, without blocking shared deletion. |
| create-supervisor Edge Function | Reuse the existing optional worksite path with no assignment IDs. Verify caller and organization, audit actual initiating manager and resulting membership, then explicitly grant if selected. On grant failure show account created/access off and retry grant only. Never record credentials. |
| private.has_org_role, private.can_access_worksite, worksites_read, supervisor_worksite_assignments | Reuse active-role checks. Leave Attendance assignment logic, policies and RPCs unchanged. Factory directory functions return only permitted site fields. |
| audit_master_data_change, private.append_audit_log, log_client_action | Preserve Attendance audit. Add transactional Factory triggers for shared changes and dedicated server read events. Correlate shared actions by request without duplicating them in Factory Activity. |
| Attendance purge RPCs, proof storage policies, realtime | Keep existing scope. Test exclusion of Factory rows and bucket. Never broadcast unrestricted Factory rows. |

### New functions and server operations

All names below are proposed. Prefix public RPC names with `factory_`. Derive actor from authenticated identity. Require organization context, request UUID for writes and expected version on mutable edits. Return stable IDs, versions and explicit validation/conflict errors. Reads return only authorized fields.

| Functions | Inputs and responsibilities |
|---|---|
| private.factory_can_read, factory_can_manage, factory_assert_site | Resolve active membership, enabled grant, organization, site state and operation. Deny by default. |
| get_access, list_supervisors, set_supervisor_access | Current capabilities, manager-only roster and membership ID + enabled toggle. Validate target role. |
| dashboard, list_worksites, get_worksite, save_worksite | Scoped aggregates, query/filter/cursor, site ID, shared create/edit/deactivate/reactivate fields. Use shared triggers regardless of caller app. |
| list_items, get_item | Site/search/status/priority/date/group/cursor filters and item detail with current attachments and allocations. Audit before returning. |
| create_item, update_item, move_item, duplicate_item | Fields, optional decrease breakdown, destination site, copy-file choice. Create site links and initialize or preserve balances as appropriate. |
| set_all_status, move_status_units | Item, destination, optional source and units for partial moves. Record complete before/after breakdown and reason if supplied. |
| list_statuses, save_status, reorder_statuses, set_default_status, preview_retirement, retire_status | Definition, ordered IDs, default, affected counts, replacement and confirmation. Recheck impact under lock. |
| list_bin, trash_item, restore_item, purge_bin_entry | Manager-only lifecycle transitions for worksites, items and attachments. Purge confirms the selected entry and removes unreferenced private media. |
| begin_upload, finalize_upload, edit_attachment, trash_attachment, restore_attachment | Reserve scoped immutable key, verify upload through trusted server, attach/replace under item lock, caption/order changes and recoverable removal. Supports diagrams and final product photos. |
| list_activity, private.factory_append_event, private.factory_audit_change | Paginated manager history and trusted append/trigger helpers. Never expose raw audit writes. |
| private.factory_seed_statuses, factory_validate_totals, factory_reconcile_statuses, factory_track_site, factory_membership_changed, factory_request_once | Trigger and transaction helpers for seeding, invariants, replacement chains, historical site links, grants and duplicate requests. |
| Server file and access endpoints | Check session, entitlement and current attachment linkage, render previews, log deliveries/failures and return private no-store responses. Server-only object credentials. No public bucket or direct client object reads. |

Enable RLS and deny direct client reads/writes on all Factory tables, including reserved tables. Expose only scoped audited functions. Revoke default execution from public/anon, grant minimum authenticated RPCs, pin definer search paths and qualify objects. Keep service credentials off devices. Lock organization production configuration before affected sites/items in deterministic order, serialize status retirement with edits, and check expected versions after locks. Reject conflicting offline changes with refresh and review. Never silently overwrite or double-apply a movement.

## 6. Attendance mobile parity

Use the sibling app as the acceptance baseline. Check its current implementation again before building, including the local Next.js guides required by AGENTS.md.

| Attendance reference | Factory acceptance requirement |
|---|---|
| components/layout/app-shell.tsx and app/globals.css | Responsive drawer and backdrop, keyboard/focus handling, Back fallback, native Exit, theme, safe areas, touch-sized controls and usable keyboard-open forms. Back closes viewer/sheet before leaving a page. |
| capacitor.config.ts, android, components/capacitor/auth-deeplink.tsx | Dedicated Factory Capacitor identity, icon, origin and auth callbacks. Match session restoration, password flows, app resume, native navigation and deep links. Verify both apps can coexist. Match Attendance's Android target and supported Capacitor integrations. |
| Native camera, file and browser integrations | Camera/gallery permissions, cancellation, rotation, device file picker, preview, retry and browser fallback. Keep protected content inside viewer. No supervisor share/export through native plugins. |
| lib/offline/* | Manager-only scoped worksite/item cache, stale indicators, local unsaved drafts, queued pending uploads, network detection, reconnect retry, sync feedback and leave-page warnings. Isolate by organization and user, clear on logout/revocation, reauthorize before syncing. Keep authoritative mutations online. Never display queued changes as committed. |
| app-update-prompt, android-app-download, app/api/app/version, scripts/android-* | Separate Factory APK, release metadata, build/version checks, download and update prompt. Verify native Exit and update behaviour on device. No Attendance package, signing secrets or binaries copied. |

**Security exceptions to offline parity.** Supervisors require a live connection for audited reads and revocation. Do not cache protected viewer files offline for any role. Revalidate on resume, role change and reconnect. Clear visible data and stop requests when access is lost. Audit server deliveries and sync operations. Offline drafts, screenshots and local interactions cannot be guaranteed as server-observed events.

## 7. Delivery and verification after approval

1. Inventory Attendance mobile behaviour and shared schema against the current checkout. Record parity tests. Confirm deployment storage limits, backups, auth callback configuration and Android release prerequisites.
2. Add forward migrations for tables, indexes, seed/backfill, access checks, retention guards and audit. Add RPCs, file authorization and shared function revisions. Test from fresh and populated local databases before any deployment.
3. Implement the shared-style shell, account creation and allowlist, worksite search/management and item forms. Add status settings, allocation workflows, dashboard, grouped lists, files, activity and recycle bin. Keep reserved features inaccessible.
4. Complete mobile integration, offline manager drafts, retry handling and release tooling. Run lint, typecheck, production build, database tests and device QA. Review results before rollout. Roll back by disabling new entry points while preserving all stored data.

### Release checks

- Test owner, admin, enabled unassigned supervisor, disabled assigned supervisor, suspended accounts, removed/recreated memberships and cross-organization IDs. Prove Attendance access is unchanged and revoked users cannot fetch another page or file.
- Verify empty-site search, new-site first item, inactive restrictions, both apps' reactivation and deletion attempts after move, trash and archive. Run Attendance purge regression tests against retained records and files.
- Test blank/invalid inputs, duplicate names, arbitrary dimensions, deadlines near local midnight, mixed quantities, reverse moves, default changes, retirement chains, concurrent edits, offline retries and aggregate accuracy.
- Check file 20 versus 21, camera denial, corrupt PDF, thumbnail authorization, replacement, duplication, removal and retention. Verify independent captions and absence of supervisor download/share controls.
- Reconcile every mutation with actor and before/after audit events, including shared app changes. Test failure rollback, access logs, audit immutability, backup restoration and restricted archive visibility.
- Compare desktop, narrow phone, tablet and Android device against Attendance in both themes. Test keyboard, rotation, Back, cold start, deep links, connection loss, duplicate submit, app update and expired sessions. No clipped actions, hidden form errors or horizontal page overflow.

**Approval scope.** Review the proposed defaults for file limits, upcoming dates, duplication, frozen status reconciliation and offline access. Implementation, migrations, deployments and releases have not started.
