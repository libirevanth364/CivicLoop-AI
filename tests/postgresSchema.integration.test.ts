import 'dotenv/config';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import pg from 'pg';

const { Pool } = pg;
const connectionString = process.env.TEST_DATABASE_URL;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationCli = path.join(root, 'node_modules', 'node-pg-migrate', 'bin', 'node-pg-migrate.js');

function runMigration(action: 'up' | 'down', schema: string): void {
  const result = spawnSync(process.execPath, [
    migrationCli,
    action,
    '-m', path.join(root, 'migrations'),
    '--schema', schema,
    '--migrations-schema', schema,
    '--database-url-var', 'TEST_DATABASE_URL',
  ], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `Migration ${action} failed. ${result.stderr || result.stdout}`);
}

test('initial schema applies constraints and rolls back on an isolated schema', {
  skip: !connectionString ? 'Set TEST_DATABASE_URL to an isolated PostgreSQL test database.' : false,
}, async () => {
  const schema = `civicloop_test_${randomUUID().replaceAll('-', '')}`;
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  let migrated = false;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    runMigration('up', schema);
    migrated = true;
    await client.query(`SET search_path TO "${schema}"`);

    const tables = await client.query<{ table_name: string }>(
      'SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = \'BASE TABLE\'',
      [schema]
    );
    const names = new Set(tables.rows.map((row) => row.table_name));
    for (const name of [
      'users','departments','recurrence_clusters','complaints','cluster_complaints',
      'complaint_assignments','work_orders','inspections','inspection_tasks',
      'follow_up_checks','notifications','notification_reads','audit_logs',
    ]) assert.ok(names.has(name), `Missing migrated table ${name}`);

    await client.query('INSERT INTO users(firebase_uid) VALUES ($1),($2)', ['citizen-test','engineer-test']);
    await client.query('INSERT INTO departments(code,name) VALUES ($1,$2)', ['roads','Roads & Bridges Department']);
    await client.query(`INSERT INTO recurrence_clusters
      (id,title,category,area,zone,ward,latitude,longitude,radius_meters,recurrence_count,first_reported_at,last_reported_at,status,priority_score,priority_breakdown)
      VALUES ('cluster-test','Test','Potholes & Road Damage','Test area','Test zone',1,13,80,300,1,now(),now(),'chronic_active',10,'{"total":10}'::jsonb)`);
    await client.query(`INSERT INTO complaints
      (id,citizen_uid,category,title,description,original_language,area,zone,ward,latitude,longitude,created_at,severity,status,cluster_id)
      VALUES ('complaint-test','citizen-test','Potholes & Road Damage','Test','Test fixture','en','Test area','Test zone',1,13,80,now(),'low','reported','cluster-test')`);
    await client.query('INSERT INTO cluster_complaints(cluster_id,complaint_id) VALUES ($1,$2)', ['cluster-test','complaint-test']);
    await client.query('INSERT INTO complaint_assignments(id,complaint_id,department_code) VALUES ($1,$2,$3)', ['assignment-test','complaint-test','roads']);
    await assert.rejects(
      client.query(`INSERT INTO complaints
        (id,citizen_uid,category,title,description,original_language,area,zone,ward,latitude,longitude,created_at,severity,status,cluster_id)
        VALUES ('bad-fk','citizen-test','Potholes & Road Damage','Test','Test','en','Area','Zone',1,13,80,now(),'low','reported','absent')`),
      /foreign key/i
    );
    await assert.rejects(
      client.query(`INSERT INTO inspections
        (id,cluster_id,inspection_date,inspector_name,inspector_designation,inspection_findings,water_flow_clearance_observed,silt_level_cm,approval_status,verified_at)
        VALUES ('bad-approval','cluster-test',now(),'Engineer','engineer','Test',false,15,'approved_verified',now())`),
      /check constraint/i
    );

    await client.query('INSERT INTO notifications(id,type,title,message,created_at,severity) VALUES ($1,$2,$3,$4,now(),$5)', ['notification-test','system_alert','Test','Test','info']);
    await client.query('INSERT INTO notification_reads(notification_id,firebase_uid) VALUES ($1,$2),($1,$3)', ['notification-test','citizen-test','engineer-test']);
    const readCount = await client.query('SELECT count(*)::int AS count FROM notification_reads WHERE notification_id = $1', ['notification-test']);
    assert.equal(readCount.rows[0].count, 2, 'read state is isolated per user');

    await client.query('BEGIN');
    await client.query('INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,details) VALUES ($1,now(),$2,$3,$4,$5,$6)', ['rollback-test','complaint','complaint-test','test','engineer-test','Test']);
    await client.query('ROLLBACK');
    const rolledBack = await client.query('SELECT count(*)::int AS count FROM audit_logs WHERE id = $1', ['rollback-test']);
    assert.equal(rolledBack.rows[0].count, 0, 'transaction rollback removes the write');

    await client.query(`SET search_path TO "${schema}"`);
    runMigration('down', schema);
    migrated = false;
    const afterRollback = await client.query('SELECT to_regclass($1) AS table_name', [`${schema}.recurrence_clusters`]);
    assert.equal(afterRollback.rows[0].table_name, null);
  } finally {
    if (migrated) {
      try { runMigration('down', schema); } catch { /* the disposable schema is dropped below */ }
    }
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    client.release();
    await pool.end();
  }
});
