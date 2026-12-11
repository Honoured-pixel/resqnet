import { Injectable } from '@nestjs/common';
import {
  HazardType,
  IncidentCategory,
  IncidentPriority,
  MedicalUrgencyLevel,
  PriorityFactorBreakdown,
} from '@resqnet/shared-types';

export interface PriorityEvaluationInput {
  category: IncidentCategory;
  hazardType: HazardType;
  immediateDanger: boolean;
  medicalUrgency: MedicalUrgencyLevel;
  affectedPeopleCount: number;
  environmentalHazards: string[];
  vulnerabilityContext?: string | null;
  waitingMinutes?: number;
  isCoordinatorVerified?: boolean;
}

export interface PriorityEvaluationResult {
  score: number;
  priority: IncidentPriority;
  breakdown: PriorityFactorBreakdown[];
}

export interface PriorityWeightsConfig {
  immediateDangerPoints: number;
  medicalUrgencyPoints: Record<MedicalUrgencyLevel, number>;
  vulnerabilityPoints: number;
  coordinatorVerifiedPoints: number;
  hazardContextPoints: Record<HazardType, number>;
  thresholds: {
    critical: number;
    high: number;
    medium: number;
  };
}

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeightsConfig = {
  immediateDangerPoints: 35,
  medicalUrgencyPoints: {
    NONE: 0,
    MODERATE: 14,
    SEVERE: 28,
    LIFE_THREATENING: 40,
  },
  vulnerabilityPoints: 10,
  coordinatorVerifiedPoints: 5,
  hazardContextPoints: {
    [HazardType.FIRE]: 6,
    [HazardType.EARTHQUAKE]: 6,
    [HazardType.LANDSLIDE]: 6,
    [HazardType.MEDICAL_EMERGENCY]: 6,
    [HazardType.FLOOD]: 5,
    [HazardType.CYCLONE]: 5,
    [HazardType.HEATWAVE]: 3,
    [HazardType.OTHER]: 0,
  },
  thresholds: {
    critical: 65,
    high: 42,
    medium: 22,
  },
};

const HIGH_RISK_HAZARD_TERMS = [
  'fire',
  'collapse',
  'flood',
  'rising water',
  'gas',
  'live wire',
  'electric',
  'landslide',
  'trapped',
  'smoke',
  'chemical',
];

@Injectable()
export class PriorityEngineService {
  evaluate(
    input: PriorityEvaluationInput,
    weights: PriorityWeightsConfig = DEFAULT_PRIORITY_WEIGHTS,
  ): PriorityEvaluationResult {
    const breakdown: PriorityFactorBreakdown[] = [];

    if (input.immediateDanger) {
      breakdown.push({
        factor: 'immediate_danger',
        points: weights.immediateDangerPoints,
        detail: 'Reporter indicated active immediate threat to life or safety',
      });
    }

    const medicalPts = weights.medicalUrgencyPoints[input.medicalUrgency] ?? 0;
    if (medicalPts > 0) {
      breakdown.push({
        factor: 'medical_urgency',
        points: medicalPts,
        detail: `Medical urgency level: ${input.medicalUrgency}`,
      });
    }

    const peoplePts = this.scoreAffectedPeople(input.affectedPeopleCount);
    breakdown.push({
      factor: 'affected_people',
      points: peoplePts,
      detail: `${input.affectedPeopleCount} affected person(s) reported`,
    });

    const hazardPts = this.scoreEnvironmentalHazards(input.environmentalHazards);
    if (hazardPts > 0) {
      breakdown.push({
        factor: 'environmental_hazards',
        points: hazardPts,
        detail: `${input.environmentalHazards.length} active environmental hazard(s)`,
      });
    }

    const contextHazardPts = weights.hazardContextPoints[input.hazardType] ?? 0;
    if (contextHazardPts > 0) {
      breakdown.push({
        factor: 'hazard_context',
        points: contextHazardPts,
        detail: `Disaster context: ${input.hazardType}`,
      });
    }

    if (input.vulnerabilityContext && input.vulnerabilityContext.trim().length >= 3) {
      breakdown.push({
        factor: 'vulnerability_accessibility',
        points: weights.vulnerabilityPoints,
        detail: 'Voluntary accessibility or vulnerability context provided',
      });
    }

    const waitMinutes = Math.max(0, input.waitingMinutes ?? 0);
    const waitPts = Math.min(15, Math.floor(waitMinutes / 15) * 3);
    if (waitPts > 0) {
      breakdown.push({
        factor: 'wait_time',
        points: waitPts,
        detail: `Incident waiting ${waitMinutes} minute(s)`,
      });
    }

    if (input.isCoordinatorVerified) {
      breakdown.push({
        factor: 'coordinator_verification',
        points: weights.coordinatorVerifiedPoints,
        detail: 'Verified by emergency coordinator',
      });
    }

    const rawTotal = breakdown.reduce((sum, item) => sum + item.points, 0);
    const score = Math.max(0, Math.min(100, rawTotal));

    let priority: IncidentPriority = IncidentPriority.LOW;
    if (score >= weights.thresholds.critical) {
      priority = IncidentPriority.CRITICAL;
    } else if (score >= weights.thresholds.high) {
      priority = IncidentPriority.HIGH;
    } else if (score >= weights.thresholds.medium) {
      priority = IncidentPriority.MEDIUM;
    }

    return { score, priority, breakdown };
  }

  private scoreAffectedPeople(count: number): number {
    if (count >= 25) return 24;
    if (count >= 10) return 18;
    if (count >= 5) return 13;
    if (count >= 2) return 7;
    return 2;
  }

  private scoreEnvironmentalHazards(hazards: string[]): number {
    if (!hazards || hazards.length === 0) return 0;
    const base = Math.min(14, hazards.length * 5);
    const normalized = hazards.map((h) => h.toLowerCase());
    const hasSevereHazard = normalized.some((h) =>
      HIGH_RISK_HAZARD_TERMS.some((term) => h.includes(term)),
    );
    return Math.min(18, base + (hasSevereHazard ? 5 : 0));
  }
}
