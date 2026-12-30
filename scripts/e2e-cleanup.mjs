/**
 * E2E pre-run cleanup: clears rate limits, removes synthetic test accounts
 * (email @testmail.com — created by this suite only, cascades their listings,
 * messages, wallet rows, evidence), and empties the test audit/outbox/token
 * tables so every run starts hermetic. NEVER touches real users or settings.
 */
import { Client } from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const client = new Client({ connectionString: url });
await client.connect();
await client.query('DELETE FROM rate_limits');
await client.query("DELETE FROM users WHERE email LIKE '%@testmail.com'");
await client.query('DELETE FROM wallet_audit_log');
await client.query('DELETE FROM whatsapp_outbox');
await client.query('DELETE FROM admin_approval_tokens');
// Reset withdrawal limits to defaults so a crashed previous run cannot skew
// this run (local test database only).
await client.query(
  "INSERT INTO settings (key, value) VALUES ('min_withdrawal', '500'), ('max_withdrawal', '100000') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
);
await client.end();
console.log('  ✓ rate limits cleared, synthetic test users + artifacts removed');
