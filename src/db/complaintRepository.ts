import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import type {
  AuditLogEntry,
  AIAnalysis,
  CivicNotification,
  Complaint,
  ComplaintCategory,
  ComplaintSeverity,
  ComplaintStatus,
  ClusterStatus,
  InspectionRecord,
  InspectionTask,
  FollowUpCheck,
  RepairRecord,
  RecurrenceCluster,
  PriorityBreakdown,
  ResponsibleDepartment,
} from '../types';

type ComplaintRow = {
  id: string;
  citizen_uid: string | null;
  category: ComplaintCategory;
  title: string;
  description: string;
  original_language: Complaint['originalLanguage'];
  english_translation: string | null;
  area: string;
  zone: string;
  ward: number;
  landmark: string;
  latitude: number;
  longitude: number;
  created_at: Date | string;
  severity: ComplaintSeverity;
  status: ComplaintStatus;
  cluster_id: string | null;
  photo_url: string | null;
  citizen_name: string | null;
  citizen_phone: string | null;
  is_post_repair_recurrence: boolean;
  days_since_previous_repair: number | null;
  assigned_department: string | null;
  assigned_team: string | null;
  priority_reason: string | null;
  is_duplicate: boolean;
  duplicate_of_id: string | null;
  geocoding_source: Complaint['geocodingSource'] | null;
};

type AuditRow = {
  id: string;
  created_at: Date | string;
  entity_type: AuditLogEntry['entityType'];
  entity_id: string;
  action: string;
  performed_by: string;
  details: string;
};

type RepairRow = {
  id: string;
  officer_uid: string | null;
  intervention_date: Date | string | null;
  officer_name: string;
  officer_designation: string;
  contractor_agency: string | null;
  work_type: string;
  description: string;
  estimated_cost_inr: string | number | null;
  before_photo_url: string | null;
  during_photo_url: string | null;
  work_completed_at: Date | string;
};

type InspectionRow = {
  id: string;
  inspector_uid: string | null;
  inspection_date: Date | string;
  inspector_name: string;
  inspector_designation: string;
  inspection_findings: string;
  water_flow_clearance_observed: boolean;
  silt_level_cm: number;
  approval_status: InspectionRecord['approvalStatus'];
  after_photo_url: string;
  verified_at: Date | string;
};

type FollowUpRow = { id: string; cluster_id: string; work_order_id: string; check_day: 7 | 30 | 90; due_date: Date | string; status: FollowUpCheck['status']; notes: string | null; verified_at: Date | string | null };

export interface ClusterOperationalRecords {
  repairs: RepairRecord[];
  inspections: InspectionRecord[];
  followUpChecks: FollowUpCheck[];
  status?: ClusterStatus;
  lastRepairedAt?: string;
}

type ClusterDbRow = {
  id:string; title:string; category:ComplaintCategory; area:string; zone:string; ward:number;
  latitude:number; longitude:number; radius_meters:number; recurrence_count:number;
  first_reported_at:Date|string; last_reported_at:Date|string; status:ClusterStatus;
  priority_score:number; priority_breakdown:PriorityBreakdown; ai_analysis:AIAnalysis|null;
  is_post_repair_recurrence:boolean; last_repaired_at:Date|string|null;
  days_between_repair_and_recurrence:number|null; assigned_department:string|null;
  assigned_team:string|null; fingerprint:RecurrenceCluster['fingerprint']|null;
};
type TaskDbRow = {
  id:string; cluster_id:string; complaint_id:string|null; title:string; category:ComplaintCategory;
  location:string; zone:string; ward:number; suspected_issue:string; previous_repairs_summary:string;
  evidence_summary:string; suggested_checklist:string[]; assigned_department:string|null;
  assigned_team:string|null; due_date:Date|string; status:InspectionTask['status']; findings:string|null;
  silt_level_cm:number|null; water_flow_clearance:boolean|null; approval_status:InspectionTask['approvalStatus']|null;
  completed_at:Date|string|null; created_at:Date|string;
};
type NotificationDbRow = {
  id:string; type:CivicNotification['type']; title:string; message:string; cluster_id:string|null;
  complaint_id:string|null; created_at:Date|string; severity:CivicNotification['severity']; read:boolean;
};

function toInspectionTask(row: TaskDbRow): InspectionTask {
  return { id:row.id, clusterId:row.cluster_id, complaintId:row.complaint_id ?? undefined,
    title:row.title, category:row.category, location:row.location, zone:row.zone, ward:row.ward,
    suspectedIssue:row.suspected_issue, previousRepairsSummary:row.previous_repairs_summary,
    evidenceSummary:row.evidence_summary,
    suggestedChecklist:Array.isArray(row.suggested_checklist) ? row.suggested_checklist : [],
    assignedDepartment:row.assigned_department as ResponsibleDepartment ?? 'Stormwater & Drains Department',
    assignedTeam:row.assigned_team ?? '', dueDate:toIso(row.due_date), status:row.status,
    findings:row.findings ?? undefined, siltLevelCM:row.silt_level_cm == null ? undefined : Number(row.silt_level_cm),
    waterFlowClearance:row.water_flow_clearance ?? undefined, approvalStatus:row.approval_status ?? undefined,
    completedAt:row.completed_at ? toIso(row.completed_at) : undefined, createdAt:toIso(row.created_at) };
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

const complaintColumns = `
  c.id, c.citizen_uid, c.category, c.title, c.description, c.original_language,
  c.english_translation, c.area, c.zone, c.ward, c.landmark, c.latitude,
  c.longitude, c.created_at, c.severity, c.status, c.cluster_id, c.photo_url,
  c.citizen_name, c.citizen_phone, c.is_post_repair_recurrence,
  c.days_since_previous_repair, d.name AS assigned_department, c.assigned_team,
  c.priority_reason, c.is_duplicate, c.duplicate_of_id, c.geocoding_source`;

function toComplaint(row: ComplaintRow): Complaint {
  return {
    id: row.id,
    citizenUid: row.citizen_uid ?? undefined,
    category: row.category,
    title: row.title,
    description: row.description,
    originalLanguage: row.original_language,
    englishTranslation: row.english_translation ?? undefined,
    area: row.area,
    zone: row.zone,
    ward: row.ward,
    landmark: row.landmark,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
    severity: row.severity,
    status: row.status,
    clusterId: row.cluster_id ?? undefined,
    photoUrl: row.photo_url ?? undefined,
    citizenName: row.citizen_name ?? undefined,
    citizenPhone: row.citizen_phone ?? undefined,
    isPostRepairRecurrence: row.is_post_repair_recurrence,
    daysSincePreviousRepair: row.days_since_previous_repair ?? undefined,
    assignedDepartment: row.assigned_department as ResponsibleDepartment | null ?? undefined,
    assignedTeam: row.assigned_team ?? undefined,
    priorityReason: row.priority_reason ?? undefined,
    isDuplicate: row.is_duplicate,
    duplicateOfId: row.duplicate_of_id ?? undefined,
    geocodingSource: row.geocoding_source ?? undefined,
  };
}

function departmentCode(department: string | undefined): string | null {
  if (!department) return null;
  return department.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function insertTask(client: pg.PoolClient, task: InspectionTask): Promise<void> {
  const code=departmentCode(task.assignedDepartment);
  if(code) await client.query('INSERT INTO departments(code,name) VALUES($1,$2) ON CONFLICT(code) DO NOTHING',[code,task.assignedDepartment]);
  await client.query(`INSERT INTO inspection_tasks(id,cluster_id,complaint_id,title,category,location,zone,ward,suspected_issue,previous_repairs_summary,evidence_summary,suggested_checklist,assigned_department_code,assigned_team,due_date,status,findings,silt_level_cm,water_flow_clearance,approval_status,completed_at,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
    [task.id,task.clusterId,task.complaintId??null,task.title,task.category,task.location,task.zone,task.ward,task.suspectedIssue,task.previousRepairsSummary,task.evidenceSummary,JSON.stringify(task.suggestedChecklist),code,task.assignedTeam,task.dueDate,task.status,task.findings??null,task.siltLevelCM??null,task.waterFlowClearance??null,task.approvalStatus??null,task.completedAt??null,task.createdAt]);
}

async function insertNotification(client: pg.PoolClient, notification:CivicNotification):Promise<void> {
  await client.query('INSERT INTO notifications(id,type,title,message,cluster_id,complaint_id,created_at,severity,legacy_read) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [notification.id,notification.type,notification.title,notification.message,notification.clusterId??null,notification.complaintId??null,notification.timestamp,notification.severity,notification.read]);
}

export class ComplaintNotFoundError extends Error {}
export class InvalidComplaintTransitionError extends Error {}
export class ClusterWorkflowConflictError extends Error {}

const allowedTransitions: Record<ComplaintStatus, ComplaintStatus[]> = {
  reported: ['triaged', 'assigned'],
  triaged: ['assigned', 'investigating'],
  assigned: ['investigating'],
  investigating: ['repair_scheduled'],
  repair_scheduled: ['work_completed_pending_inspection'],
  work_completed_pending_inspection: ['verified_resolved'],
  verified_resolved: [],
};

export class ComplaintRepository {
  constructor(private readonly pool: pg.Pool) {}

  async listClusters(): Promise<RecurrenceCluster[]> {
    const [clusterRows, linkRows, operational, taskRows] = await Promise.all([
      this.pool.query<ClusterDbRow>(`SELECT c.id,c.title,c.category,c.area,c.zone,c.ward,c.latitude,c.longitude,c.radius_meters,c.recurrence_count,c.first_reported_at,c.last_reported_at,c.status,c.priority_score,c.priority_breakdown,c.ai_analysis,c.is_post_repair_recurrence,c.last_repaired_at,c.days_between_repair_and_recurrence,d.name AS assigned_department,c.assigned_team,c.fingerprint FROM recurrence_clusters c LEFT JOIN departments d ON d.code=c.assigned_department_code ORDER BY c.priority_score DESC,c.last_reported_at DESC,c.id`),
      this.pool.query<{cluster_id:string;complaint_id:string}>('SELECT cluster_id,complaint_id FROM cluster_complaints ORDER BY added_at,complaint_id'),
      this.listOperationalRecords(),
      this.listInspectionTasks(),
    ]);
    const complaintIds = new Map<string,string[]>();
    linkRows.rows.forEach((link) => { const ids=complaintIds.get(link.cluster_id)||[]; ids.push(link.complaint_id); complaintIds.set(link.cluster_id,ids); });
    const tasksByCluster = new Map<string,InspectionTask[]>();
    taskRows.forEach((task) => { const rows=tasksByCluster.get(task.clusterId)||[]; rows.push(task); tasksByCluster.set(task.clusterId,rows); });
    return clusterRows.rows.map((row) => {
      const records=operational.get(row.id);
      return { id:row.id,title:row.title,category:row.category,area:row.area,zone:row.zone,ward:row.ward,
        latitude:Number(row.latitude),longitude:Number(row.longitude),radiusMeters:Number(row.radius_meters),
        complaintIds:complaintIds.get(row.id)||[],recurrenceCount:row.recurrence_count,
        firstReportedAt:toIso(row.first_reported_at),lastReportedAt:toIso(row.last_reported_at),status:row.status,
        priorityScore:Number(row.priority_score),priorityBreakdown:row.priority_breakdown,aiAnalysis:row.ai_analysis||undefined,
        repairs:records?.repairs||[],inspections:records?.inspections||[],isPostRepairRecurrence:row.is_post_repair_recurrence,
        lastRepairedAt:row.last_repaired_at?toIso(row.last_repaired_at):undefined,
        daysBetweenRepairAndRecurrence:row.days_between_repair_and_recurrence??undefined,
        assignedDepartment:row.assigned_department as ResponsibleDepartment|null??undefined,assignedTeam:row.assigned_team??undefined,
        fingerprint:row.fingerprint||undefined,inspectionTasks:tasksByCluster.get(row.id)||[],followUpChecks:records?.followUpChecks||[] };
    });
  }

  async listInspectionTasks(): Promise<InspectionTask[]> {
    const result=await this.pool.query<TaskDbRow>(`SELECT t.id,t.cluster_id,t.complaint_id,t.title,t.category,t.location,t.zone,t.ward,t.suspected_issue,t.previous_repairs_summary,t.evidence_summary,t.suggested_checklist,d.name AS assigned_department,t.assigned_team,t.due_date,t.status,t.findings,t.silt_level_cm,t.water_flow_clearance,t.approval_status,t.completed_at,t.created_at FROM inspection_tasks t LEFT JOIN departments d ON d.code=t.assigned_department_code ORDER BY t.due_date,t.created_at,t.id`);
    return result.rows.map(toInspectionTask);
  }

  async listNotifications(firebaseUid: string): Promise<CivicNotification[]> {
    const result=await this.pool.query<NotificationDbRow>(`SELECT n.id,n.type,n.title,n.message,n.cluster_id,n.complaint_id,n.created_at,n.severity,(n.legacy_read OR r.notification_id IS NOT NULL) AS read FROM notifications n LEFT JOIN notification_reads r ON r.notification_id=n.id AND r.firebase_uid=$1 ORDER BY n.created_at DESC,n.id DESC`,[firebaseUid]);
    return result.rows.map((row)=>({id:row.id,type:row.type,title:row.title,message:row.message,clusterId:row.cluster_id??undefined,complaintId:row.complaint_id??undefined,timestamp:toIso(row.created_at),read:row.read,severity:row.severity}));
  }

  async listNotificationsWithLegacyReadState(): Promise<CivicNotification[]> {
    const result=await this.pool.query<NotificationDbRow>('SELECT id,type,title,message,cluster_id,complaint_id,created_at,severity,legacy_read AS read FROM notifications ORDER BY created_at DESC,id DESC');
    return result.rows.map((row)=>({id:row.id,type:row.type,title:row.title,message:row.message,clusterId:row.cluster_id??undefined,complaintId:row.complaint_id??undefined,timestamp:toIso(row.created_at),read:row.read,severity:row.severity}));
  }

  async markNotificationRead(id: string, firebaseUid: string): Promise<boolean> {
    const client=await this.pool.connect();
    try { await client.query('BEGIN'); await client.query('INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING',[firebaseUid]);
      const result=await client.query(`INSERT INTO notification_reads(notification_id,firebase_uid) SELECT n.id,$2 FROM notifications n WHERE n.id=$1 ON CONFLICT(notification_id,firebase_uid) DO NOTHING RETURNING notification_id`,[id,firebaseUid]);
      const exists=(result.rowCount??0)>0||((await client.query('SELECT 1 FROM notifications WHERE id=$1',[id])).rowCount??0)>0;
      await client.query('COMMIT'); return exists;
    } catch(error) { await client.query('ROLLBACK').catch(()=>undefined); throw error; }
    finally { client.release(); }
  }

  async markAllNotificationsRead(firebaseUid: string): Promise<number> {
    const client=await this.pool.connect();
    try { await client.query('BEGIN'); await client.query('INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING',[firebaseUid]);
      await client.query('INSERT INTO notification_reads(notification_id,firebase_uid) SELECT id,$1 FROM notifications ON CONFLICT(notification_id,firebase_uid) DO NOTHING',[firebaseUid]);
      const result=await client.query<{count:string}>('SELECT count(*)::text AS count FROM notifications');
      await client.query('COMMIT'); return Number(result.rows[0]?.count||0);
    } catch(error) { await client.query('ROLLBACK').catch(()=>undefined); throw error; }
    finally { client.release(); }
  }

  async updateClusterAnalysis(clusterId:string, analysis:AIAnalysis, fingerprint:RecurrenceCluster['fingerprint'],performedByUid:string):Promise<void> {
    const client=await this.pool.connect();
    try { await client.query('BEGIN'); await client.query('INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING',[performedByUid]); const result=await client.query('UPDATE recurrence_clusters SET ai_analysis=$2::jsonb,fingerprint=$3::jsonb,updated_at=now() WHERE id=$1',[clusterId,JSON.stringify(analysis),JSON.stringify(fingerprint)]);
      if(!result.rowCount) throw new Error(`Cluster ${clusterId} was not found in PostgreSQL.`);
      await client.query(`INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,performed_by_uid,details) VALUES($1,now(),'cluster',$2,'Root cause analysis updated',$3,$3,$4)`,[`audit:${randomUUID()}`,clusterId,performedByUid,`AI analysis generated at ${analysis.analyzedAt}.`]);
      await client.query('COMMIT');
    } catch(error) { await client.query('ROLLBACK').catch(()=>undefined); throw error; }
    finally { client.release(); }
  }

  async recordRepair(clusterId: string, repair: RepairRecord, followUps: FollowUpCheck[], performedByUid: string, task: InspectionTask, notification: CivicNotification, fingerprint:RecurrenceCluster['fingerprint']): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING', [performedByUid]);
      const exists = await client.query<{id:string;status:ClusterStatus}>('SELECT id,status FROM recurrence_clusters WHERE id=$1 FOR UPDATE', [clusterId]);
      if (!exists.rowCount) throw new Error(`Cluster ${clusterId} was not found in PostgreSQL.`);
      if(exists.rows[0].status==='verified_resolved') throw new ClusterWorkflowConflictError('Resolved clusters must receive a new complaint before another repair.');
      await client.query(`INSERT INTO work_orders(id,cluster_id,officer_uid,intervention_date,officer_name,officer_designation,contractor_agency,work_type,description,estimated_cost_inr,before_photo_url,during_photo_url,work_completed_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [repair.id, clusterId, performedByUid, repair.interventionDate, repair.officerName, repair.officerDesignation, repair.contractorAgency ?? null, repair.workType, repair.description, repair.estimatedCostINR ?? null, repair.beforePhotoUrl ?? null, repair.duringPhotoUrl ?? null, repair.workCompletedAt]);
      for (const check of followUps) {
        await client.query(`INSERT INTO follow_up_checks(id,cluster_id,work_order_id,check_day,due_date,status,notes)
          VALUES($1,$2,$3,$4,$5,$6,$7)`, [check.id, clusterId, repair.id, check.checkDay, check.dueDate, check.status, check.notes ?? null]);
      }
      await insertTask(client, task);
      await insertNotification(client, notification);
      await client.query('UPDATE complaints SET status=$2,updated_at=now() WHERE cluster_id=$1 AND status <> $3', [clusterId, 'work_completed_pending_inspection', 'verified_resolved']);
      await client.query("UPDATE recurrence_clusters SET status='work_completed_pending_inspection',last_repaired_at=$2,fingerprint=$3::jsonb,updated_at=now() WHERE id=$1", [clusterId, repair.workCompletedAt,JSON.stringify(fingerprint)]);
      await client.query(`INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,performed_by_uid,details) VALUES($1,now(),'repair',$2,'Civil Intervention Logged',$3,$3,$4)`, [`audit:${repair.id}`, repair.id, performedByUid, `Work type: ${repair.workType}.`]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
    finally { client.release(); }
  }

  async recordInspection(clusterId: string, inspection: InspectionRecord, performedByUid: string, notification: CivicNotification, fingerprint:RecurrenceCluster['fingerprint']): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING', [performedByUid]);
      const exists = await client.query<{id:string;status:ClusterStatus}>('SELECT id,status FROM recurrence_clusters WHERE id=$1 FOR UPDATE', [clusterId]);
      if (!exists.rowCount) throw new Error(`Cluster ${clusterId} was not found in PostgreSQL.`);
      if(exists.rows[0].status!=='work_completed_pending_inspection') throw new ClusterWorkflowConflictError('Inspection requires a completed repair awaiting verification.');
      await client.query(`INSERT INTO inspections(id,cluster_id,inspector_uid,inspection_date,inspector_name,inspector_designation,inspection_findings,water_flow_clearance_observed,silt_level_cm,approval_status,after_photo_url,verified_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [inspection.id, clusterId, performedByUid, inspection.inspectionDate, inspection.inspectorName, inspection.inspectorDesignation, inspection.inspectionFindings, inspection.waterFlowClearanceObserved, inspection.siltLevelCM, inspection.approvalStatus, inspection.afterPhotoUrl, inspection.verifiedAt]);
      await client.query(`UPDATE inspection_tasks SET status='completed',findings=$2,silt_level_cm=$3,water_flow_clearance=$4,approval_status=$5,completed_at=$6 WHERE cluster_id=$1 AND status IN ('pending','in_progress','overdue')`,[clusterId,inspection.inspectionFindings,inspection.siltLevelCM,inspection.waterFlowClearanceObserved,inspection.approvalStatus,inspection.verifiedAt]);
      if (inspection.approvalStatus === 'approved_verified') {
        await client.query("UPDATE complaints SET status='verified_resolved',updated_at=now() WHERE cluster_id=$1 AND status <> 'verified_resolved'", [clusterId]);
        await client.query("UPDATE recurrence_clusters SET status='verified_resolved',is_post_repair_recurrence=false,fingerprint=$2::jsonb,updated_at=now() WHERE id=$1", [clusterId,JSON.stringify(fingerprint)]);
      } else {
        await client.query("UPDATE recurrence_clusters SET status='in_remediation',fingerprint=$2::jsonb,updated_at=now() WHERE id=$1", [clusterId,JSON.stringify(fingerprint)]);
      }
      await insertNotification(client, notification);
      await client.query(`INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,performed_by_uid,details) VALUES($1,now(),'inspection',$2,$3,$4,$4,$5)`, [`audit:${inspection.id}`, inspection.id, `QC Inspection Result: ${inspection.approvalStatus}`, performedByUid, `Silt depth: ${inspection.siltLevelCM}cm.`]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
    finally { client.release(); }
  }

  async listOperationalRecords(): Promise<Map<string, ClusterOperationalRecords>> {
    const [repairs, inspections, followUps, clusters] = await Promise.all([
      this.pool.query<RepairRow & { cluster_id: string }>('SELECT id,cluster_id,officer_uid,intervention_date,officer_name,officer_designation,contractor_agency,work_type,description,estimated_cost_inr,before_photo_url,during_photo_url,work_completed_at FROM work_orders ORDER BY work_completed_at,id'),
      this.pool.query<InspectionRow & { cluster_id: string }>('SELECT id,cluster_id,inspector_uid,inspection_date,inspector_name,inspector_designation,inspection_findings,water_flow_clearance_observed,silt_level_cm,approval_status,after_photo_url,verified_at FROM inspections ORDER BY verified_at,id'),
      this.pool.query<FollowUpRow>('SELECT id,cluster_id,work_order_id,check_day,due_date,status,notes,verified_at FROM follow_up_checks ORDER BY due_date,id'),
      this.pool.query<{ id: string; status: ClusterStatus; last_repaired_at: Date | string | null }>('SELECT id,status,last_repaired_at FROM recurrence_clusters'),
    ]);
    const result = new Map<string, ClusterOperationalRecords>();
    const get = (id: string) => { let value = result.get(id); if (!value) { value = { repairs: [], inspections: [], followUpChecks: [] }; result.set(id, value); } return value; };
    clusters.rows.forEach((c) => { const value = get(c.id); value.status = c.status; value.lastRepairedAt = c.last_repaired_at ? toIso(c.last_repaired_at) : undefined; });
    repairs.rows.forEach((r) => get(r.cluster_id).repairs.push({ id:r.id, officerUid:r.officer_uid ?? undefined, interventionDate:r.intervention_date ? toIso(r.intervention_date) : '', officerName:r.officer_name, officerDesignation:r.officer_designation, contractorAgency:r.contractor_agency ?? undefined, workType:r.work_type, description:r.description, estimatedCostINR:r.estimated_cost_inr == null ? undefined : Number(r.estimated_cost_inr), beforePhotoUrl:r.before_photo_url ?? undefined, duringPhotoUrl:r.during_photo_url ?? undefined, workCompletedAt:toIso(r.work_completed_at) }));
    inspections.rows.forEach((i) => get(i.cluster_id).inspections.push({ id:i.id, inspectorUid:i.inspector_uid ?? undefined, inspectionDate:toIso(i.inspection_date), inspectorName:i.inspector_name, inspectorDesignation:i.inspector_designation, inspectionFindings:i.inspection_findings, waterFlowClearanceObserved:i.water_flow_clearance_observed, siltLevelCM:Number(i.silt_level_cm), approvalStatus:i.approval_status, afterPhotoUrl:i.after_photo_url, verifiedAt:toIso(i.verified_at) }));
    followUps.rows.forEach((f) => get(f.cluster_id).followUpChecks.push({ id:f.id, clusterId:f.cluster_id, repairId:f.work_order_id, checkDay:f.check_day, dueDate:toIso(f.due_date), status:f.status, notes:f.notes ?? undefined, verifiedAt:f.verified_at ? toIso(f.verified_at) : undefined }));
    return result;
  }

  async count(): Promise<number> {
    const result = await this.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM complaints');
    return Number(result.rows[0]?.count ?? 0);
  }

  async findMissingIds(ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const result = await this.pool.query<{ id: string }>(
      'SELECT requested.id FROM unnest($1::text[]) AS requested(id) LEFT JOIN complaints c ON c.id=requested.id WHERE c.id IS NULL',
      [ids]
    );
    return result.rows.map((row) => row.id);
  }

  async findMissingClusterIds(ids:string[]):Promise<string[]> {
    if(ids.length===0)return [];
    const result=await this.pool.query<{id:string}>('SELECT requested.id FROM unnest($1::text[]) AS requested(id) LEFT JOIN recurrence_clusters c ON c.id=requested.id WHERE c.id IS NULL',[ids]);
    return result.rows.map((row)=>row.id);
  }

  async findMissingSnapshotIds(table:'work_orders'|'inspections'|'inspection_tasks'|'follow_up_checks'|'notifications'|'audit_logs',ids:string[]):Promise<string[]> {
    if(ids.length===0)return [];
    const result=await this.pool.query<{id:string}>(`SELECT requested.id FROM unnest($1::text[]) AS requested(id) LEFT JOIN ${table} records ON records.id=requested.id WHERE records.id IS NULL`,[ids]);
    return result.rows.map((row)=>row.id);
  }

  async listAuditLogs(): Promise<AuditLogEntry[]> {
    const result = await this.pool.query<AuditRow>(`
      SELECT id,created_at,entity_type,entity_id,action,performed_by,details
      FROM audit_logs ORDER BY created_at DESC,id DESC
    `);
    return result.rows.map((row) => ({
      id: row.id,
      timestamp: row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString(),
      entityType: row.entity_type,
      entityId: row.entity_id,
      action: row.action,
      performedBy: row.performed_by,
      details: row.details,
    }));
  }

  async listForCitizen(citizenUid: string): Promise<Complaint[]> {
    const result = await this.pool.query<ComplaintRow>(
      `SELECT ${complaintColumns} FROM complaints c
       LEFT JOIN departments d ON d.code = c.assigned_department_code
       WHERE c.citizen_uid = $1 ORDER BY c.created_at DESC, c.id DESC`,
      [citizenUid]
    );
    return result.rows.map(toComplaint);
  }

  async listAll(): Promise<Complaint[]> {
    const result = await this.pool.query<ComplaintRow>(
      `SELECT ${complaintColumns} FROM complaints c
       LEFT JOIN departments d ON d.code = c.assigned_department_code
       ORDER BY c.created_at DESC, c.id DESC`
    );
    return result.rows.map(toComplaint);
  }

  async getById(id: string, citizenUid?: string): Promise<Complaint | undefined> {
    const result = await this.pool.query<ComplaintRow>(
      `SELECT ${complaintColumns} FROM complaints c
       LEFT JOIN departments d ON d.code = c.assigned_department_code
       WHERE c.id = $1 AND ($2::text IS NULL OR c.citizen_uid = $2)`,
      [id, citizenUid ?? null]
    );
    return result.rows[0] ? toComplaint(result.rows[0]) : undefined;
  }

  async create(complaint: Complaint, cluster: RecurrenceCluster, performedByUid: string, tasks: InspectionTask[] = [], notifications: CivicNotification[] = []): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING',
        [performedByUid]
      );

      const code = departmentCode(cluster.assignedDepartment || complaint.assignedDepartment);
      const department = cluster.assignedDepartment || complaint.assignedDepartment;
      if (code && department) {
        await client.query(
          'INSERT INTO departments(code,name) VALUES($1,$2) ON CONFLICT(code) DO NOTHING',
          [code, department]
        );
      }

      await client.query(`
        INSERT INTO recurrence_clusters (
          id,title,category,area,zone,ward,latitude,longitude,radius_meters,
          recurrence_count,first_reported_at,last_reported_at,status,priority_score,
          priority_breakdown,ai_analysis,is_post_repair_recurrence,last_repaired_at,
          days_between_repair_and_recurrence,assigned_department_code,assigned_team,fingerprint
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,
          $17,$18,$19,$20,$21,$22::jsonb
        ) ON CONFLICT(id) DO UPDATE SET
          title=EXCLUDED.title,category=EXCLUDED.category,area=EXCLUDED.area,zone=EXCLUDED.zone,
          ward=EXCLUDED.ward,latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,
          radius_meters=EXCLUDED.radius_meters,first_reported_at=EXCLUDED.first_reported_at,
          recurrence_count=EXCLUDED.recurrence_count,
          last_reported_at=EXCLUDED.last_reported_at,
          status=EXCLUDED.status,
          priority_score=EXCLUDED.priority_score,
          priority_breakdown=EXCLUDED.priority_breakdown,
          is_post_repair_recurrence=EXCLUDED.is_post_repair_recurrence,
          last_repaired_at=EXCLUDED.last_repaired_at,
          days_between_repair_and_recurrence=EXCLUDED.days_between_repair_and_recurrence,
          assigned_department_code=EXCLUDED.assigned_department_code,
          assigned_team=EXCLUDED.assigned_team,
          fingerprint=EXCLUDED.fingerprint,
          updated_at=now()
      `, [
        cluster.id, cluster.title, cluster.category, cluster.area, cluster.zone, cluster.ward,
        cluster.latitude, cluster.longitude, cluster.radiusMeters, cluster.recurrenceCount,
        cluster.firstReportedAt, cluster.lastReportedAt, cluster.status, cluster.priorityScore,
        JSON.stringify(cluster.priorityBreakdown), cluster.aiAnalysis ? JSON.stringify(cluster.aiAnalysis) : null,
        cluster.isPostRepairRecurrence, cluster.lastRepairedAt ?? null,
        cluster.daysBetweenRepairAndRecurrence ?? null, code, cluster.assignedTeam ?? null,
        cluster.fingerprint ? JSON.stringify(cluster.fingerprint) : null,
      ]);

      const complaintCode = departmentCode(complaint.assignedDepartment);
      if (complaintCode && complaint.assignedDepartment) {
        await client.query(
          'INSERT INTO departments(code,name) VALUES($1,$2) ON CONFLICT(code) DO NOTHING',
          [complaintCode, complaint.assignedDepartment]
        );
      }
      await client.query(`
        INSERT INTO complaints (
          id,citizen_uid,category,title,description,original_language,english_translation,
          area,zone,ward,landmark,latitude,longitude,created_at,severity,status,cluster_id,
          photo_url,citizen_name,citizen_phone,is_post_repair_recurrence,
          days_since_previous_repair,assigned_department_code,assigned_team,priority_reason,
          is_duplicate,duplicate_of_id,geocoding_source
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
          $21,$22,$23,$24,$25,$26,$27,$28
        )
      `, [
        complaint.id, performedByUid, complaint.category, complaint.title, complaint.description,
        complaint.originalLanguage, complaint.englishTranslation ?? null, complaint.area,
        complaint.zone, complaint.ward, complaint.landmark, complaint.latitude,
        complaint.longitude, complaint.createdAt, complaint.severity, complaint.status,
        cluster.id, complaint.photoUrl ?? null, complaint.citizenName ?? null,
        complaint.citizenPhone ?? null, complaint.isPostRepairRecurrence ?? false,
        complaint.daysSincePreviousRepair ?? null, complaintCode, complaint.assignedTeam ?? null,
        complaint.priorityReason ?? null, complaint.isDuplicate ?? false,
        complaint.duplicateOfId ?? null, complaint.geocodingSource ?? null,
      ]);

      if (!complaint.isDuplicate) {
        await client.query(
          'INSERT INTO cluster_complaints(cluster_id,complaint_id) VALUES($1,$2)',
          [cluster.id, complaint.id]
        );
      }
      if (complaintCode) {
        await client.query(`
          INSERT INTO complaint_assignments(id,complaint_id,department_code,team,assigned_by_uid,assigned_at,reason)
          VALUES($1,$2,$3,$4,$5,$6,$7)
        `, [
          `assignment:${complaint.id}`, complaint.id, complaintCode,
          complaint.assignedTeam ?? null, performedByUid, complaint.createdAt,
          complaint.priorityReason ?? 'Complaint triage assignment',
        ]);
      }
      await client.query(`
        INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,performed_by_uid,details)
        VALUES($1,$2,'complaint',$3,'Complaint Registered & Triaged',$4,$4,$5)
      `, [
        `audit:${complaint.id}`, complaint.createdAt, complaint.id, performedByUid,
        `Registered at ${complaint.area} (Zone: ${complaint.zone}); cluster ${cluster.id}.`,
      ]);
      for (const task of tasks) await insertTask(client, task);
      for (const notification of notifications) await insertNotification(client, notification);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async updateStatus(id: string, nextStatus: ComplaintStatus, performedByUid: string): Promise<Complaint> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ status: ComplaintStatus }>(
        'SELECT status FROM complaints WHERE id=$1 FOR UPDATE', [id]
      );
      if (!current.rows[0]) throw new ComplaintNotFoundError(`Complaint ${id} was not found.`);
      if (!allowedTransitions[current.rows[0].status].includes(nextStatus)) {
        throw new InvalidComplaintTransitionError(`Cannot move complaint from ${current.rows[0].status} to ${nextStatus}.`);
      }
      await client.query(
        'INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING',
        [performedByUid]
      );
      await client.query(
        'UPDATE complaints SET status=$2, updated_at=now() WHERE id=$1', [id, nextStatus]
      );
      await client.query(`
        INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,performed_by_uid,details)
        VALUES($1,now(),'complaint',$2,'Complaint status changed',$3,$3,$4)
      `, [`audit:${id}:${Date.now()}`, id, performedByUid, `${current.rows[0].status} -> ${nextStatus}`]);
      await client.query('COMMIT');
      const updated = await this.getById(id);
      if (!updated) throw new ComplaintNotFoundError(`Complaint ${id} was not found after update.`);
      return updated;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async updateClusterStatus(
    clusterId: string,
    nextStatus: ComplaintStatus,
    performedByUid: string
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ id: string; status: ComplaintStatus }>(
        'SELECT id,status FROM complaints WHERE cluster_id=$1 AND status <> $2 FOR UPDATE',
        [clusterId, 'verified_resolved']
      );
      for (const complaint of current.rows) {
        const validTransition = nextStatus === 'work_completed_pending_inspection'
          ? ['reported', 'triaged', 'assigned', 'investigating', 'repair_scheduled', 'work_completed_pending_inspection']
            .includes(complaint.status)
          : allowedTransitions[complaint.status].includes(nextStatus);
        if (!validTransition) {
          throw new InvalidComplaintTransitionError(
            `Cannot move complaint ${complaint.id} from ${complaint.status} to ${nextStatus}.`
          );
        }
      }
      await client.query(
        'INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING',
        [performedByUid]
      );
      if (current.rows.length > 0) {
        await client.query(
          'UPDATE complaints SET status=$2,updated_at=now() WHERE cluster_id=$1 AND status <> $3',
          [clusterId, nextStatus, 'verified_resolved']
        );
      }
      const clusterStatus: ClusterStatus = nextStatus === 'verified_resolved'
        ? 'verified_resolved'
        : 'work_completed_pending_inspection';
      await client.query(
        'UPDATE recurrence_clusters SET status=$2,updated_at=now() WHERE id=$1',
        [clusterId, clusterStatus]
      );
      if (current.rows.length > 0) {
        await client.query(`
          INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,performed_by_uid,details)
          VALUES($1,now(),'cluster',$2,'Complaint statuses advanced',$3,$3,$4)
        `, [`audit:${randomUUID()}`, clusterId, performedByUid, `Statuses advanced to ${nextStatus}.`]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async updateClusterWorkflowStatus(
    clusterId: string,
    status: ClusterStatus,
    performedByUid: string
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO users(firebase_uid) VALUES($1) ON CONFLICT(firebase_uid) DO NOTHING',
        [performedByUid]
      );
      const result = await client.query(
        'UPDATE recurrence_clusters SET status=$2,updated_at=now() WHERE id=$1',
        [clusterId, status]
      );
      if (result.rowCount === 0) throw new Error(`Cluster ${clusterId} was not found in PostgreSQL.`);
      await client.query(`
        INSERT INTO audit_logs(id,created_at,entity_type,entity_id,action,performed_by,performed_by_uid,details)
        VALUES($1,now(),'cluster',$2,'Cluster status changed',$3,$3,$4)
      `, [`audit:${randomUUID()}`, clusterId, performedByUid, `Cluster status set to ${status}.`]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
