// SQL shared by local SQLite and production PostgreSQL; times are Unix milliseconds.
export const schema = [
 `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at BIGINT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at BIGINT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)`,
 `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at BIGINT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS rate_limits_expiry_idx ON rate_limits(expires_at)`,
 `CREATE TABLE IF NOT EXISTS calendar_connections (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, provider TEXT NOT NULL, provider_user_id TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, access_token TEXT NOT NULL, refresh_token TEXT NOT NULL, expires_at BIGINT NOT NULL, UNIQUE(user_id, provider, provider_user_id))`,
 `CREATE INDEX IF NOT EXISTS connections_user_idx ON calendar_connections(user_id)`,
 `CREATE TABLE IF NOT EXISTS oauth_transactions (state_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, session_hash TEXT NOT NULL, provider TEXT NOT NULL, verifier TEXT NOT NULL, browser_hash TEXT NOT NULL, expires_at BIGINT NOT NULL)`,

 `CREATE TABLE IF NOT EXISTS custom_calendars (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, color TEXT NOT NULL, created_at BIGINT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS custom_calendars_user_idx ON custom_calendars(user_id)`,
 // Imported and edited events keep calendar-zone wall-clock values (YYYY-MM-DD, HH:MM), the same shape the grid renders.
 `CREATE TABLE IF NOT EXISTS custom_events (id TEXT PRIMARY KEY, calendar_id TEXT NOT NULL REFERENCES custom_calendars(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, event_date TEXT NOT NULL, start_time TEXT NOT NULL, end_time TEXT NOT NULL, location TEXT NOT NULL, description TEXT NOT NULL, created_at BIGINT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS custom_events_calendar_date_idx ON custom_events(calendar_id, event_date)`,
 // Per-user overrides for connected calendars, keyed by the account id (connection id + encoded provider calendar id). NULL keeps the provider's name or the connection color.
 // One Calendly account per elo user, used only to publish free-time links; tokens are encrypted like the calendar connections.
 `CREATE TABLE IF NOT EXISTS calendly_connections (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, calendly_user_uri TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, scheduling_url TEXT NOT NULL, access_token TEXT NOT NULL, refresh_token TEXT NOT NULL, expires_at BIGINT NOT NULL)`,
 // Native booking links: the token is looked up by hash and kept encrypted so the owner can copy the link again.
 `CREATE TABLE IF NOT EXISTS booking_links (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash TEXT NOT NULL UNIQUE, token TEXT NOT NULL, title TEXT NOT NULL, duration INTEGER NOT NULL, date_from TEXT NOT NULL, date_to TEXT NOT NULL, work_start TEXT NOT NULL, work_end TEXT NOT NULL, weekdays_only INTEGER NOT NULL, account_id TEXT NOT NULL, locale TEXT NOT NULL, created_at BIGINT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS booking_links_user_idx ON booking_links(user_id)`,
 // Short-lived lock so two visitors cannot take the same slot at the same moment.
 // Replaced by booking_holds, which also store the end of the slot.
 `DROP TABLE IF EXISTS booking_locks`,
 `CREATE TABLE IF NOT EXISTS booking_holds (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_date TEXT NOT NULL, start_time TEXT NOT NULL, end_time TEXT NOT NULL, expires_at BIGINT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS booking_holds_owner_idx ON booking_holds(user_id, event_date)`,
 `CREATE TABLE IF NOT EXISTS booking_owner_locks (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, expires_at BIGINT NOT NULL)`,
 // Bookings waiting for the owner's approval. A pending request holds its slot until it is answered or expires (at the start of the slot or after 48 h);
 // answered and expired requests are deleted, so the booker's name and e-mail are kept only while needed.
 `CREATE TABLE IF NOT EXISTS booking_requests (id TEXT PRIMARY KEY, link_id TEXT NOT NULL REFERENCES booking_links(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, email TEXT NOT NULL, note TEXT NOT NULL, event_date TEXT NOT NULL, start_time TEXT NOT NULL, end_time TEXT NOT NULL, status TEXT NOT NULL, expires_at BIGINT NOT NULL, created_at BIGINT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS booking_requests_owner_idx ON booking_requests(user_id, event_date)`,
 `CREATE TABLE IF NOT EXISTS calendar_preferences (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, calendar_key TEXT NOT NULL, name TEXT, hue INTEGER, hidden INTEGER NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL, PRIMARY KEY (user_id, calendar_key))`,
];
// Columns added after a table first shipped. Neither SQLite nor every PostgreSQL path offers one portable ADD COLUMN IF NOT EXISTS, so a column that already exists is skipped by its error.
export const alterations = [
 // Calendar colors moved from a fixed set of wheel hues to any #rrggbb; `hue` stays readable for preferences saved before.
 `ALTER TABLE calendar_preferences ADD COLUMN color TEXT`,
 // Links created before approval existed keep booking straight into the calendar.
 `ALTER TABLE booking_links ADD COLUMN requires_approval INTEGER NOT NULL DEFAULT 0`,
 // Rolling links keep how many days ahead they open (0 is a link with fixed dates); links created before stay fixed.
 `ALTER TABLE booking_links ADD COLUMN rolling_days INTEGER NOT NULL DEFAULT 0`,
];
type Run = (sql: string) => Promise<unknown>;
export async function applySchema(run: Run) {
  for (const statement of schema) await run(statement);
  for (const statement of alterations) {
    try { await run(statement); }
    catch (error) { if (!/duplicate column|already exists/i.test(error instanceof Error ? error.message : String(error))) throw error; }
  }
}
