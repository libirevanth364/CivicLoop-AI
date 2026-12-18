import 'dotenv/config';
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import pg from 'pg';
import { runner } from 'node-pg-migrate';
import {
  ComplaintNotFoundError,
  ComplaintRepository,
  InvalidComplaintTransitionError,
} from '../src/db/complaintRepository';
import type { CivicNotification, Complaint, InspectionRecord, InspectionTask, RecurrenceCluster, RepairRecord } from '../src/types';

const { Pool } = pg;
const connectionString = process.env.TEST_DATABASE_URL;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('repository surfaces a real PostgreSQL connection failure without a fallback', async () => {
  const unreachablePool = new Pool({
    connectionString: 'postgresql://civicloop_test:invalid@127.0.0.1:1/civicloop_unreachable',
    connectionTimeoutMillis: 300,
  });
  try {
    const repository = new ComplaintRepository(unreachablePool);
    await assert.rejects(repository.listAll(), /ECONNREFUSED/);
  } finally {
    await unreachablePool.end();
  }
});

async function runMigration(action: 'up' | 'down', schema: string): Promise<void> {
  await runner({
    databaseUrl: connectionString!,
    direction: action,
    dir: path.join(root, 'migrations'),
    schema,
    migrationsSchema: schema,
    migrationsTable: 'pgmigrations',
    createSchema: true,
    createMigrationsSchema: true,
    count: action === 'down' ? Infinity : undefined,
    log: () => undefined,
  });
}

function fixture(): { complaint: Complaint; cluster: RecurrenceCluster } {
  const now = new Date().toISOString();
  const complaint: Complaint = {
    id: `complaint-${randomUUID()}`,
    citizenUid: `citizen-${randomUUID()}`,
    category: 'Potholes & Road Damage',
    title: 'Road damage near test location',
    description: 'A pothole is present in the roadway.',
    originalLanguage: 'en',
    englishTranslation: 'A pothole is present in the roadway.',
    area: 'Synthetic integration fixture',
    zone: 'Test zone',
    ward: 1,
    landmark: '',
    latitude: 13,
    longitude: 80,
    createdAt: now,
    severity: 'medium',
    status: 'reported',
    clusterId: `cluster-${randomUUID()}`,
    assignedDepartment: 'Roads & Bridges Department',
    assignedTeam: 'Road repair team',
    priorityReason: 'Synthetic integration fixture',
  };
  const cluster: RecurrenceCluster = {
    id: complaint.clusterId!,
    title: 'Synthetic cluster',
    category: complaint.category,
    area: complaint.area,
    zone: complaint.zone,
    ward: complaint.ward,
    latitude: complaint.latitude,
    longitude: complaint.longitude,
    radiusMeters: 300,
    complaintIds: [complaint.id],
    recurrenceCount: 1,
    firstReportedAt: now,
    lastReportedAt: now,
    status: 'chronic_active',
    priorityScore: 30,
    priorityBreakdown: {
      recurrencePoints: 10,
      severityPoints: 20,
      durationPoints: 2,
      vulnerabilityModifier: 5,
      total: 37,
      rationale: 'Synthetic integration fixture',
    },
    repairs: [],
    inspections: [],
    isPostRepairRecurrence: false,
    assignedDepartment: complaint.assignedDepartment,
    assignedTeam: complaint.assignedTeam,
  };
  return { complaint, cluster };
}

function taskFixture(cluster:RecurrenceCluster,id=`task-${randomUUID()}`):InspectionTask {
  return {id,clusterId:cluster.id,title:'Inspect synthetic complaint',category:cluster.category,location:cluster.area,zone:cluster.zone,ward:cluster.ward,suspectedIssue:'Road surface damage',previousRepairsSummary:'None',evidenceSummary:'Synthetic test record',suggestedChecklist:['Inspect surface'],assignedDepartment:'Roads & Bridges Department',assignedTeam:'Road crew',dueDate:new Date(Date.now()+86400000).toISOString(),status:'pending',createdAt:new Date().toISOString()};
}
function notificationFixture(cluster:RecurrenceCluster,id=`notification-${randomUUID()}`):CivicNotification {
  return {id,type:'inspection_due',title:'Inspection due',message:'Synthetic notification',clusterId:cluster.id,timestamp:new Date().toISOString(),read:false,severity:'info'};
}

test('complaint persistence, ownership filtering, status transitions and rollback use PostgreSQL', {
  skip: !connectionString ? 'Set TEST_DATABASE_URL to an isolated PostgreSQL test database.' : false,
}, async () => {
  const schema = `civicloop_complaints_${randomUUID().replaceAll('-', '')}`;
  const adminPool = new Pool({ connectionString });
  let pool: pg.Pool | undefined;
  let restartedPool: pg.Pool | undefined;
  let migrated = false;
  try {
    await adminPool.query(`CREATE SCHEMA "${schema}"`);
    await runMigration('up', schema);
    migrated = true;
    pool = new Pool({ connectionString, options: `-c search_path=${schema}` });
    const repository = new ComplaintRepository(pool);
    const { complaint, cluster } = fixture();

    assert.deepEqual(await repository.findMissingIds([complaint.id]), [complaint.id]);
    const initialTask=taskFixture(cluster), initialNotification=notificationFixture(cluster);
    await repository.create(complaint, cluster, complaint.citizenUid!,[initialTask],[initialNotification]);
    assert.deepEqual(await repository.findMissingIds([complaint.id]), []);
    await assert.rejects(
      repository.create(complaint, cluster, complaint.citizenUid!),
      /duplicate key|unique constraint/i
    );
    const afterConflict = await repository.getById(complaint.id);
    assert.equal(afterConflict?.status, 'reported', 'a duplicate create leaves the original record intact');
    const ownedComplaints = await repository.listForCitizen(complaint.citizenUid!);
    assert.equal(ownedComplaints.length, 1);
    assert.equal(ownedComplaints[0].id, complaint.id);
    assert.equal(ownedComplaints[0].status, 'reported');
    assert.equal(ownedComplaints[0].assignedDepartment, complaint.assignedDepartment);
    assert.deepEqual(await repository.listForCitizen('different-citizen'), []);
    assert.equal((await repository.getById(complaint.id, 'different-citizen')), undefined);
    assert.equal((await repository.getById(complaint.id, complaint.citizenUid!))?.id, complaint.id);

    const brokenRepair:RepairRecord={id:`repair-rollback-${randomUUID()}`,officerUid:'officer-integration',interventionDate:new Date().toISOString(),officerName:'Test Officer',officerDesignation:'officer',workType:'Test',description:'Expected rollback',workCompletedAt:new Date().toISOString()};
    const repeatedDay=[7,7,90].map((checkDay,index)=>({id:`rollback-followup-${index}-${randomUUID()}`,clusterId:cluster.id,repairId:brokenRepair.id,checkDay:checkDay as 7|30|90,dueDate:new Date().toISOString(),status:'scheduled' as const}));
    await assert.rejects(repository.recordRepair(cluster.id,brokenRepair,repeatedDay,'officer-integration',taskFixture(cluster),notificationFixture(cluster),undefined));
    assert.equal((await pool.query('SELECT 1 FROM work_orders WHERE id=$1',[brokenRepair.id])).rowCount,0,'failed repair transaction rolls back its work order');
    assert.equal((await repository.getById(complaint.id))?.status,'reported','failed repair transaction leaves complaint status unchanged');

    restartedPool = new Pool({
      connectionString,
      options: `-c search_path=${schema}`,
    });
    const restartedRepository = new ComplaintRepository(restartedPool);
    try {
      assert.equal((await restartedRepository.getById(complaint.id))?.id, complaint.id);
      assert.equal((await restartedRepository.listInspectionTasks()).some((task)=>task.id===initialTask.id),true);
      assert.equal((await restartedRepository.listNotifications(complaint.citizenUid!)).some((item)=>item.id===initialNotification.id),true);
      assert.equal(await restartedRepository.markNotificationRead(initialNotification.id,complaint.citizenUid!),true);
      assert.equal((await restartedRepository.listNotifications(complaint.citizenUid!)).find((item)=>item.id===initialNotification.id)?.read,true);
      const updated = await restartedRepository.updateStatus(complaint.id, 'triaged', 'officer-integration');
      assert.equal(updated.status, 'triaged');
      const now = new Date().toISOString();
      const repair: RepairRecord = { id: `repair-${randomUUID()}`, officerUid: 'officer-integration', interventionDate: now, officerName: 'Test Officer', officerDesignation: 'officer', workType: 'Pothole repair', description: 'Synthetic repair', estimatedCostINR: 100, workCompletedAt: now };
      const followUps = ([7, 30, 90] as const).map((checkDay) => ({ id: `followup-${repair.id}-${checkDay}`, clusterId: cluster.id, repairId: repair.id, checkDay, dueDate: new Date(Date.now() + checkDay * 86400000).toISOString(), status: 'scheduled' as const, notes: 'Synthetic integration follow-up' }));
      const repairTask=taskFixture(cluster), repairNotification=notificationFixture(cluster);
      await restartedRepository.recordRepair(cluster.id, repair, followUps, 'officer-integration',repairTask,repairNotification,undefined);
      const repairRows = await restartedPool.query('SELECT id FROM work_orders WHERE id=$1', [repair.id]);
      assert.equal(repairRows.rowCount, 1);
      assert.equal((await restartedPool.query('SELECT count(*)::int AS count FROM follow_up_checks WHERE work_order_id=$1', [repair.id])).rows[0].count, 3);
      assert.equal((await restartedRepository.getById(complaint.id))?.status, 'work_completed_pending_inspection');
      const brokenInspection:InspectionRecord={id:`inspection-rollback-${randomUUID()}`,inspectorUid:'engineer-integration',inspectionDate:now,inspectorName:'Test Engineer',inspectorDesignation:'engineer',inspectionFindings:'Synthetic rollback',waterFlowClearanceObserved:true,siltLevelCM:3,approvalStatus:'approved_verified',afterPhotoUrl:'',verifiedAt:now};
      const invalidNotification={...notificationFixture(cluster),type:'invalid_type'} as unknown as CivicNotification;
      await assert.rejects(restartedRepository.recordInspection(cluster.id,brokenInspection,'engineer-integration',invalidNotification,undefined));
      assert.equal((await restartedPool.query('SELECT 1 FROM inspections WHERE id=$1',[brokenInspection.id])).rowCount,0,'notification failure rolls back the inspection insert');
      assert.equal((await restartedRepository.getById(complaint.id))?.status,'work_completed_pending_inspection','failed inspection transaction leaves complaint status unchanged');
      assert.equal((await restartedRepository.listInspectionTasks()).find((task)=>task.id===repairTask.id)?.status,'pending','failed inspection transaction rolls back task completion');
      const inspection: InspectionRecord = { id: `inspection-${randomUUID()}`, inspectorUid: 'engineer-integration', inspectionDate: now, inspectorName: 'Test Engineer', inspectorDesignation: 'engineer', inspectionFindings: 'Flow clear; silt within accepted threshold.', waterFlowClearanceObserved: true, siltLevelCM: 3, approvalStatus: 'approved_verified', afterPhotoUrl: '', verifiedAt: now };
      const inspectionNotification=notificationFixture(cluster);
      await restartedRepository.recordInspection(cluster.id, inspection, 'engineer-integration',inspectionNotification,undefined);
      assert.equal((await restartedPool.query('SELECT id FROM inspections WHERE id=$1', [inspection.id])).rowCount, 1);
      const records = await restartedRepository.listOperationalRecords();
      assert.equal(records.get(cluster.id)?.repairs[0]?.id, repair.id);
      assert.equal(records.get(cluster.id)?.inspections[0]?.id, inspection.id);
      const loadedCluster=(await restartedRepository.listClusters()).find((item)=>item.id===cluster.id);
      assert.equal(loadedCluster?.status,'verified_resolved');
      assert.deepEqual(loadedCluster?.complaintIds,[complaint.id]);
      assert.equal(loadedCluster?.inspectionTasks?.find((task)=>task.id===repairTask.id)?.status,'completed');
      assert.equal((await restartedRepository.listInspectionTasks()).find((task)=>task.id===initialTask.id)?.status,'completed');
      assert.equal((await restartedRepository.getById(complaint.id))?.status, 'verified_resolved');
      assert.equal((await restartedRepository.getById(complaint.id))?.status,'verified_resolved','failed inspection transaction leaves resolution intact');
      const audit=await restartedRepository.listAuditLogs();
      assert.equal(audit.some((entry)=>entry.entityId===repair.id),true);
      assert.equal(audit.some((entry)=>entry.entityId===inspection.id),true);
      await assert.rejects(
        restartedRepository.updateStatus(complaint.id, 'triaged', 'officer-integration'),
        InvalidComplaintTransitionError
      );
      await assert.rejects(
        restartedRepository.updateStatus('missing-complaint', 'triaged', 'officer-integration'),
        ComplaintNotFoundError
      );
    } finally {
      await restartedPool.end();
      restartedPool = undefined;
    }

    const invalid = fixture();
    invalid.complaint.category = 'not-a-database-category' as Complaint['category'];
    await assert.rejects(repository.create(invalid.complaint, invalid.cluster, invalid.complaint.citizenUid!));
    const rollbackCounts = await pool.query<{ count: number }>(
      `SELECT (SELECT count(*) FROM users WHERE firebase_uid=$1)::int AS count`,
      [invalid.complaint.citizenUid]
    );
    assert.equal(rollbackCounts.rows[0].count, 0, 'failed create rolled back its user insert');
    const clusterAfterRollback = await pool.query('SELECT 1 FROM recurrence_clusters WHERE id=$1', [invalid.cluster.id]);
    assert.equal(clusterAfterRollback.rowCount, 0, 'failed create rolled back its cluster insert');
    const persisted = await repository.getById(complaint.id);
    assert.equal(persisted?.status, 'verified_resolved');
  } finally {
    await restartedPool?.end();
    await pool?.end();
    if (migrated) {
      try { await runMigration('down', schema); } catch { /* the isolated schema is dropped below */ }
    }
    await adminPool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminPool.end();
  }
});
