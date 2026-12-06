-- 007: Persist per-session working directory (e.g. Git worktree path) so
-- hibernated or resumed sessions wake in their original worktree.

alter table sessions add column cwd text;
