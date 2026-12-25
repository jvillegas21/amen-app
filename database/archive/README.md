# Archived SQL (historical, not applied)

These files are the hand-run SQL from before 2026-12-25. They are kept for reference only.
Nothing applies them, they do not match the live database, and they must not be run.

The source of truth is `supabase/migrations/`:

- `20261225000001_baseline.sql`: the live structure as dumped on 2026-12-25. Already live, so it is only
  marked applied (`supabase migration repair --status applied 20261225000001 --remote=<ref>`).
- `20261225000002_access_lockdown.sql`: applied to the live project on 2026-12-25 with
  `supabase db push --remote=<ref>`.
- `20261225000003_access_hardening.sql`: follow-up to the lockdown, applied the same way. It needs the
  lockdown and stops if the database is not in the reviewed state.

`bash supabase/tests/check-live.sh` checks the live project (read-only). It passes only when all three
versions are in the migration history.

Every later change is a new file in `supabase/migrations/`, applied with `supabase db push`.

## What the hardening changes for the app

- Invite codes are 12 characters and every earlier code stopped working. `groups.invite_code` is always
  empty: members read the code with `get_group_invite_code(group_uuid)`.
- `join_group_by_code(code)` returns the group id, or null when the code does not let the caller in
  (wrong code, archived group, removed member, or more than 10 failed calls in the last hour). It raises
  only for a full group.
- Joining refuses a full or archived group and anyone an admin removed. The list (`private.removed_members`)
  is closed to every client and to the service role. Server code takes someone off it with
  `readmit_group_member(group_uuid, member_uuid)`, which only the service role may call.
- Deleting a membership row from the server side (service role, or the dashboard and its SQL editor, which
  run as `postgres`) counts as a removal: the person is listed and the group gets a new code. Deleting an
  account or a group lists nobody and changes no code.
- A closed group that has prayers cannot be made public; the error message says so. A prayer that is being
  written while its group is opened is refused with `This group was just made public. Check it and post again`.
- `unfollow(target)` removes the caller's follow even when the other person has blocked them.
- A prayer with a hidden location keeps no city.

## Undoing the hardening

`supabase/rollback/access_hardening.sql` returns the access rules to those of the lockdown. It lives outside
`supabase/migrations/` so a push never applies it by accident. To apply it, push it as a temporary
migration, then take both versions out of the history. Run one line at a time and stop on any error.
The CLI refuses to change a hosted project without `--yes`; add it only once the project owner has agreed.

```
cp supabase/rollback/access_hardening.sql supabase/migrations/20261225000004_undo_access_hardening.sql
supabase db push --dry-run --remote=<ref>
supabase db push --remote=<ref> --yes
supabase migration repair --status reverted 20261225000003 20261225000004 --remote=<ref> --yes
rm supabase/migrations/20261225000004_undo_access_hardening.sql
```

The dry run must list only `20261225000004_undo_access_hardening.sql`. Afterwards the hardening counts as
not applied, so the next `supabase db push` applies it again.

The undo cannot bring back:

- the invite codes from before the hardening (groups keep the 12 character codes it issued);
- the coordinate digits rounded away from prayers with a "city" location;
- the coordinates and city removed from prayers with a hidden location.

It also drops the list of removed members and the failed-attempt counts.

## Undoing the lockdown

`supabase/rollback/access_lockdown.sql` reopens everything the lockdown closed. The hardening depends on the
lockdown, so both are undone in one push, hardening first, and all four versions leave the history.

```
cp supabase/rollback/access_hardening.sql supabase/migrations/20261225000004_undo_access_hardening.sql
cp supabase/rollback/access_lockdown.sql supabase/migrations/20261225000005_undo_access_lockdown.sql
supabase db push --dry-run --remote=<ref>
supabase db push --remote=<ref> --yes
supabase migration repair --status reverted 20261225000002 20261225000003 20261225000004 20261225000005 --remote=<ref> --yes
rm supabase/migrations/20261225000004_undo_access_hardening.sql supabase/migrations/20261225000005_undo_access_lockdown.sql
```

The dry run must list only the two undo files, in that order.

`bash supabase/tests/rehearse-push.sh` rehearses the apply and both undos on a local copy of the backup.
`bash supabase/tests/run-local.sh` runs the access, app-query and hardening checks on a seeded local database.
