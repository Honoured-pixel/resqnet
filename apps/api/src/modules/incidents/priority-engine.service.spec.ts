import { describe, expect, it } from 'vitest';
import {
  HazardType,
  IncidentCategory,
  IncidentPriority,
} from '@resqnet/shared-types';
import { PriorityEngineService } from './priority-engine.service';

describe('PriorityEngineService', () => {
  const engine = new PriorityEngineService();

  it('does not assign CRITICAL solely because category is MEDICAL', () => {
    const result = engine.evaluate({
      category: IncidentCategory.MEDICAL,
      hazardType: HazardType.OTHER,
      immediateDanger: false,
      medicalUrgency: 'NONE',
      affectedPeopleCount: 1,
      environmentalHazards: [],
    });

    expect(result.priority).toBe(IncidentPriority.LOW);
    expect(result.score).toBeLessThan(22);
  });

  it('escalates FOOD_AND_WATER or RESCUE to CRITICAL when immediate danger and high impact exist', () => {
    const result = engine.evaluate({
      category: IncidentCategory.FOOD_AND_WATER,
      hazardType: HazardType.FLOOD,
      immediateDanger: true,
      medicalUrgency: 'SEVERE',
      affectedPeopleCount: 20,
      environmentalHazards: ['Rising floodwater', 'Live power lines'],
      vulnerabilityContext: 'Elderly residents and infants trapped on upper floor',
    });

    expect(result.priority).toBe(IncidentPriority.CRITICAL);
    expect(result.score).toBeGreaterThanOrEqual(65);
    expect(result.breakdown.some((b) => b.factor === 'immediate_danger')).toBe(true);
    expect(result.breakdown.some((b) => b.factor === 'vulnerability_accessibility')).toBe(true);
  });

  it('increases priority score as waiting time accumulates', () => {
    const fresh = engine.evaluate({
      category: IncidentCategory.SHELTER,
      hazardType: HazardType.CYCLONE,
      immediateDanger: false,
      medicalUrgency: 'MODERATE',
      affectedPeopleCount: 6,
      environmentalHazards: ['Roof damage'],
      waitingMinutes: 0,
    });

    const delayed = engine.evaluate({
      category: IncidentCategory.SHELTER,
      hazardType: HazardType.CYCLONE,
      immediateDanger: false,
      medicalUrgency: 'MODERATE',
      affectedPeopleCount: 6,
      environmentalHazards: ['Roof damage'],
      waitingMinutes: 75,
    });

    expect(delayed.score).toBeGreaterThan(fresh.score);
    expect(delayed.breakdown.some((b) => b.factor === 'wait_time')).toBe(true);
  });
});
