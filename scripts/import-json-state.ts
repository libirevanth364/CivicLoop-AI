import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import type { PoolClient } from 'pg';
import { getPool } from '../src/db/pool';

type Row = Record<string, unknown>;
type State = {
  complaints: Row[];
  clusters: Row[];
  inspectionTasks?: Row[];
  notifications?: Row[];
  auditLogs?: Row[];
};

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const validateOnly = args.includes('--validate-only');
const repairLegacyClusterLinks = args.includes('--repair-legacy-cluster-links');
const fileIndex = args.indexOf('--file');
const sourcePath = path.resolve(fileIndex >= 0 ? args[fileIndex + 1] || '' : '.civicloop_state.json');
const report: { source: string; dryRun: boolean; counts: Record<string, number>; before: Record<string, number>; after: Record<string, number>; repairs: Array<{ clusterId: string; from: string; to: string }>; errors: string[] } = {
  source: sourcePath,
  dryRun,
  counts: {},
  before: {},
  after: {},
  repairs: [],
  errors: [],
};

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function arrayField(value: Row, key: string, errors: string[], required = false): Row[] {
  const entries = value[key];
  if (entries === undefined && required) {
    errors.push(`${key} is required and must be an array.`);
    return [];
  }
  if (entries === undefined) return [];
  if (!Array.isArray(entries)) {
    errors.push(`${key} must be an array.`);
    return [];
  }
  const rows: Row[] = [];
  entries.forEach((entry, index) => {
    if (!isRow(entry)) errors.push(`${key}[${index}] must be an object.`);
    else rows.push(entry);
  });
  return rows;
}

function validDate(value: unknown): boolean {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function validateRow(row: Row, label: string, errors: string[]): void {
  if (typeof row.id !== 'string' || row.id.trim() === '') errors.push(`${label} has a missing or invalid id.`);
  for (const key of ['createdAt', 'timestamp', 'firstReportedAt', 'lastReportedAt', 'interventionDate', 'inspectionDate', 'workCompletedAt', 'verifiedAt', 'dueDate']) {
    if (key in row && row[key] !== undefined && !validDate(row[key])) errors.push(`${label} ${String(row.id)} has an invalid ${key}.`);
  }
}

function requiredFields(rows: Row[], fields: string[], label: string, errors: string[]): void {
  rows.forEach((row, index) => {
    for (const field of fields) {
      if (!(field in row) || row[field] === null || row[field] === undefined) errors.push(`${label}[${index}] is missing ${field}.`);
    }
  });
}

function fieldTypes(
  rows: Row[],
  label: string,
  strings: string[],
  numbers: string[],
  booleans: string[],
  errors: string[]
): void {
  rows.forEach((row, index) => {
    for (const field of strings) if (typeof row[field] !== 'string') errors.push(`${label}[${index}].${field} must be a string.`);
    for (const field of numbers) if (typeof row[field] !== 'number' || !Number.isFinite(row[field] as number)) errors.push(`${label}[${index}].${field} must be a finite number.`);
    for (const field of booleans) if (typeof row[field] !== 'boolean') errors.push(`${label}[${index}].${field} must be a boolean.`);
  });
}

function optionalTypes(rows: Row[], label: string, strings: string[], numbers: string[], errors: string[]): void {
  rows.forEach((row, index) => {
    for (const field of strings) if (row[field] !== undefined && row[field] !== null && typeof row[field] !== 'string') errors.push(`${label}[${index}].${field} must be a string when provided.`);
    for (const field of numbers) if (row[field] !== undefined && row[field] !== null && (typeof row[field] !== 'number' || !Number.isFinite(row[field] as number))) errors.push(`${label}[${index}].${field} must be a finite number when provided.`);
  });
}

function codeForDepartment(name: unknown): string | null {
  if (typeof name !== 'string' || name.trim() === '') return null;
  return name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function json(value: unknown): string | null {
  return value === undefined || value === null ? null : JSON.stringify(value);
}

function repairUnambiguousLegacyClusterLinks(state: State): void {
  const complaintsById = new Set(state.complaints.map((complaint) => complaint.id).filter((id): id is string => typeof id === 'string'));
  for (const cluster of state.clusters) {
    if (!Array.isArray(cluster.complaintIds)) continue;
    cluster.complaintIds = cluster.complaintIds.map((value) => {
      if (typeof value !== 'string' || complaintsById.has(value)) return value;
      const shortId = value.match(/^COMP-CHN-(\d+)$/);
      if (!shortId || typeof cluster.id !== 'string') return value;
      const candidates = state.complaints.filter((complaint) => {
        if (complaint.clusterId !== cluster.id || typeof complaint.id !== 'string') return false;
        const canonicalId = complaint.id.match(/^COMP-CHN-\d{4}-(\d+)$/);
        return canonicalId !== null && Number(canonicalId[1]) === Number(shortId[1]);
      });
      if (candidates.length !== 1 || typeof candidates[0].id !== 'string') return value;
      const canonicalId = candidates[0].id;
      report.repairs.push({ clusterId: cluster.id, from: value, to: canonicalId });
      return canonicalId;
    });
  }
}

async function run(): Promise<void> {
  if (!fs.existsSync(sourcePath)) throw new Error(`Source state file not found: ${sourcePath}`);
  const parsed: unknown = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  if (!isRow(parsed)) throw new Error('Source state must be a JSON object.');
  const errors = report.errors;
  const clusters = arrayField(parsed, 'clusters', errors, true);
  const topLevelTasks = arrayField(parsed, 'inspectionTasks', errors);
  const tasksById = new Map<string, Row>(topLevelTasks.filter((task): task is Row & { id: string } => typeof task.id === 'string').map((task) => [task.id as string, task]));
  for (const cluster of clusters) {
    if (cluster.inspectionTasks === undefined) continue;
    if (!Array.isArray(cluster.inspectionTasks)) {
      errors.push(`Cluster ${String(cluster.id)} inspectionTasks must be an array when provided.`);
      continue;
    }
    for (const item of cluster.inspectionTasks) {
      if (!isRow(item)) {
        errors.push(`Cluster ${String(cluster.id)} contains a non-object inspection task.`);
        continue;
      }
      if (typeof item.id !== 'string') {
        errors.push(`Cluster ${String(cluster.id)} contains an inspection task without a valid id.`);
        continue;
      }
      const existing = tasksById.get(item.id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(item)) errors.push(`Top-level and cluster inspection task ${item.id} records conflict.`);
      else if (!existing) tasksById.set(item.id, item);
    }
  }
  const state: State = {
    complaints: arrayField(parsed, 'complaints', errors, true),
    clusters,
    inspectionTasks: [...tasksById.values()],
    notifications: arrayField(parsed, 'notifications', errors),
    auditLogs: arrayField(parsed, 'auditLogs', errors),
  };
  if (repairLegacyClusterLinks) repairUnambiguousLegacyClusterLinks(state);

  const allIds = new Map<string, Set<string>>();
  const checkIds = (table: string, rows: Row[], label: string) => {
    const ids = new Set<string>();
    rows.forEach((row, index) => {
      validateRow(row, `${label}[${index}]`, errors);
      if (typeof row.id === 'string') {
        if (ids.has(row.id)) errors.push(`Duplicate ${table} id: ${row.id}`);
        ids.add(row.id);
      }
    });
    allIds.set(table, ids);
  };
  checkIds('complaints', state.complaints, 'complaints');
  checkIds('clusters', state.clusters, 'clusters');
  checkIds('inspection_tasks', state.inspectionTasks || [], 'inspectionTasks');
  checkIds('notifications', state.notifications || [], 'notifications');
  checkIds('audit_logs', state.auditLogs || [], 'auditLogs');

  requiredFields(state.complaints, ['category','title','description','originalLanguage','area','zone','ward','latitude','longitude','createdAt','severity','status'], 'complaints', errors);
  requiredFields(state.clusters, ['title','category','area','zone','ward','latitude','longitude','radiusMeters','recurrenceCount','firstReportedAt','lastReportedAt','status','priorityScore','priorityBreakdown','repairs','inspections','isPostRepairRecurrence'], 'clusters', errors);
  requiredFields(state.inspectionTasks || [], ['clusterId','title','category','location','zone','ward','suggestedChecklist','dueDate','status','createdAt'], 'inspectionTasks', errors);
  requiredFields(state.notifications || [], ['type','title','message','timestamp','read','severity'], 'notifications', errors);
  requiredFields(state.auditLogs || [], ['timestamp','entityType','entityId','action','performedBy','details'], 'auditLogs', errors);
  fieldTypes(state.complaints, 'complaints', ['category','title','description','originalLanguage','area','zone','createdAt','severity','status'], ['ward','latitude','longitude'], [], errors);
  fieldTypes(state.clusters, 'clusters', ['title','category','area','zone','firstReportedAt','lastReportedAt','status'], ['ward','latitude','longitude','radiusMeters','recurrenceCount','priorityScore'], ['isPostRepairRecurrence'], errors);
  fieldTypes(state.inspectionTasks || [], 'inspectionTasks', ['clusterId','title','category','location','zone','dueDate','status','createdAt'], ['ward'], [], errors);
  fieldTypes(state.notifications || [], 'notifications', ['type','title','message','timestamp','severity'], [], ['read'], errors);
  fieldTypes(state.auditLogs || [], 'auditLogs', ['timestamp','entityType','entityId','action','performedBy','details'], [], [], errors);
  optionalTypes(state.complaints, 'complaints', ['citizenUid','englishTranslation','landmark','clusterId','photoUrl','citizenName','citizenPhone','assignedDepartment','assignedTeam','priorityReason','duplicateOfId','geocodingSource'], ['daysSincePreviousRepair'], errors);
  optionalTypes(state.clusters, 'clusters', ['assignedDepartment','assignedTeam','lastRepairedAt'], ['daysBetweenRepairAndRecurrence'], errors);
  optionalTypes(state.inspectionTasks || [], 'inspectionTasks', ['complaintId','assignedDepartment','assignedTeam','findings','approvalStatus','completedAt'], ['siltLevelCM'], errors);
  const categories = ['Waterlogging & Stormwater','Potholes & Road Damage','Sewage Overflow','Solid Waste / Canal Choking','Streetlight Outage','Fallen Tree / Hazard'];
  for (const c of state.complaints) {
    if (!categories.includes(String(c.category))) errors.push(`Complaint ${String(c.id)} has an invalid category.`);
    if (typeof c.latitude !== 'number' || !Number.isFinite(c.latitude) || c.latitude < -90 || c.latitude > 90) errors.push(`Complaint ${String(c.id)} has invalid latitude.`);
    if (typeof c.longitude !== 'number' || !Number.isFinite(c.longitude) || c.longitude < -180 || c.longitude > 180) errors.push(`Complaint ${String(c.id)} has invalid longitude.`);
    if (typeof c.ward !== 'number' || !Number.isInteger(c.ward) || c.ward < 1 || c.ward > 200) errors.push(`Complaint ${String(c.id)} has invalid ward.`);
    if (!['en','ta','tanglish'].includes(String(c.originalLanguage))) errors.push(`Complaint ${String(c.id)} has invalid originalLanguage.`);
    if (!['low','medium','high','critical'].includes(String(c.severity))) errors.push(`Complaint ${String(c.id)} has invalid severity.`);
  }

  const complaintIds = allIds.get('complaints')!;
  const clusterIds = allIds.get('clusters')!;
  for (const complaint of state.complaints) {
    if (typeof complaint.clusterId === 'string' && !clusterIds.has(complaint.clusterId)) errors.push(`Complaint ${String(complaint.id)} refers to missing cluster ${complaint.clusterId}.`);
    if (typeof complaint.duplicateOfId === 'string' && !complaintIds.has(complaint.duplicateOfId)) errors.push(`Complaint ${String(complaint.id)} refers to missing duplicate ${complaint.duplicateOfId}.`);
    if (complaint.citizenUid !== undefined && complaint.citizenUid !== null && (typeof complaint.citizenUid !== 'string' || !complaint.citizenUid.trim())) errors.push(`Complaint ${String(complaint.id)} has an invalid citizenUid.`);
  }
  for (const cluster of state.clusters) {
    if (!categories.includes(String(cluster.category))) errors.push(`Cluster ${String(cluster.id)} has an invalid category.`);
    if (!Array.isArray(cluster.complaintIds)) errors.push(`Cluster ${String(cluster.id)} complaintIds must be an array.`);
    else {
      const linkedIds = new Set<string>();
      for (const id of cluster.complaintIds) {
        if (typeof id === 'string' && linkedIds.has(id)) errors.push(`Cluster ${String(cluster.id)} contains duplicate complaint link ${id}.`);
        if (typeof id === 'string') linkedIds.add(id);
        if (typeof id !== 'string' || !complaintIds.has(id)) errors.push(`Cluster ${String(cluster.id)} refers to missing complaint ${String(id)}.`);
        else {
          const complaint = state.complaints.find((item) => item.id === id);
          if (complaint?.clusterId !== cluster.id) errors.push(`Cluster/complaint link mismatch for ${id} and ${String(cluster.id)}.`);
        }
      }
    }
    if (typeof cluster.latitude !== 'number' || !Number.isFinite(cluster.latitude) || cluster.latitude < -90 || cluster.latitude > 90) errors.push(`Cluster ${String(cluster.id)} has invalid latitude.`);
    if (typeof cluster.longitude !== 'number' || !Number.isFinite(cluster.longitude) || cluster.longitude < -180 || cluster.longitude > 180) errors.push(`Cluster ${String(cluster.id)} has invalid longitude.`);
    if (!Array.isArray(cluster.repairs)) errors.push(`Cluster ${String(cluster.id)} repairs must be an array.`);
    if (!Array.isArray(cluster.inspections)) errors.push(`Cluster ${String(cluster.id)} inspections must be an array.`);
    if ('followUpChecks' in cluster && !Array.isArray(cluster.followUpChecks)) errors.push(`Cluster ${String(cluster.id)} followUpChecks must be an array when provided.`);
    if (Array.isArray(cluster.repairs)) for (const [index, item] of cluster.repairs.entries()) {
      const repair = isRow(item) ? item : {};
      validateRow(repair, `cluster ${String(cluster.id)} repair[${index}]`, errors);
      requiredFields([repair], ['officerName','officerDesignation','workType','description','workCompletedAt'], `cluster ${String(cluster.id)} repairs`, errors);
      fieldTypes([repair], `cluster ${String(cluster.id)} repairs`, ['officerName','officerDesignation','workType','description','workCompletedAt'], [], [], errors);
    }
    if (Array.isArray(cluster.inspections)) for (const [index, item] of cluster.inspections.entries()) {
      const inspection = isRow(item) ? item : {};
      validateRow(inspection, `cluster ${String(cluster.id)} inspection[${index}]`, errors);
      requiredFields([inspection], ['inspectorName','inspectorDesignation','inspectionFindings','waterFlowClearanceObserved','siltLevelCM','approvalStatus','afterPhotoUrl','verifiedAt'], `cluster ${String(cluster.id)} inspections`, errors);
      fieldTypes([inspection], `cluster ${String(cluster.id)} inspections`, ['inspectorName','inspectorDesignation','inspectionFindings','approvalStatus','afterPhotoUrl','verifiedAt'], ['siltLevelCM'], ['waterFlowClearanceObserved'], errors);
    }
  }
  for (const task of state.inspectionTasks || []) {
    if (!categories.includes(String(task.category))) errors.push(`Inspection task ${String(task.id)} has an invalid category.`);
    if (typeof task.clusterId !== 'string' || !clusterIds.has(task.clusterId)) errors.push(`Inspection task ${String(task.id)} refers to a missing cluster.`);
    if ('complaintId' in task && task.complaintId != null && typeof task.complaintId !== 'string') errors.push(`Inspection task ${String(task.id)} has an invalid complaintId.`);
    if (typeof task.complaintId === 'string' && !complaintIds.has(task.complaintId)) errors.push(`Inspection task ${String(task.id)} refers to a missing complaint.`);
  }
  for (const complaint of state.complaints) {
    if (typeof complaint.clusterId === 'string') {
      const cluster = state.clusters.find((item) => item.id === complaint.clusterId);
      if (cluster && Array.isArray(cluster.complaintIds) && !cluster.complaintIds.includes(complaint.id)) errors.push(`Complaint/cluster link mismatch for ${String(complaint.id)} and ${complaint.clusterId}.`);
    }
  }
  for (const notification of state.notifications || []) {
    if (typeof notification.clusterId === 'string' && !clusterIds.has(notification.clusterId)) errors.push(`Notification ${String(notification.id)} refers to a missing cluster.`);
    if (typeof notification.complaintId === 'string' && !complaintIds.has(notification.complaintId)) errors.push(`Notification ${String(notification.id)} refers to a missing complaint.`);
  }
  const repairIds = new Set<string>();
  for (const cluster of state.clusters) for (const repair of Array.isArray(cluster.repairs) ? cluster.repairs : []) {
    if (isRow(repair) && typeof repair.id === 'string') {
      if (repairIds.has(repair.id)) errors.push(`Duplicate work order id: ${repair.id}`);
      repairIds.add(repair.id);
    }
  }
  const followUpIds = new Set<string>();
  for (const cluster of state.clusters) for (const followUp of Array.isArray(cluster.followUpChecks) ? cluster.followUpChecks : []) {
    if (!isRow(followUp)) {
      errors.push(`Cluster ${String(cluster.id)} contains a malformed follow-up check.`);
      continue;
    }
    validateRow(followUp, `cluster ${String(cluster.id)} follow-up`, errors);
    requiredFields([followUp], ['repairId','checkDay','dueDate','status'], `cluster ${String(cluster.id)} follow-up`, errors);
    if (typeof followUp.id === 'string') {
      if (followUpIds.has(followUp.id)) errors.push(`Duplicate follow-up id: ${followUp.id}`);
      followUpIds.add(followUp.id);
    }
    if (typeof followUp.repairId !== 'string' || !repairIds.has(followUp.repairId)) errors.push(`Follow-up ${String(followUp.id)} refers to a missing work order.`);
    if (followUp.clusterId !== undefined && followUp.clusterId !== cluster.id) errors.push(`Follow-up ${String(followUp.id)} cluster reference does not match its parent.`);
    if (![7,30,90].includes(Number(followUp.checkDay))) errors.push(`Follow-up ${String(followUp.id)} has invalid checkDay.`);
    if (!['scheduled','monitored','breached','passed'].includes(String(followUp.status))) errors.push(`Follow-up ${String(followUp.id)} has invalid status.`);
  }

  report.counts = {
    complaints: state.complaints.length,
    clusters: state.clusters.length,
    cluster_complaints: state.clusters.reduce((sum, cluster) => sum + (Array.isArray(cluster.complaintIds) ? cluster.complaintIds.length : 0), 0),
    complaint_assignments: state.complaints.filter((item) => typeof item.assignedDepartment === 'string').length,
    work_orders: state.clusters.reduce((sum, cluster) => sum + (Array.isArray(cluster.repairs) ? cluster.repairs.length : 0), 0),
    inspections: state.clusters.reduce((sum, cluster) => sum + (Array.isArray(cluster.inspections) ? cluster.inspections.length : 0), 0),
    inspection_tasks: state.inspectionTasks?.length || 0,
    follow_up_checks: state.clusters.reduce((sum, cluster) => sum + (Array.isArray(cluster.followUpChecks) ? cluster.followUpChecks.length : 0), 0),
    notifications: state.notifications?.length || 0,
    audit_logs: state.auditLogs?.length || 0,
  };
  if (errors.length) {
    process.stderr.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = 2;
    return;
  }

  if (validateOnly) {
    process.stdout.write(`${JSON.stringify({ ...report, status: 'validation passed; database not accessed' }, null, 2)}\n`);
    return;
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tables = ['users','departments','complaints','recurrence_clusters','cluster_complaints','complaint_assignments','work_orders','inspections','inspection_tasks','follow_up_checks','notifications','notification_reads','audit_logs'];
    const existing = await client.query<{ table_name: string; count: string }>(
      `SELECT table_name, count FROM (${tables.map((table) => `SELECT '${table}' AS table_name, count(*)::text AS count FROM ${table}`).join(' UNION ALL ')}) AS counts`
    );
    report.before = Object.fromEntries(existing.rows.map((row) => [row.table_name, Number(row.count)]));
    const nonEmpty = existing.rows.filter((row) => Number(row.count) > 0);
    if (nonEmpty.length) throw new Error(`Target database is not empty (${nonEmpty.map((row) => row.table_name).join(', ')}). Refusing to import.`);

    const departments = new Map<string, string>();
    for (const row of [...state.complaints, ...state.clusters, ...(state.inspectionTasks || [])]) {
      const name = row.assignedDepartment;
      const code = codeForDepartment(name);
      if (code && typeof name === 'string') departments.set(code, name);
    }
    for (const [code, name] of departments) await client.query('INSERT INTO departments(code,name) VALUES($1,$2)', [code,name]);

    const userIds = new Set<string>();
    for (const row of state.complaints) if (typeof row.citizenUid === 'string') userIds.add(row.citizenUid);
    for (const cluster of state.clusters) {
      for (const item of [...(Array.isArray(cluster.repairs) ? cluster.repairs : []), ...(Array.isArray(cluster.inspections) ? cluster.inspections : [])]) {
        if (isRow(item)) {
          if (typeof item.officerUid === 'string') userIds.add(item.officerUid);
          if (typeof item.inspectorUid === 'string') userIds.add(item.inspectorUid);
        }
      }
    }
    for (const audit of state.auditLogs || []) if (typeof audit.performedBy === 'string' && audit.performedBy.trim()) userIds.add(audit.performedBy);
    for (const uid of userIds) await client.query('INSERT INTO users(firebase_uid) VALUES($1)', [uid]);

    for (const c of state.clusters) {
      const dept = codeForDepartment(c.assignedDepartment);
      await client.query(`INSERT INTO recurrence_clusters(id,title,category,area,zone,ward,latitude,longitude,radius_meters,recurrence_count,first_reported_at,last_reported_at,status,priority_score,priority_breakdown,ai_analysis,is_post_repair_recurrence,last_repaired_at,days_between_repair_and_recurrence,assigned_department_code,assigned_team,fingerprint)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17,$18,$19,$20,$21,$22::jsonb)`,
      [c.id,c.title,c.category,c.area,c.zone,c.ward,c.latitude,c.longitude,c.radiusMeters,c.recurrenceCount,c.firstReportedAt,c.lastReportedAt,c.status,c.priorityScore,json(c.priorityBreakdown),json(c.aiAnalysis),c.isPostRepairRecurrence,c.lastRepairedAt,c.daysBetweenRepairAndRecurrence,dept,c.assignedTeam,json(c.fingerprint)]);
    }
    for (const c of state.complaints) {
      const dept = codeForDepartment(c.assignedDepartment);
      await client.query(`INSERT INTO complaints(id,citizen_uid,category,title,description,original_language,english_translation,area,zone,ward,landmark,latitude,longitude,created_at,severity,status,cluster_id,photo_url,citizen_name,citizen_phone,is_post_repair_recurrence,days_since_previous_repair,assigned_department_code,assigned_team,priority_reason,is_duplicate,duplicate_of_id,geocoding_source)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)`,
      [c.id,c.citizenUid,c.category,c.title,c.description,c.originalLanguage,c.englishTranslation,c.area,c.zone,c.ward,c.landmark,c.latitude,c.longitude,c.createdAt,c.severity,c.status,c.clusterId,c.photoUrl,c.citizenName,c.citizenPhone,c.isPostRepairRecurrence ?? false,c.daysSincePreviousRepair,dept,c.assignedTeam,c.priorityReason,c.isDuplicate ?? false,c.duplicateOfId,c.geocodingSource]);
      if (dept) await client.query('INSERT INTO complaint_assignments(id,complaint_id,department_code,team,assigned_at,reason) VALUES($1,$2,$3,$4,$5,$6)', [`legacy-assignment:${c.id}`,c.id,dept,c.assignedTeam,c.createdAt,'Imported current assignment']);
    }
    for (const cluster of state.clusters) for (const id of cluster.complaintIds as string[]) {
      await client.query('INSERT INTO cluster_complaints(cluster_id,complaint_id) VALUES($1,$2)', [cluster.id,id]);
    }
    for (const cluster of state.clusters) {
      for (const r of Array.isArray(cluster.repairs) ? cluster.repairs as Row[] : []) {
        await client.query(`INSERT INTO work_orders(id,cluster_id,officer_uid,intervention_date,officer_name,officer_designation,contractor_agency,work_type,description,estimated_cost_inr,before_photo_url,during_photo_url,work_completed_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [r.id,cluster.id,r.officerUid,r.interventionDate,r.officerName,r.officerDesignation,r.contractorAgency,r.workType,r.description,r.estimatedCostINR,r.beforePhotoUrl,r.duringPhotoUrl,r.workCompletedAt]);
      }
      for (const i of Array.isArray(cluster.inspections) ? cluster.inspections as Row[] : []) {
        await client.query(`INSERT INTO inspections(id,cluster_id,inspector_uid,inspection_date,inspector_name,inspector_designation,inspection_findings,water_flow_clearance_observed,silt_level_cm,approval_status,after_photo_url,verified_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [i.id,cluster.id,i.inspectorUid,i.inspectionDate,i.inspectorName,i.inspectorDesignation,i.inspectionFindings,i.waterFlowClearanceObserved,i.siltLevelCM,i.approvalStatus,i.afterPhotoUrl,i.verifiedAt]);
      }
      for (const f of Array.isArray(cluster.followUpChecks) ? cluster.followUpChecks as Row[] : []) {
        await client.query(`INSERT INTO follow_up_checks(id,cluster_id,work_order_id,check_day,due_date,status,notes,verified_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [f.id,cluster.id,f.repairId,f.checkDay,f.dueDate,f.status,f.notes,f.verifiedAt]);
      }
    }
    for (const t of state.inspectionTasks || []) {
      const dept = codeForDepartment(t.assignedDepartment);
      await client.query(`INSERT INTO inspection_tasks(id,cluster_id,complaint_id,title,category,location,zone,ward,suspected_issue,previous_repairs_summary,evidence_summary,suggested_checklist,assigned_department_code,assigned_team,due_date,status,findings,silt_level_cm,water_flow_clearance,approval_status,completed_at,created_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
      [t.id,t.clusterId,t.complaintId,t.title,t.category,t.location,t.zone,t.ward,t.suspectedIssue,t.previousRepairsSummary,t.evidenceSummary,json(t.suggestedChecklist),dept,t.assignedTeam,t.dueDate,t.status,t.findings,t.siltLevelCM,t.waterFlowClearance,t.approvalStatus,t.completedAt,t.createdAt]);
    }
    for (const n of state.notifications || []) await client.query(`INSERT INTO notifications(id,type,title,message,cluster_id,complaint_id,created_at,severity,legacy_read) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [n.id,n.type,n.title,n.message,n.clusterId,n.complaintId,n.timestamp,n.severity,n.read ?? false]);
    for (const a of state.auditLogs || []) await client.query(`INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,performed_by_uid,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [a.id,a.timestamp,a.entityType,a.entityId,a.action,a.performedBy,userIds.has(String(a.performedBy)) ? a.performedBy : null,a.details]);

    const after = await client.query<{ table_name: string; count: string }>(
      `SELECT table_name, count FROM (${tables.map((table) => `SELECT '${table}' AS table_name, count(*)::text AS count FROM ${table}`).join(' UNION ALL ')}) AS counts`
    );
    report.after = Object.fromEntries(after.rows.map((row) => [row.table_name, Number(row.count)]));
    const expected: Record<string, number> = {
      users: userIds.size,
      departments: departments.size,
      complaints: state.complaints.length,
      recurrence_clusters: state.clusters.length,
      cluster_complaints: report.counts.cluster_complaints,
      complaint_assignments: [...state.complaints].filter((row) => codeForDepartment(row.assignedDepartment) !== null).length,
      work_orders: report.counts.work_orders,
      inspections: report.counts.inspections,
      inspection_tasks: report.counts.inspection_tasks,
      follow_up_checks: report.counts.follow_up_checks,
      notifications: report.counts.notifications,
      notification_reads: 0,
      audit_logs: report.counts.audit_logs,
    };
    for (const [table, expectedCount] of Object.entries(expected)) {
      if (report.after[table] !== expectedCount) throw new Error(`Post-import verification failed for ${table}: expected ${expectedCount}, found ${report.after[table]}.`);
    }

    if (dryRun) await client.query('ROLLBACK');
    else await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
  process.stdout.write(`${JSON.stringify({ ...report, status: dryRun ? 'validated; transaction rolled back' : 'import committed' }, null, 2)}\n`);
}

run().catch((error: unknown) => {
  process.stderr.write(`${JSON.stringify({ ...report, status: 'failed', error: error instanceof Error ? error.message : 'Unknown import error' }, null, 2)}\n`);
  process.exitCode = 1;
});
