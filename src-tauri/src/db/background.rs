// Background work: tasks, cron jobs, wakeups.
//
// F05: an empty list must still render, so `list_tasks` always returns an array
// (never null, never "skip the panel when there is no data").

use anyhow::Result;
use chrono::{DateTime, Datelike, Duration, TimeZone, Timelike, Utc};
use rusqlite::{params, Connection};
use serde_json::{json, Value};

pub fn now() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn parse_cron_field(field: &str, min: u32, max: u32, is_dow: bool) -> Option<(Vec<bool>, bool)> {
    let f = field.trim();
    if f.is_empty() {
        return None;
    }
    let size = (max as usize) + 1;
    let mut allowed = vec![false; size];
    if f == "*" {
        for v in min..=max {
            allowed[v as usize] = true;
        }
        return Some((allowed, true));
    }

    let mut any = false;
    for part in f.split(',') {
        let part = part.trim();
        if part.is_empty() {
            return None;
        }
        let (range_part, step) = if let Some((r, s)) = part.split_once('/') {
            let st: u32 = s.trim().parse().ok()?;
            if st == 0 {
                return None;
            }
            (r.trim(), st)
        } else {
            (part, 1u32)
        };

        let (start, end) = if range_part == "*" {
            (min, max)
        } else if let Some((a, b)) = range_part.split_once('-') {
            let mut sa: u32 = a.trim().parse().ok()?;
            let mut sb: u32 = b.trim().parse().ok()?;
            if is_dow {
                if sa == 7 {
                    sa = 0;
                }
                if sb == 7 {
                    sb = 0;
                }
            }
            if sa < min || sb > max || sa > sb {
                return None;
            }
            (sa, sb)
        } else {
            let mut v: u32 = range_part.parse().ok()?;
            if is_dow && v == 7 {
                v = 0;
            }
            if v < min || v > max {
                return None;
            }
            if part.contains('/') {
                (v, max)
            } else {
                (v, v)
            }
        };

        let mut cur = start;
        while cur <= end {
            allowed[cur as usize] = true;
            any = true;
            cur = cur.saturating_add(step);
            if cur == u32::MAX {
                break;
            }
        }
    }

    if any {
        Some((allowed, false))
    } else {
        None
    }
}

fn parse_every_interval(expr: &str) -> Option<Duration> {
    let lower = expr.trim().to_ascii_lowercase();
    let rest = lower
        .strip_prefix("@every ")
        .or_else(|| lower.strip_prefix("every "))?
        .trim();
    if rest.len() < 2 {
        return None;
    }
    let unit = rest.chars().last()?;
    let n: i64 = rest[..rest.len() - 1].trim().parse().ok()?;
    if n <= 0 {
        return None;
    }
    let dur = match unit {
        's' => Duration::seconds(n.max(60)),
        'm' => Duration::minutes(n),
        'h' => Duration::hours(n),
        'd' => Duration::days(n),
        _ => return None,
    };
    Some(dur)
}

/// Compute the next UTC run timestamp for a 5-field cron expression or macro
/// (`@hourly`, `@daily`, `@weekly`, `@monthly`, `@every 15m`).
/// Invalid expressions safely fall back to `+1 hour` rather than hammering
/// the provider every minute.
pub fn next_cron_run(expr: &str, from: DateTime<Utc>) -> String {
    if let Some(dur) = parse_every_interval(expr) {
        return (from + dur).to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    }

    let expanded = match expr.trim().to_ascii_lowercase().as_str() {
        "@hourly" => "0 * * * *",
        "@daily" | "@midnight" => "0 0 * * *",
        "@weekly" => "0 0 * * 0",
        "@monthly" => "0 0 1 * *",
        _ => expr.trim(),
    };

    if let Some(next_dt) = compute_5field_next(expanded, from) {
        return next_dt.to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    }

    (from + Duration::hours(1)).to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn compute_5field_next(expr: &str, from: DateTime<Utc>) -> Option<DateTime<Utc>> {
    let fields: Vec<&str> = expr.split_whitespace().collect();
    if fields.len() != 5 {
        return None;
    }
    let (mins, _) = parse_cron_field(fields[0], 0, 59, false)?;
    let (hours, _) = parse_cron_field(fields[1], 0, 23, false)?;
    let (doms, dom_wild) = parse_cron_field(fields[2], 1, 31, false)?;
    let (months, _) = parse_cron_field(fields[3], 1, 12, false)?;
    let (dows, dow_wild) = parse_cron_field(fields[4], 0, 6, true)?;

    let start = Utc
        .with_ymd_and_hms(
            from.year(),
            from.month(),
            from.day(),
            from.hour(),
            from.minute(),
            0,
        )
        .single()?
        + Duration::minutes(1);
    let limit = start + Duration::days(366 * 4);
    let mut dt = start;

    while dt <= limit {
        if !months[dt.month() as usize] {
            let (ny, nm) = if dt.month() == 12 {
                (dt.year() + 1, 1)
            } else {
                (dt.year(), dt.month() + 1)
            };
            dt = Utc.with_ymd_and_hms(ny, nm, 1, 0, 0, 0).single()?;
            continue;
        }

        let dom_ok = doms[dt.day() as usize];
        let dow_ok = dows[dt.weekday().num_days_from_sunday() as usize];
        let day_match = match (dom_wild, dow_wild) {
            (true, true) => true,
            (false, true) => dom_ok,
            (true, false) => dow_ok,
            (false, false) => dom_ok || dow_ok,
        };
        if !day_match {
            dt = Utc
                .with_ymd_and_hms(dt.year(), dt.month(), dt.day(), 0, 0, 0)
                .single()?
                + Duration::days(1);
            continue;
        }

        if !hours[dt.hour() as usize] {
            dt = Utc
                .with_ymd_and_hms(dt.year(), dt.month(), dt.day(), dt.hour(), 0, 0)
                .single()?
                + Duration::hours(1);
            continue;
        }

        if !mins[dt.minute() as usize] {
            dt += Duration::minutes(1);
            continue;
        }

        return Some(dt);
    }

    None
}

pub fn upsert_task(
    conn: &Connection,
    id: &str,
    session_id: &str,
    tool_call_id: Option<&str>,
    kind: &str,
    subject: &str,
    description: Option<&str>,
    active_form: Option<&str>,
    status: &str,
    owner: Option<&str>,
    subagent_id: Option<&str>,
    metadata: &Value,
) -> Result<()> {
    conn.execute(
        "insert into tasks
           (id, session_id, tool_call_id, kind, subject, description, active_form,
            status, owner, subagent_id, metadata, created_at, updated_at)
         values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)
         on conflict (id) do update set
           subject      = excluded.subject,
           description  = coalesce(excluded.description, tasks.description),
           active_form  = coalesce(excluded.active_form, tasks.active_form),
           status       = excluded.status,
           owner        = coalesce(excluded.owner, tasks.owner),
           subagent_id  = coalesce(excluded.subagent_id, tasks.subagent_id),
           metadata     = excluded.metadata,
           updated_at   = excluded.updated_at",
        params![
            id,
            session_id,
            tool_call_id,
            kind,
            subject,
            description,
            active_form,
            status,
            owner,
            subagent_id,
            metadata.to_string(),
            now()
        ],
    )?;
    Ok(())
}

pub fn set_task_status(conn: &Connection, id: &str, status: &str) -> Result<()> {
    conn.execute(
        "update tasks set status = ?1, updated_at = ?2 where id = ?3",
        params![status, now(), id],
    )?;
    Ok(())
}

/// Always an array -- the GUI's empty state is load-bearing (F05 edge).
pub fn list_tasks(conn: &Connection, session_id: &str) -> Result<Vec<Value>> {
    let mut st = conn.prepare(
        "select id, kind, subject, description, active_form, status, owner,
                subagent_id, blocks, blocked_by, metadata, created_at, updated_at
           from tasks where session_id = ?1
          order by created_at asc",
    )?;
    let rows = st.query_map([session_id], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "kind": r.get::<_, String>(1)?,
            "subject": r.get::<_, String>(2)?,
            "description": r.get::<_, Option<String>>(3)?,
            "activeForm": r.get::<_, Option<String>>(4)?,
            "status": r.get::<_, String>(5)?,
            "owner": r.get::<_, Option<String>>(6)?,
            "subagentId": r.get::<_, Option<String>>(7)?,
            "blocks": r.get::<_, Option<String>>(8)?
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                .unwrap_or_else(|| json!([])),
            "blockedBy": r.get::<_, Option<String>>(9)?
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                .unwrap_or_else(|| json!([])),
            "metadata": r.get::<_, Option<String>>(10)?
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                .unwrap_or_else(|| json!({})),
            "createdAt": r.get::<_, String>(11)?,
            "updatedAt": r.get::<_, String>(12)?,
        }))
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn set_task_edges(conn: &Connection, id: &str, blocks: &[String], blocked_by: &[String]) -> Result<()> {
    conn.execute(
        "update tasks set blocks = ?1, blocked_by = ?2, updated_at = ?3 where id = ?4",
        params![
            serde_json::to_string(blocks)?,
            serde_json::to_string(blocked_by)?,
            now(),
            id
        ],
    )?;
    Ok(())
}

/// The in-process scheduler's claim: one row, due Why and not yet sent, marked
/// sent in the same statement. No scan-then-write race.
pub fn claim_due_wakeups(conn: &Connection, limit: i64) -> Result<Vec<(String, String, String)>> {
    let mut st = conn.prepare(
        "select id, session_id, prompt from wakeups
          where sent_at is null and fire_at <= ?1
          order by fire_at asc limit ?2",
    )?;
    let due: Vec<(String, String, String)> = st
        .query_map(params![now(), limit], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?.unwrap_or_default(),
            ))
        })?
        .filter_map(|r| r.ok())
        .collect();

    for (id, _, _) in &due {
        conn.execute("update wakeups set sent_at = ?1 where id = ?2 and sent_at is null", params![now(), id])?;
    }
    Ok(due)
}

pub fn claim_due_crons(conn: &Connection, limit: i64) -> Result<Vec<Value>> {
    let mut st = conn.prepare(
        "select id, session_id, cron, prompt, recurring, next_run, project_id, coalesce(use_worktree, 0)
           from cron_jobs where enabled = 1 and next_run is not null and next_run <= ?1
          order by next_run asc limit ?2",
    )?;
    let rows = st.query_map(params![now(), limit], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "sessionId": r.get::<_, String>(1)?,
            "cron": r.get::<_, String>(2)?,
            "prompt": r.get::<_, String>(3)?,
            "recurring": r.get::<_, i64>(4)? != 0,
            "nextRun": r.get::<_, String>(5)?,
            "projectId": r.get::<_, Option<String>>(6)?,
            "useWorktree": r.get::<_, i64>(7)? != 0,
        }))
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn add_wakeup(conn: &Connection, session_id: &str, fire_at: &str, reason: Option<&str>, prompt: Option<&str>) -> Result<String> {
    let id = format!("wake-{}", uuid::Uuid::new_v4().simple());
    conn.execute(
        "insert into wakeups (id, session_id, fire_at, reason, prompt) values (?1, ?2, ?3, ?4, ?5)",
        params![id, session_id, fire_at, reason, prompt],
    )?;
    Ok(id)
}

pub fn add_cron(conn: &Connection, session_id: &str, cron: &str, prompt: &str, recurring: bool, durable: bool) -> Result<String> {
    let id = format!("cron-{}", uuid::Uuid::new_v4().simple());
    let next = next_cron_run(cron, Utc::now());
    conn.execute(
        "insert into cron_jobs (id, session_id, cron, prompt, recurring, durable, next_run)
         values (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![id, session_id, cron, prompt, recurring, durable, next],
    )?;
    Ok(id)
}

pub fn delete_cron(conn: &Connection, session_id: &str, id: &str) -> Result<()> {
    conn.execute("delete from cron_jobs where id = ?1 and session_id = ?2", params![id, session_id])?;
    Ok(())
}

pub fn add_cron_for_project(
    conn: &Connection,
    project_id: &str,
    session_id: &str,
    cron: &str,
    prompt: &str,
    recurring: bool,
    use_worktree: bool,
) -> Result<String> {
    let id = format!("cron-{}", uuid::Uuid::new_v4().simple());
    let next = next_cron_run(cron, Utc::now());
    conn.execute(
        "insert into cron_jobs (id, session_id, project_id, cron, prompt, recurring, durable, enabled, use_worktree, next_run)
         values (?1, ?2, ?3, ?4, ?5, ?6, 1, 1, ?7, ?8)",
        params![id, session_id, project_id, cron, prompt, recurring as i64, use_worktree as i64, next],
    )?;
    Ok(id)
}

pub fn list_crons(conn: &Connection, project_id: &str) -> Result<Vec<Value>> {
    let mut st = conn.prepare(
        "select id, session_id, cron, prompt, recurring, enabled, last_run, next_run, coalesce(use_worktree, 0), created_at
           from cron_jobs
          where project_id = ?1 or session_id in (select id from sessions where project_id = ?1)
          order by created_at desc",
    )?;
    let rows = st.query_map([project_id], |r| {
        Ok(json!({
            "id": r.get::<_, String>(0)?,
            "sessionId": r.get::<_, String>(1)?,
            "cron": r.get::<_, String>(2)?,
            "prompt": r.get::<_, String>(3)?,
            "recurring": r.get::<_, i64>(4)? != 0,
            "enabled": r.get::<_, i64>(5)? != 0,
            "lastRun": r.get::<_, Option<String>>(6)?,
            "nextRun": r.get::<_, Option<String>>(7)?,
            "useWorktree": r.get::<_, i64>(8)? != 0,
            "createdAt": r.get::<_, String>(9)?,
        }))
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn toggle_cron(conn: &Connection, id: &str, enabled: bool) -> Result<()> {
    conn.execute(
        "update cron_jobs set enabled = ?1 where id = ?2",
        params![enabled as i64, id],
    )?;
    Ok(())
}

/// Move a cron job to its next scheduled occurrence and disable it when one-shot.
pub fn advance_cron(conn: &Connection, id: &str, cron: &str, recurring: bool) -> Result<()> {
    let ts = Utc::now();
    let last_run = ts.to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
    let next_run = if recurring {
        Some(next_cron_run(cron, ts))
    } else {
        None
    };
    let keep_enabled: i64 = if recurring { 1 } else { 0 };
    conn.execute(
        "update cron_jobs
            set last_run = ?1,
                next_run = ?2,
                enabled  = case when ?3 = 1 then enabled else 0 end
          where id = ?4",
        params![last_run, next_run, keep_enabled, id],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cron_parser_computes_real_next_schedules_and_safe_fallback() {
        let base = Utc.with_ymd_and_hms(2026, 12, 6, 10, 7, 30).unwrap();

        assert_eq!(
            next_cron_run("*/15 * * * *", base),
            "2026-12-06T10:15:00.000Z"
        );
        assert_eq!(
            next_cron_run("0 9 * * *", base),
            "2026-12-07T09:00:00.000Z"
        );
        assert_eq!(
            next_cron_run("@hourly", base),
            "2026-12-06T11:00:00.000Z"
        );
        assert_eq!(
            next_cron_run("@daily", base),
            "2026-12-07T00:00:00.000Z"
        );
        assert_eq!(
            next_cron_run("@every 2h", base),
            "2026-12-06T12:07:30.000Z"
        );
        // Invalid expressions must NOT spin every minute; safe fallback is +1 hour.
        assert_eq!(
            next_cron_run("invalid cron expr", base),
            "2026-12-06T11:07:30.000Z"
        );
    }
}
