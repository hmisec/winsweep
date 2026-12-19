import {
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  query,
  limit,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import type {
  AppSettings,
  RestorePoint,
  ScheduleTask,
  ActivityLog,
  UpdateHistoryEntry,
} from '../types/app';

export interface CloudWorkspaceProfile {
  ownerId: string;
  email: string;
  language: string;
  theme: string;
  darkMode: boolean;
  density: string;
  autoBackupEnabled: boolean;
  autoRestoreBeforeDelete: boolean;
  voiceRemindersEnabled: boolean;
  voiceRate: number;
  defaultPreset: string;
  totalReclaimedMB: number;
  removedDriverCount: number;
  scanCount: number;
  lastScanAt: string;
}

export async function syncWorkspaceProfile(
  settings: AppSettings,
  stats: { totalReclaimedMB: number; removedDriverCount: number; scanCount: number; lastScanAt: string }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}`;
  const docRef = doc(db, 'users', user.uid);

  try {
    const existingSnap = await getDoc(docRef);
    const payload = {
      ownerId: user.uid,
      language: settings.language.slice(0, 10),
      theme: settings.theme.slice(0, 20),
      darkMode: Boolean(settings.darkMode),
      density: settings.density,
      autoBackupEnabled: Boolean(settings.autoBackupEnabled),
      autoRestoreBeforeDelete: Boolean(settings.autoRestoreBeforeDelete),
      voiceRemindersEnabled: Boolean(settings.voiceRemindersEnabled),
      voiceRate: Math.max(0.5, Math.min(2, Number(settings.voiceRate) || 1)),
      defaultPreset: settings.defaultPreset,
      totalReclaimedMB: Math.max(0, Math.round(stats.totalReclaimedMB)),
      removedDriverCount: Math.max(0, Math.round(stats.removedDriverCount)),
      scanCount: Math.max(0, Math.round(stats.scanCount)),
      lastScanAt: (stats.lastScanAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp(),
      ...(existingSnap.exists() ? {} : { createdAt: serverTimestamp() }),
    };

    if (existingSnap.exists()) {
      await setDoc(docRef, { ...payload, createdAt: existingSnap.data().createdAt });
    } else {
      await setDoc(docRef, payload);
    }
  } catch (error) {
    handleFirestoreError(error, existingPathOp(true), path);
  }
}

function existingPathOp(isWrite: boolean): OperationType {
  return isWrite ? OperationType.WRITE : OperationType.GET;
}

export async function fetchWorkspaceProfile(): Promise<Partial<CloudWorkspaceProfile> | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const path = `users/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (!snap.exists()) return null;
    return snap.data() as Partial<CloudWorkspaceProfile>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudBackupSnapshot(
  backupId: string,
  data: {
    label: string;
    totalReclaimedMB: number;
    removedDriverCount: number;
    restorePoints: RestorePoint[];
    schedules: ScheduleTask[];
    updateHistory: UpdateHistoryEntry[];
    recentLogs: ActivityLog[];
  }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = backupId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const path = `users/${user.uid}/backups/${safeId}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'backups', safeId), {
      ownerId: user.uid,
      label: data.label.slice(0, 120),
      totalReclaimedMB: Math.max(0, Math.round(data.totalReclaimedMB)),
      removedDriverCount: Math.max(0, Math.round(data.removedDriverCount)),
      restorePointCount: data.restorePoints.length,
      scheduleCount: data.schedules.length,
      updateHistoryCount: data.updateHistory.length,
      summaryNote: `${data.restorePoints.length} restore points, ${data.schedules.length} schedules, ${data.recentLogs.length} logs`.slice(0, 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface CloudBackupRecord {
  id: string;
  ownerId: string;
  label: string;
  totalReclaimedMB: number;
  removedDriverCount: number;
  restorePointCount: number;
  scheduleCount: number;
  updateHistoryCount: number;
  summaryNote: string;
  createdAt?: unknown;
}

export async function listCloudBackups(): Promise<CloudBackupRecord[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = `users/${user.uid}/backups`;
  try {
    const q = query(collection(db, 'users', user.uid, 'backups'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CloudBackupRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudBackup(backupId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = backupId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const path = `users/${user.uid}/backups/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'backups', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
