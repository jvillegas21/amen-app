# Archived SQL (historical, not applied)

These files are the hand-run SQL from before 2026-12-25. They are kept for reference only.
Nothing applies them, they do not match the live database, and they must not be run.

The source of truth is `supabase/migrations/`:

- `20261225000001_baseline.sql`: the live structure as dumped on 2026-12-25. Already live, so it is only
  marked applied (`supabase migration repair --status applied 20261225000001 --remote=<ref>`).
- `20261225000002_access_lockdown.sql`: applied to the live project on 2026-12-25 with
  `supabase db push --remote=<ref>`. `bash supabase/tests/check-live.sh` checks it (read-only).

Every later change is a new file in `supabase/migrations/`, applied with `supabase db push`.

## Undoing the lockdown

`supabase/rollback/access_lockdown.sql` reopens everything the lockdown closed. It lives outside
`supabase/migrations/` so a push never applies it by accident. To apply it, push it as a temporary
migration, then take both versions out of the history. Run one line at a time and stop on any error.
The CLI refuses to change a hosted project without `--yes`; add it only once the project owner has agreed.

```
cp supabase/rollback/access_lockdown.sql supabase/migrations/20261225000003_undo_access_lockdown.sql
supabase db push --dry-run --remote=<ref>
supabase db push --remote=<ref> --yes
supabase migration repair --status reverted 20261225000002 20261225000003 --remote=<ref> --yes
rm supabase/migrations/20261225000003_undo_access_lockdown.sql
```

The dry run must list only `20261225000003_undo_access_lockdown.sql`.

`bash supabase/tests/rehearse-push.sh` rehearses the apply and this undo on a local copy of the backup.
