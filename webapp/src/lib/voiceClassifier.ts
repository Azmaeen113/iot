/**
 * Rule-based voice request classifier — placeholder for on-device ML on Raspberry Pi.
 *
 * Drop-in replacement: keep the same `classifyVoiceRequest(text)` signature and return type.
 * A future Pi service would write to the same Firebase `/tasks` path with identical fields.
 *
 * BUSINESS RULE: Patient voice requests NEVER create a Doctor task directly.
 * Doctor-level urgency is routed to Nurse with `escalationSuggested: "doctor"`.
 */
import type { EntityType } from '../types';

export interface VoiceClassification {
  entity: EntityType | 'none';
  description: string;
  escalationSuggested: 'doctor' | null;
  sentiment: string;
}

const DOCTOR_KEYWORDS = [
  'doctor',
  'physician',
  'emergency',
  'urgent',
  'pain',
  'hurt',
  'hurting',
  'ache',
  'chest pain',
  "can't breathe",
  'cannot breathe',
  'breathing',
  'dizzy',
  'fever',
  'bleeding',
  'worse',
  'critical',
  'ডাক্তার',
  'জরুরি',
  'ব্যথা',
  'শ্বাস',
];

const FOOD_KEYWORDS = [
  'food',
  'hungry',
  'meal',
  'eat',
  'breakfast',
  'lunch',
  'dinner',
  'snack',
  'thirsty',
  'drink',
  'water',
  'juice',
  'খাবার',
  'খিদে',
  'পানি',
  'চা',
  'দুধ',
  'ভাত',
];

const UTILITY_KEYWORDS = [
  'clean',
  'cleaning',
  'bedsheet',
  'sheet',
  'blanket',
  'pillow',
  'bathroom',
  'toilet',
  'trash',
  'spill',
  'towel',
  'light',
  'temperature',
  'cold',
  'hot',
  'fan',
  'চাদর',
  'পরিষ্কার',
  'গরম',
  'ঠান্ডা',
  'পাখা',
];

const NURSE_KEYWORDS = [
  'nurse',
  'medication',
  'medicine',
  'injection',
  'iv',
  'saline',
  'drip',
  'bandage',
  'help',
  'assistance',
  'নার্স',
  'ওষুধ',
  'ইনজেকশন',
  'স্যালাইন',
  'সাহায্য',
];

function containsAny(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

function cleanDescription(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return 'Patient assistance requested';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function classifyVoiceRequest(text: string): VoiceClassification {
  const lower = text.toLowerCase().trim();

  if (!lower) {
    return {
      entity: 'none',
      description: 'Patient assistance requested',
      escalationSuggested: null,
      sentiment: 'Neutral',
    };
  }

  const description = cleanDescription(text);

  if (containsAny(lower, DOCTOR_KEYWORDS)) {
    return {
      entity: 'nurse',
      description,
      escalationSuggested: 'doctor',
      sentiment: 'Pain/Discomfort',
    };
  }

  if (containsAny(lower, FOOD_KEYWORDS)) {
    return {
      entity: 'food',
      description,
      escalationSuggested: null,
      sentiment: 'Neutral',
    };
  }

  if (containsAny(lower, UTILITY_KEYWORDS)) {
    return {
      entity: 'utility',
      description,
      escalationSuggested: null,
      sentiment: 'Neutral',
    };
  }

  if (containsAny(lower, NURSE_KEYWORDS)) {
    return {
      entity: 'nurse',
      description,
      escalationSuggested: null,
      sentiment: 'Neutral',
    };
  }

  return {
    entity: 'none',
    description,
    escalationSuggested: null,
    sentiment: 'Neutral',
  };
}

/** Patient-facing label — never exposes escalation logic. */
export function patientConfirmationEntity(entity: EntityType | 'none'): string {
  const labels: Record<EntityType | 'none', string> = {
    doctor: 'Doctor',
    nurse: 'Nurse',
    utility: 'Utility',
    food: 'Food',
    none: 'None',
  };
  return labels[entity];
}
