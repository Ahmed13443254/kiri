-- 005: user-configurable service providers.
--
-- Before this, kiri hard-coded exactly one vendor: the endpoint came from
-- `KIRI_BASE_URL`/`ANTHROPIC_BASE_URL` and the key from a single keychain
-- account. The product claim is "any provider you have a key for", so the
-- provider becomes a row the user owns.
--
-- Design notes that matter for the code that reads this table:
--
-- * `models` is a JSON array of {"id","label"}. kiri ships no model catalogue
--   on purpose: model ids move faster than this app ships, and a stale
--   hard-coded list is worse than an empty one. Built-in rows carry a
--   placeholder the user is expected to edit.
-- * `kind` is the wire protocol ("anthropic" | "openai"), not the brand. Two
--   vendors that both speak OpenAI's chat-completions share one code path.
-- * `is_builtin` marks a seeded row. It is a hint for the UI ("this came with
--   kiri"), not a permission: a built-in row is fully editable and deletable.
-- * There is deliberately no `api_key` column. Keys live in the OS keychain
--   under `provider-key:<id>`; this table may be backed up, copied or read by
--   a curious user without ever exposing a credential.
-- * `base_url` is stored without a trailing slash; the transport appends the
--   protocol path itself.

create table providers (
  id            text primary key,
  name          text not null,
  kind          text not null default 'anthropic'
                check (kind in ('anthropic', 'openai')),
  base_url      text not null,
  default_model text not null default '',
  models        text not null default '[]',
  is_builtin    integer not null default 0,
  created_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Small key/value store for host-side preferences that must survive a restart
-- but do not belong in a settings file the engine also reads. Today: which
-- provider is active. A table rather than a column on `providers` because
-- "active" is a property of the installation, not of a provider row.
create table if not exists host_settings (
  key   text primary key,
  value text not null
);

-- Exactly one provider can be active. Seed it so a fresh install and an
-- upgraded install behave identically, and so `get_active_provider` never has
-- to answer "none" on first launch.
insert or ignore into host_settings (key, value) values ('active_provider', 'anthropic');
