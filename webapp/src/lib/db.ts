import { ref, push, set, update, get, remove } from 'firebase/database';
import { db } from './firebase';
import type { CreateTaskInput, EntityType, Task, TaskWithId, StaffRole } from '../types';

export async function createTask(input: CreateTaskInput & { transcript?: string; sentiment?: string }): Promise<string> {
  const taskRef = push(ref(db, 'tasks'));
  const taskId = taskRef.key;
  if (!taskId) throw new Error('Failed to generate task ID');

  const createdAt = new Date().toISOString();
  const task: Task & { transcript?: string; sentiment?: string } = {
    bedId: input.bedId,
    entity: input.entity,
    description: input.description,
    source: input.source,
    escalationSuggested: input.escalationSuggested ?? null,
    status: 'pending',
    createdAt,
    completedAt: null,
    completedByStaffId: null,
    responseTimeSeconds: null,
  };
  if (input.transcript) task.transcript = input.transcript;
  if (input.sentiment) task.sentiment = input.sentiment;

  await set(taskRef, task);
  await updateEntityLED(input.bedId, input.entity, true);

  if (input.source === 'voice' && input.transcript) {
    await publishVoiceMessage({
      bedId: input.bedId,
      transcript: input.transcript,
      entity: input.entity,
      description: input.description,
      escalationSuggested: input.escalationSuggested ?? null,
      sentiment: input.sentiment,
    });
  }

  return taskId;
}

export async function publishVoiceMessage(input: {
  bedId: string;
  bedNumber?: string;
  transcript: string;
  entity: EntityType | 'none';
  description: string;
  escalationSuggested?: 'doctor' | null;
  audioUrl?: string;
  rawPeak?: number;
  sentiment?: string;
}): Promise<void> {
  const createdAt = new Date().toISOString();
  const payload = {
    bedId: input.bedId,
    bedNumber: input.bedNumber ?? input.bedId,
    transcript: input.transcript,
    entity: input.entity,
    description: input.description,
    escalationSuggested: input.escalationSuggested ?? null,
    audioUrl: input.audioUrl ?? null,
    rawPeak: input.rawPeak ?? null,
    createdAt,
    language: 'bn',
    deviceId: 'esp32-bedside',
    sentiment: input.sentiment ?? null,
  };
  await push(ref(db, 'voiceMessages'), payload);
  await update(ref(db, `beds/${input.bedId}/lastVoice`), {
    transcript: input.transcript,
    entity: input.entity,
    description: input.description,
    escalationSuggested: input.escalationSuggested ?? null,
    audioUrl: input.audioUrl ?? null,
    rawPeak: input.rawPeak ?? null,
    createdAt,
    language: 'bn',
    sentiment: input.sentiment ?? null,
  });
}

export async function completeTask(
  taskId: string,
  staffId?: string | null,
): Promise<void> {
  const taskRef = ref(db, `tasks/${taskId}`);
  const snap = await get(taskRef);
  if (!snap.exists()) throw new Error('Task not found');

  const task = snap.val() as Task;
  if (task.status === 'done') return;

  const completedAt = new Date().toISOString();
  const responseTimeSeconds = Math.round(
    (new Date(completedAt).getTime() - new Date(task.createdAt).getTime()) / 1000,
  );

  await update(taskRef, {
    status: 'done',
    completedAt,
    completedByStaffId: staffId ?? null,
    responseTimeSeconds,
  });

  if (staffId) {
    await updateStaffStats(staffId, responseTimeSeconds);
  }

  const hasPending = await hasPendingTasksForEntity(task.bedId, task.entity, taskId);
  if (!hasPending) {
    await updateEntityLED(task.bedId, task.entity, false);
  }
}

async function hasPendingTasksForEntity(
  bedId: string,
  entity: EntityType,
  excludeTaskId?: string,
): Promise<boolean> {
  const tasksRef = ref(db, 'tasks');
  const snap = await get(tasksRef);
  if (!snap.exists()) return false;

  const tasks = snap.val() as Record<string, Task>;
  return Object.entries(tasks).some(
    ([id, t]) =>
      id !== excludeTaskId &&
      t.bedId === bedId &&
      t.entity === entity &&
      t.status === 'pending',
  );
}

export async function updateEntityLED(
  bedId: string,
  entity: EntityType,
  on: boolean,
): Promise<void> {
  await update(ref(db, `beds/${bedId}/entityLEDs`), { [entity]: on });
}

export async function syncEntityLEDs(bedId: string): Promise<void> {
  const tasksRef = ref(db, 'tasks');
  const snap = await get(tasksRef);
  const ledState: Record<EntityType, boolean> = {
    doctor: false,
    nurse: false,
    utility: false,
    food: false,
  };

  if (snap.exists()) {
    const tasks = snap.val() as Record<string, Task>;
    for (const task of Object.values(tasks)) {
      if (task.bedId === bedId && task.status === 'pending') {
        ledState[task.entity] = true;
      }
    }
  }

  await update(ref(db, `beds/${bedId}/entityLEDs`), ledState);
}

async function updateStaffStats(staffId: string, responseTimeSeconds: number): Promise<void> {
  const staffRef = ref(db, `staff/${staffId}/stats`);
  const snap = await get(staffRef);
  const current = snap.exists()
    ? snap.val()
    : { tasksCompleted: 0, avgResponseTimeSeconds: 0, totalResponseTimeSeconds: 0 };

  const tasksCompleted = (current.tasksCompleted ?? 0) + 1;
  const totalResponseTimeSeconds = (current.totalResponseTimeSeconds ?? 0) + responseTimeSeconds;
  const avgResponseTimeSeconds = Math.round(totalResponseTimeSeconds / tasksCompleted);

  await update(staffRef, { tasksCompleted, totalResponseTimeSeconds, avgResponseTimeSeconds });
}

export async function escalateToDoctor(
  taskId: string,
  bedId: string,
  description: string,
): Promise<string> {
  await completeTask(taskId);
  return createTask({
    bedId,
    entity: 'doctor',
    description,
    source: 'nurse-escalation',
    escalationSuggested: null,
  });
}

export function getPendingTasksForEntity(
  tasks: TaskWithId[],
  entity: EntityType,
): TaskWithId[] {
  return tasks
    .filter((t) => t.entity === entity && t.status === 'pending')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export async function updateStaffFingerprintId(
  staffId: string,
  fingerprintId: number,
): Promise<void> {
  await update(ref(db, `staff/${staffId}`), { fingerprintId });
}

/** Tell ESP32 to enroll this fingerprint ID on the physical sensor. */
export async function startFingerprintEnroll(input: {
  deviceId: string;
  staffId: string;
  staffName: string;
  fingerprintId: number;
}): Promise<void> {
  await set(ref(db, `devices/${input.deviceId}/enrollCommand`), {
    active: true,
    fingerprintId: input.fingerprintId,
    staffId: input.staffId,
    staffName: input.staffName,
    status: 'pending',
    message: 'Waiting for ESP32… place finger when LED prompts',
    requestedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

export async function clearFingerprintEnroll(deviceId: string): Promise<void> {
  await update(ref(db, `devices/${deviceId}/enrollCommand`), {
    active: false,
    status: 'idle',
    message: 'Cleared',
    updatedAt: new Date().toISOString(),
  });
}

/** Tell ESP32 to test/verify a fingerprint against the sensor database. */
export async function startFingerprintTest(input: {
  deviceId: string;
  staffId: string;
  staffName: string;
  fingerprintId: number;
}): Promise<void> {
  await set(ref(db, `devices/${input.deviceId}/testCommand`), {
    active: true,
    fingerprintId: input.fingerprintId,
    staffId: input.staffId,
    staffName: input.staffName,
    status: 'pending',
    message: 'Waiting for ESP32… place finger on sensor to verify',
    requestedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

export async function clearFingerprintTest(deviceId: string): Promise<void> {
  await update(ref(db, `devices/${deviceId}/testCommand`), {
    active: false,
    status: 'idle',
    message: 'Cleared',
    updatedAt: new Date().toISOString(),
  });
}

/** Tell ESP32 to wipe all stored fingerprints from the sensor memory. */
export async function startClearAllFingerprints(deviceId: string): Promise<void> {
  await set(ref(db, `devices/${deviceId}/clearCommand`), {
    active: true,
    status: 'pending',
    message: 'Command sent to ESP32: clearing sensor database...',
    requestedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

export async function clearClearAllFingerprints(deviceId: string): Promise<void> {
  await update(ref(db, `devices/${deviceId}/clearCommand`), {
    active: false,
    status: 'idle',
    message: 'Cleared',
    updatedAt: new Date().toISOString(),
  });
}

/** Trigger 1-Second Buzzer Beep on ESP32 hardware for testing. */
export async function triggerBuzzerTest(deviceId: string): Promise<void> {
  await set(ref(db, `devices/${deviceId}/buzzerTestCommand`), {
    active: true,
    status: 'pending',
    updatedAt: new Date().toISOString(),
  });
}

/** Tell ESP32 to tare/zero the scale to 0.0g. */
export async function startTareCommand(deviceId: string): Promise<void> {
  await set(ref(db, `devices/${deviceId}/tareCommand`), {
    active: true,
    status: 'pending',
    updatedAt: new Date().toISOString(),
  });
}

/** Tell ESP32 to calibrate the scale observing weight over a 5-second window with known weight in grams. */
export async function startCalibrateCommand(
  deviceId: string,
  knownWeightGrams: number,
): Promise<void> {
  await set(ref(db, `devices/${deviceId}/calibrateCommand`), {
    active: true,
    knownWeightGrams,
    status: 'pending',
    requestedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

/** Tell ESP32 to activate or deactivate the load sensor. */
export async function startSetActiveCommand(deviceId: string, value: boolean): Promise<void> {
  await set(ref(db, `devices/${deviceId}/setActiveCommand`), {
    active: true,
    value,
    status: 'pending',
    updatedAt: new Date().toISOString(),
  });
}

/** Set state for all 4 LEDs on a bed simultaneously (e.g. for testing all LEDs). */
export async function setAllLEDs(bedId: string, turnOn: boolean): Promise<void> {
  await update(ref(db, `beds/${bedId}/entityLEDs`), {
    doctor: turnOn,
    nurse: turnOn,
    utility: turnOn,
    food: turnOn,
  });
}

export async function addPatientAndBed(
  roomId: string,
  bedNumber: string,
  patient: { name: string; diseaseType: string; prescription: string }
): Promise<void> {
  const cleanedBedNumber = bedNumber.trim();
  // e.g. "Bed A1.02" -> "bed-a102"
  const bedId = cleanedBedNumber.toLowerCase().replace(/[\.#\$\[\]]/g, '').replace(/\s+/g, '-');

  const bedRef = ref(db, `beds/${bedId}`);
  await set(bedRef, {
    bedNumber: cleanedBedNumber,
    roomId,
    patient: {
      name: patient.name,
      diseaseType: patient.diseaseType,
      prescription: patient.prescription,
      admittedAt: new Date().toISOString(),
    },
    saline: {
      status: 'none',
      currentWeightGrams: 0,
      initialWeightGrams: 500,
      percentRemaining: 0,
      lastUpdated: new Date().toISOString(),
    },
    entityLEDs: {
      doctor: false,
      nurse: false,
      utility: false,
      food: false,
    },
  });
}

export async function addStaff(input: {
  name: string;
  role: StaffRole;
  specialty?: string;
  fingerprintId: number;
}): Promise<void> {
  // Sanitize name for Firebase child path key
  const staffId = input.name.toLowerCase().trim().replace(/[\.#\$\[\]]/g, '').replace(/\s+/g, '-');
  const staffRef = ref(db, `staff/${staffId}`);
  await set(staffRef, {
    name: input.name,
    role: input.role,
    specialty: input.specialty || '',
    fingerprintId: input.fingerprintId,
    stats: {
      tasksCompleted: 0,
      avgResponseTimeSeconds: 0,
      totalResponseTimeSeconds: 0,
    },
  });
}

export async function deleteStaff(staffId: string): Promise<void> {
  await remove(ref(db, `staff/${staffId}`));
}

export async function deletePatient(bedId: string): Promise<void> {
  await remove(ref(db, `beds/${bedId}`));
}

export async function deleteTask(taskId: string): Promise<void> {
  const taskRef = ref(db, `tasks/${taskId}`);
  const snap = await get(taskRef);
  if (snap.exists()) {
    const task = snap.val() as Task;
    await remove(taskRef);
    if (task.status === 'pending') {
      await syncEntityLEDs(task.bedId);
    }
  }
}
