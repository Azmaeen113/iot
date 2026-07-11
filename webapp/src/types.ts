export type SalineStatus = 'active' | 'low' | 'empty' | 'none' | 'inactive' | 'off' | 'measuring';
export type EntityType = 'doctor' | 'nurse' | 'utility' | 'food';
export type TaskSource = 'voice' | 'manual' | 'saline-alert' | 'nurse-escalation';
export type TaskStatus = 'pending' | 'done';
export type StaffRole = EntityType;
export type UserRole = StaffRole | 'admin';

export interface Patient {
  name: string;
  diseaseType: string;
  prescription: string;
  admittedAt: string;
}

export interface Saline {
  status: SalineStatus;
  currentWeightGrams: number;
  initialWeightGrams: number;
  percentRemaining: number;
  lastUpdated: string;
}

export interface EntityLEDs {
  doctor: boolean;
  nurse: boolean;
  utility: boolean;
  food: boolean;
}

export interface Bed {
  bedNumber: string;
  roomId: string;
  patient: Patient;
  saline: Saline;
  entityLEDs: EntityLEDs;
  lastVoice?: LastVoice | null;
}

export interface BedWithId extends Bed {
  id: string;
}

export interface Task {
  bedId: string;
  entity: EntityType;
  description: string;
  source: TaskSource;
  escalationSuggested: 'doctor' | null;
  status: TaskStatus;
  createdAt: string;
  completedAt: string | null;
  completedByStaffId: string | null;
  responseTimeSeconds: number | null;
}

export interface TaskWithId extends Task {
  id: string;
}

export interface StaffStats {
  tasksCompleted: number;
  avgResponseTimeSeconds: number;
  totalResponseTimeSeconds: number;
}

export interface Staff {
  name: string;
  role: StaffRole;
  specialty: string | null;
  fingerprintId: number;
  stats: StaffStats;
}

export interface StaffWithId extends Staff {
  id: string;
}

export interface TestCommand {
  active: boolean;
  fingerprintId: number;
  staffId: string;
  staffName?: string;
  status: 'idle' | 'pending' | 'waiting_finger' | 'verified' | 'failed' | 'warning';
  message?: string;
  matchedStaffName?: string;
  matchedRole?: string;
  matchedId?: number;
  requestedAt?: string;
  updatedAt?: string;
}

export interface ClearCommand {
  active: boolean;
  status: 'idle' | 'pending' | 'clearing' | 'success' | 'failed';
  message?: string;
  requestedAt?: string;
  updatedAt?: string;
}

export interface Device {
  bedId: string;
  lastSeen: string;
  wifiConnected: boolean;
  firmwareVersion: string;
  enrollCommand?: EnrollCommand | null;
  testCommand?: TestCommand | null;
  clearCommand?: ClearCommand | null;
}

export interface DeviceWithId extends Device {
  id: string;
}

export interface VoiceMessage {
  bedId: string;
  bedNumber?: string;
  transcript: string;
  entity: EntityType | 'none';
  description: string;
  escalationSuggested: 'doctor' | null;
  createdAt: string;
  language?: string;
  deviceId?: string;
  audioUrl?: string;
  rawPeak?: number;
  sentiment?: string;
}

export interface VoiceMessageWithId extends VoiceMessage {
  id: string;
}

export interface EnrollCommand {
  active: boolean;
  fingerprintId: number;
  staffId: string;
  staffName?: string;
  status: 'idle' | 'pending' | 'waiting_finger' | 'success' | 'failed';
  message?: string;
  requestedAt?: string;
  updatedAt?: string;
}

export interface LastVoice {
  transcript: string;
  entity: EntityType | 'none';
  description: string;
  escalationSuggested: 'doctor' | null;
  createdAt: string;
  language?: string;
  audioUrl?: string;
  rawPeak?: number;
  sentiment?: string;
}

export interface CreateTaskInput {
  bedId: string;
  entity: EntityType;
  description: string;
  source: TaskSource;
  escalationSuggested?: 'doctor' | null;
}

export const ENTITY_LABELS: Record<EntityType, string> = {
  doctor: 'Doctor',
  nurse: 'Nurse',
  utility: 'Utility',
  food: 'Food',
};

export const ENTITY_COLORS: Record<EntityType, string> = {
  doctor: 'bg-violet-500',
  nurse: 'bg-sky-500',
  utility: 'bg-amber-500',
  food: 'bg-emerald-500',
};
