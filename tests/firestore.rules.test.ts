import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

let environment: RulesTestEnvironment;

before(async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  environment = await initializeTestEnvironment({
    projectId: 'civicloop-rules-test',
    firestore: { rules },
  });
});

after(async () => {
  await environment.cleanup();
});

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, 'users', 'citizen-1'), {
      uid: 'citizen-1',
      email: 'citizen@example.test',
      role: 'citizen',
    });
    await setDoc(doc(database, 'complaints', 'owned-complaint'), {
      id: 'owned-complaint',
      citizenUid: 'citizen-1',
      status: 'reported',
    });
    await setDoc(doc(database, 'complaints', 'other-complaint'), {
      id: 'other-complaint',
      citizenUid: 'citizen-2',
      status: 'reported',
    });
    await setDoc(doc(database, 'clusters', 'cluster-1'), { id: 'cluster-1' });
    await setDoc(doc(database, 'clusters', 'cluster-1', 'repairs', 'repair-1'), {
      id: 'repair-1',
      officerUid: 'officer-1',
    });
    await setDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-1'), {
      id: 'inspection-1',
      inspectorUid: 'engineer-1',
      approvalStatus: 'approved_verified',
    });
    await setDoc(doc(database, 'auditLogs', 'audit-1'), { action: 'updated' });
  });
});

test('denies unauthenticated and unlisted document access', async () => {
  const database = environment.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(database, 'users', 'citizen-1')));
  await assertFails(getDoc(doc(database, 'complaints', 'owned-complaint')));
  await assertFails(getDoc(doc(database, 'clusters', 'cluster-1')));
  await assertFails(getDoc(doc(database, 'clusters', 'cluster-1', 'repairs', 'repair-1')));
  await assertFails(getDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-1')));
  await assertFails(getDoc(doc(database, 'auditLogs', 'audit-1')));
  await assertFails(getDoc(doc(database, 'private', 'future-path')));
});

test('defaults unclaimed users to citizen and prevents self-assigned privileges', async () => {
  const database = environment.authenticatedContext('citizen-1').firestore();
  const profile = doc(database, 'users', 'citizen-1');
  await assertSucceeds(setDoc(profile, {
    uid: 'citizen-1',
    email: 'citizen@example.test',
    displayName: 'Citizen',
  }));
  assert.equal((await getDoc(profile)).data()?.role, undefined);
  await assertFails(setDoc(doc(database, 'users', 'citizen-1'), {
    uid: 'citizen-1',
    role: 'admin',
  }));
  await assertFails(updateDoc(profile, { role: 'admin' }));

  const ownComplaint = doc(database, 'complaints', 'citizen-report');
  const citizenReport = {
    id: 'citizen-report',
    citizenUid: 'citizen-1',
    category: 'Waterlogging & Stormwater',
    title: 'Blocked drain',
    description: 'Water is not draining.',
    area: 'Velachery',
    zone: 'Zone 13',
    ward: 178,
    latitude: 12.99,
    longitude: 80.21,
    createdAt: new Date().toISOString(),
    severity: 'medium',
    status: 'reported',
  };
  await assertSucceeds(setDoc(ownComplaint, citizenReport));
  await assertFails(setDoc(doc(database, 'complaints', 'forged-triage'), {
    ...citizenReport,
    id: 'forged-triage',
    isDuplicate: true,
    clusterId: 'cluster-1',
  }));
  await assertSucceeds(getDoc(doc(database, 'complaints', 'owned-complaint')));
  await assertFails(getDoc(doc(database, 'complaints', 'other-complaint')));
  await assertSucceeds(getDocs(query(
    collection(database, 'complaints'),
    where('citizenUid', '==', 'citizen-1')
  )));
  await assertFails(getDocs(collection(database, 'complaints')));
  await assertFails(getDocs(collection(database, 'clusters')));
  await assertFails(updateDoc(ownComplaint, { status: 'verified_resolved' }));
  await assertFails(deleteDoc(ownComplaint));
});

test('officers can read operational records and create repairs, but not inspections', async () => {
  const database = environment.authenticatedContext('officer-1', {
    role: 'officer',
  }).firestore();
  await assertSucceeds(getDoc(doc(database, 'complaints', 'other-complaint')));
  await assertSucceeds(getDoc(doc(database, 'clusters', 'cluster-1')));
  await assertSucceeds(getDoc(doc(database, 'clusters', 'cluster-1', 'repairs', 'repair-1')));

  await assertSucceeds(setDoc(doc(database, 'clusters', 'cluster-1', 'repairs', 'repair-2'), {
    id: 'repair-2',
    officerUid: 'officer-1',
    workType: 'Drain clearing',
    description: 'Cleared a blocked drain.',
  }));
  await assertFails(setDoc(doc(database, 'clusters', 'cluster-1', 'repairs', 'repair-4'), {
    id: 'repair-4',
    officerUid: 'officer-1',
    officerName: 'Another Officer',
    workType: 'Drain clearing',
    description: 'Cleared a blocked drain.',
  }));
  await assertFails(setDoc(doc(database, 'clusters', 'cluster-1', 'repairs', 'repair-3'), {
    id: 'repair-3',
    officerUid: 'someone-else',
    workType: 'Drain clearing',
    description: 'Cleared a blocked drain.',
  }));
  await assertFails(setDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-2'), {
    id: 'inspection-2',
    inspectorUid: 'officer-1',
    approvalStatus: 'approved_verified',
  }));
});

test('engineers can create inspections and cannot impersonate another inspector', async () => {
  const database = environment.authenticatedContext('engineer-1', {
    role: 'engineer',
  }).firestore();
  await assertSucceeds(getDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-1')));
  await assertSucceeds(setDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-2'), {
    id: 'inspection-2',
    inspectorUid: 'engineer-1',
    inspectionFindings: 'Flow observed.',
    waterFlowClearanceObserved: true,
    siltLevelCM: 5,
    approvalStatus: 'rejected_rework_needed',
  }));
  await assertSucceeds(setDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-5'), {
    id: 'inspection-5',
    inspectorUid: 'engineer-1',
    inspectionFindings: 'Observed unobstructed flow with silt below limit.',
    waterFlowClearanceObserved: true,
    siltLevelCM: 5,
    approvalStatus: 'approved_verified',
  }));
  await assertFails(setDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-7'), {
    id: 'inspection-7',
    inspectorUid: 'engineer-1',
    inspectionFindings: '',
    waterFlowClearanceObserved: true,
    siltLevelCM: 5,
    approvalStatus: 'approved_verified',
  }));
  await assertFails(setDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-6'), {
    id: 'inspection-6',
    inspectorUid: 'engineer-1',
    inspectorName: 'Another Engineer',
    inspectionFindings: 'Observed unobstructed flow with silt below limit.',
    waterFlowClearanceObserved: true,
    siltLevelCM: 5,
    approvalStatus: 'approved_verified',
  }));
  await assertFails(setDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-3'), {
    id: 'inspection-3',
    inspectorUid: 'someone-else',
    inspectionFindings: 'Flow observed.',
    waterFlowClearanceObserved: true,
    siltLevelCM: 5,
    approvalStatus: 'approved_verified',
  }));
  await assertFails(setDoc(doc(database, 'clusters', 'cluster-1', 'inspections', 'inspection-4'), {
    id: 'inspection-4',
    inspectorUid: 'engineer-1',
    inspectionFindings: 'Flow observed.',
    waterFlowClearanceObserved: true,
    siltLevelCM: 11,
    approvalStatus: 'approved_verified',
  }));
  await assertFails(updateDoc(doc(database, 'clusters', 'cluster-1'), {
    status: 'verified_resolved',
  }));
});

test('only admins may read audit records and no client may modify system-owned records', async () => {
  const adminDatabase = environment.authenticatedContext('admin-1', {
    role: 'admin',
  }).firestore();
  await assertSucceeds(getDoc(doc(adminDatabase, 'auditLogs', 'audit-1')));
  await assertFails(deleteDoc(doc(adminDatabase, 'auditLogs', 'audit-1')));
  await assertFails(updateDoc(doc(adminDatabase, 'clusters', 'cluster-1'), {
    status: 'verified_resolved',
  }));

  const citizenDatabase = environment.authenticatedContext('citizen-3').firestore();
  await assertFails(getDoc(doc(citizenDatabase, 'auditLogs', 'audit-1')));
});
