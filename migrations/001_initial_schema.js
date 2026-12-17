/** @type {import('node-pg-migrate').MigrationBuilder} */
export async function up(pgm) {
  pgm.sql(`
    CREATE TABLE users (
      firebase_uid text PRIMARY KEY,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_seen_at timestamptz
    );
    CREATE TABLE departments (
      code text PRIMARY KEY,
      name text NOT NULL UNIQUE,
      active boolean NOT NULL DEFAULT true
    );
    CREATE TABLE recurrence_clusters (
      id text PRIMARY KEY,
      title text NOT NULL,
      category text NOT NULL CHECK (category IN ('Waterlogging & Stormwater','Potholes & Road Damage','Sewage Overflow','Solid Waste / Canal Choking','Streetlight Outage','Fallen Tree / Hazard')),
      area text NOT NULL,
      zone text NOT NULL,
      ward integer NOT NULL CHECK (ward BETWEEN 1 AND 200),
      latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
      longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
      radius_meters double precision NOT NULL CHECK (radius_meters >= 0),
      recurrence_count integer NOT NULL CHECK (recurrence_count >= 0),
      first_reported_at timestamptz NOT NULL,
      last_reported_at timestamptz NOT NULL,
      status text NOT NULL CHECK (status IN ('chronic_active','in_remediation','work_completed_pending_inspection','verified_resolved','post_repair_relapse')),
      priority_score double precision NOT NULL CHECK (priority_score BETWEEN 0 AND 100),
      priority_breakdown jsonb NOT NULL,
      ai_analysis jsonb,
      is_post_repair_recurrence boolean NOT NULL DEFAULT false,
      last_repaired_at timestamptz,
      days_between_repair_and_recurrence integer,
      assigned_department_code text REFERENCES departments(code),
      assigned_team text,
      fingerprint jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE complaints (
      id text PRIMARY KEY,
      citizen_uid text REFERENCES users(firebase_uid),
      category text NOT NULL CHECK (category IN ('Waterlogging & Stormwater','Potholes & Road Damage','Sewage Overflow','Solid Waste / Canal Choking','Streetlight Outage','Fallen Tree / Hazard')),
      title text NOT NULL,
      description text NOT NULL,
      original_language text NOT NULL CHECK (original_language IN ('en','ta','tanglish')),
      english_translation text,
      area text NOT NULL,
      zone text NOT NULL,
      ward integer NOT NULL CHECK (ward BETWEEN 1 AND 200),
      landmark text NOT NULL DEFAULT '',
      latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
      longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
      created_at timestamptz NOT NULL,
      severity text NOT NULL CHECK (severity IN ('low','medium','high','critical')),
      status text NOT NULL CHECK (status IN ('reported','triaged','assigned','investigating','repair_scheduled','work_completed_pending_inspection','verified_resolved')),
      cluster_id text REFERENCES recurrence_clusters(id) DEFERRABLE INITIALLY DEFERRED,
      photo_url text,
      citizen_name text,
      citizen_phone text,
      is_post_repair_recurrence boolean NOT NULL DEFAULT false,
      days_since_previous_repair integer,
      assigned_department_code text REFERENCES departments(code),
      assigned_team text,
      priority_reason text,
      is_duplicate boolean NOT NULL DEFAULT false,
      duplicate_of_id text REFERENCES complaints(id) DEFERRABLE INITIALLY DEFERRED,
      geocoding_source text CHECK (geocoding_source IS NULL OR geocoding_source IN ('coordinates','landmark_lookup','ai_estimated','unverified')),
      created_row_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE cluster_complaints (
      cluster_id text NOT NULL REFERENCES recurrence_clusters(id) ON DELETE CASCADE,
      complaint_id text NOT NULL UNIQUE REFERENCES complaints(id) ON DELETE CASCADE,
      added_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (cluster_id, complaint_id)
    );
    CREATE TABLE complaint_assignments (
      id text PRIMARY KEY,
      complaint_id text NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      department_code text NOT NULL REFERENCES departments(code),
      team text,
      assigned_by_uid text REFERENCES users(firebase_uid),
      assigned_at timestamptz NOT NULL DEFAULT now(),
      ended_at timestamptz,
      reason text,
      CHECK (ended_at IS NULL OR ended_at >= assigned_at)
    );
    CREATE UNIQUE INDEX complaint_assignments_one_current ON complaint_assignments(complaint_id) WHERE ended_at IS NULL;
    CREATE TABLE work_orders (
      id text PRIMARY KEY,
      cluster_id text NOT NULL REFERENCES recurrence_clusters(id),
      officer_uid text REFERENCES users(firebase_uid),
      intervention_date timestamptz,
      officer_name text NOT NULL,
      officer_designation text NOT NULL,
      contractor_agency text,
      work_type text NOT NULL,
      description text NOT NULL,
      estimated_cost_inr numeric(12,2) CHECK (estimated_cost_inr IS NULL OR estimated_cost_inr >= 0),
      before_photo_url text,
      during_photo_url text,
      work_completed_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE inspections (
      id text PRIMARY KEY,
      cluster_id text NOT NULL REFERENCES recurrence_clusters(id),
      inspector_uid text REFERENCES users(firebase_uid),
      inspection_date timestamptz NOT NULL,
      inspector_name text NOT NULL,
      inspector_designation text NOT NULL,
      inspection_findings text NOT NULL,
      water_flow_clearance_observed boolean NOT NULL,
      silt_level_cm double precision NOT NULL CHECK (silt_level_cm BETWEEN 0 AND 100),
      approval_status text NOT NULL CHECK (approval_status IN ('approved_verified','rejected_rework_needed')),
      after_photo_url text NOT NULL DEFAULT '',
      verified_at timestamptz NOT NULL,
      CHECK (approval_status <> 'approved_verified' OR (water_flow_clearance_observed AND silt_level_cm <= 10)),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE inspection_tasks (
      id text PRIMARY KEY,
      cluster_id text NOT NULL REFERENCES recurrence_clusters(id),
      complaint_id text REFERENCES complaints(id),
      title text NOT NULL,
      category text NOT NULL CHECK (category IN ('Waterlogging & Stormwater','Potholes & Road Damage','Sewage Overflow','Solid Waste / Canal Choking','Streetlight Outage','Fallen Tree / Hazard')),
      location text NOT NULL,
      zone text NOT NULL,
      ward integer NOT NULL,
      suspected_issue text NOT NULL,
      previous_repairs_summary text NOT NULL,
      evidence_summary text NOT NULL,
      suggested_checklist jsonb NOT NULL,
      assigned_department_code text REFERENCES departments(code),
      assigned_team text,
      due_date timestamptz NOT NULL,
      status text NOT NULL CHECK (status IN ('pending','in_progress','completed','overdue')),
      findings text,
      silt_level_cm double precision,
      water_flow_clearance boolean,
      approval_status text,
      completed_at timestamptz,
      created_at timestamptz NOT NULL
    );
    CREATE TABLE follow_up_checks (
      id text PRIMARY KEY,
      cluster_id text NOT NULL REFERENCES recurrence_clusters(id),
      work_order_id text NOT NULL REFERENCES work_orders(id),
      check_day integer NOT NULL CHECK (check_day IN (7,30,90)),
      due_date timestamptz NOT NULL,
      status text NOT NULL CHECK (status IN ('scheduled','monitored','breached','passed')),
      notes text,
      verified_at timestamptz,
      UNIQUE (work_order_id, check_day)
    );
    CREATE TABLE notifications (
      id text PRIMARY KEY,
      type text NOT NULL CHECK (type IN ('critical_complaint','relapse_detected','inspection_due','repair_awaiting_verification','followup_due','duplicate_flagged','system_alert')),
      title text NOT NULL,
      message text NOT NULL,
      cluster_id text REFERENCES recurrence_clusters(id),
      complaint_id text REFERENCES complaints(id),
      created_at timestamptz NOT NULL,
      severity text NOT NULL CHECK (severity IN ('info','warning','critical')),
      legacy_read boolean NOT NULL DEFAULT false
    );
    CREATE TABLE notification_reads (
      notification_id text NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
      firebase_uid text NOT NULL REFERENCES users(firebase_uid),
      read_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (notification_id, firebase_uid)
    );
    CREATE TABLE audit_logs (
      id text PRIMARY KEY,
      created_at timestamptz NOT NULL,
      entity_type text NOT NULL CHECK (entity_type IN ('complaint','cluster','repair','inspection','task')),
      entity_id text NOT NULL,
      action text NOT NULL,
      performed_by text NOT NULL,
      performed_by_uid text REFERENCES users(firebase_uid),
      details text NOT NULL
    );
    CREATE INDEX complaints_citizen_created ON complaints(citizen_uid, created_at DESC);
    CREATE INDEX complaints_cluster_created ON complaints(cluster_id, created_at);
    CREATE INDEX complaints_status_created ON complaints(status, created_at DESC);
    CREATE INDEX clusters_status_priority ON recurrence_clusters(status, priority_score DESC);
    CREATE INDEX clusters_zone_ward ON recurrence_clusters(zone, ward);
    CREATE INDEX work_orders_cluster_completed ON work_orders(cluster_id, work_completed_at DESC);
    CREATE INDEX inspections_cluster_verified ON inspections(cluster_id, verified_at DESC);
    CREATE INDEX tasks_status_due ON inspection_tasks(status, due_date);
    CREATE INDEX tasks_cluster_status ON inspection_tasks(cluster_id, status);
    CREATE INDEX notifications_created ON notifications(created_at DESC);
    CREATE INDEX notifications_unread_created ON notifications(created_at DESC) WHERE legacy_read = false;
    CREATE INDEX audit_logs_created ON audit_logs(created_at DESC);
    CREATE INDEX audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);
  `);
}

export async function down(pgm) {
  pgm.sql(`DROP TABLE IF EXISTS audit_logs, notification_reads, notifications, follow_up_checks, inspection_tasks, inspections, work_orders, complaint_assignments, cluster_complaints, complaints, recurrence_clusters, departments, users CASCADE;`);
}
