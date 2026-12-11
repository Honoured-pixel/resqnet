import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  HazardType,
  IncidentCategory,
  IncidentPriority,
  VolunteerAvailability,
  VolunteerMatchCandidateDto,
  VolunteerVerificationStatus,
} from '@resqnet/shared-types';
import { PrismaService } from '../../database/prisma.service';

interface RawCandidateRow {
  volunteer_profile_id: string;
  user_id: string;
  full_name: string;
  verification_status: string;
  availability: string;
  city: string | null;
  region: string | null;
  max_radius_km: number;
  available_resources: Prisma.JsonValue | null;
  distance_meters: number | null;
  active_assignments_count: bigint | number;
  skill_codes: string[] | null;
  verified_skill_codes: string[] | null;
}

export interface MatchScoringInput {
  incidentCategory: IncidentCategory;
  incidentHazard: HazardType;
  incidentPriority: IncidentPriority;
  requiredAssistance: string[];
  candidate: {
    volunteerProfileId: string;
    userId: string;
    fullName: string;
    verificationStatus: VolunteerVerificationStatus;
    availability: VolunteerAvailability;
    city: string | null;
    region: string | null;
    maxRadiusKm: number;
    distanceKm: number | null;
    skillCodes: string[];
    verifiedSkillCodes: string[];
    availableResources: string[];
    activeAssignmentsCount: number;
  };
}

const CATEGORY_SKILL_MAP: Record<IncidentCategory, string[]> = {
  [IncidentCategory.MEDICAL]: ['MEDICAL_PRO', 'FIRST_AID', 'TRANSPORTATION'],
  [IncidentCategory.RESCUE]: ['SEARCH_RESCUE', 'FIRST_AID', 'TRANSPORTATION'],
  [IncidentCategory.FOOD_AND_WATER]: ['FOOD_DISTRIBUTION', 'LOGISTICS', 'TRANSPORTATION'],
  [IncidentCategory.SHELTER]: ['SHELTER_COORD', 'GENERAL_RELIEF', 'LOGISTICS'],
};

@Injectable()
export class MatchingEngineService {
  constructor(private readonly prisma: PrismaService) {}

  async findRankedCandidates(
    incidentId: string,
    maxCandidates = 20,
  ): Promise<VolunteerMatchCandidateDto[]> {
    const incident = await this.prisma.incident.findFirst({
      where: { id: incidentId, deletedAt: null },
      include: { location: true },
    });

    if (!incident) {
      throw new NotFoundException({
        code: 'INCIDENT_NOT_FOUND',
        message: 'Incident not found',
      });
    }

    const incLat = incident.location ? Number(incident.location.latitude) : null;
    const incLng = incident.location ? Number(incident.location.longitude) : null;
    const hasCoords = incLat !== null && incLng !== null;

    const distanceExpr = hasCoords
      ? Prisma.sql`ST_Distance(
          COALESCE(latest_vl.geom, vp.base_geom),
          ST_SetSRID(ST_MakePoint(${incLng}, ${incLat}), 4326)::geography
        )`
      : Prisma.sql`NULL::double precision`;

    const rows = await this.prisma.$queryRaw<RawCandidateRow[]>(Prisma.sql`
      SELECT
        vp.id AS volunteer_profile_id,
        vp.user_id,
        u.full_name,
        vp.verification_status::text AS verification_status,
        vp.availability::text AS availability,
        vp.city,
        vp.region,
        vp.max_radius_km,
        vp.available_resources,
        ${distanceExpr} AS distance_meters,
        (
          SELECT COUNT(*)::bigint
          FROM assignments a
          WHERE a.volunteer_profile_id = vp.id
            AND a.status::text IN ('PENDING_ACCEPTANCE', 'ACCEPTED', 'EN_ROUTE', 'ON_SCENE')
        ) AS active_assignments_count,
        COALESCE(
          ARRAY_AGG(DISTINCT s.code) FILTER (WHERE s.code IS NOT NULL),
          ARRAY[]::text[]
        ) AS skill_codes,
        COALESCE(
          ARRAY_AGG(DISTINCT s.code) FILTER (WHERE vs.verified_by_coordinator = true),
          ARRAY[]::text[]
        ) AS verified_skill_codes
      FROM volunteer_profiles vp
      JOIN users u ON u.id = vp.user_id
      LEFT JOIN volunteer_skills vs ON vs.volunteer_profile_id = vp.id
      LEFT JOIN skills s ON s.id = vs.skill_id
      LEFT JOIN LATERAL (
        SELECT vl.geom
        FROM volunteer_locations vl
        WHERE vl.volunteer_profile_id = vp.id
          AND vp.location_sharing_consent = true
        ORDER BY vl.recorded_at DESC
        LIMIT 1
      ) latest_vl ON true
      WHERE vp.deleted_at IS NULL
        AND u.is_active = true
        AND u.deleted_at IS NULL
      GROUP BY vp.id, u.full_name, latest_vl.geom
      LIMIT 100
    `);

    const requiredAssistance = Array.isArray(incident.requiredAssistance)
      ? (incident.requiredAssistance as string[])
      : [];

    const scored = rows.map((row) =>
      this.scoreCandidate({
        incidentCategory: incident.category as IncidentCategory,
        incidentHazard: incident.hazardType as HazardType,
        incidentPriority: incident.priority as IncidentPriority,
        requiredAssistance,
        candidate: {
          volunteerProfileId: row.volunteer_profile_id,
          userId: row.user_id,
          fullName: row.full_name,
          verificationStatus: row.verification_status as VolunteerVerificationStatus,
          availability: row.availability as VolunteerAvailability,
          city: row.city,
          region: row.region,
          maxRadiusKm: row.max_radius_km,
          distanceKm:
            row.distance_meters !== null
              ? Number((row.distance_meters / 1000).toFixed(2))
              : null,
          skillCodes: row.skill_codes ?? [],
          verifiedSkillCodes: row.verified_skill_codes ?? [],
          availableResources: Array.isArray(row.available_resources)
            ? (row.available_resources as string[])
            : [],
          activeAssignmentsCount: Number(row.active_assignments_count ?? 0),
        },
      }),
    );

    return scored
      .sort((a, b) => {
        if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        if (a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        return 0;
      })
      .slice(0, maxCandidates);
  }

  scoreCandidate(input: MatchScoringInput): VolunteerMatchCandidateDto {
    const { candidate, incidentCategory, incidentHazard, incidentPriority, requiredAssistance } =
      input;
    const targetSkills = new Set(CATEGORY_SKILL_MAP[incidentCategory] ?? []);
    if (
      incidentHazard === HazardType.FLOOD ||
      incidentHazard === HazardType.EARTHQUAKE ||
      incidentHazard === HazardType.FIRE
    ) {
      targetSkills.add('SEARCH_RESCUE');
    }

    const matchedSkills = candidate.skillCodes.filter((code) =>
      targetSkills.has(code),
    );
    const hasVerifiedMatch = candidate.verifiedSkillCodes.some((code) =>
      targetSkills.has(code),
    );

    // Eligibility enforcement
    let eligible = true;
    let ineligibleReason: string | null = null;

    if (candidate.verificationStatus !== VolunteerVerificationStatus.VERIFIED) {
      eligible = false;
      ineligibleReason = `Verification status is ${candidate.verificationStatus}`;
    } else if (candidate.availability !== VolunteerAvailability.AVAILABLE) {
      eligible = false;
      ineligibleReason = `Volunteer is ${candidate.availability}`;
    } else if (candidate.activeAssignmentsCount > 0) {
      eligible = false;
      ineligibleReason = 'Already holds an active assignment';
    } else if (
      candidate.distanceKm !== null &&
      candidate.distanceKm > candidate.maxRadiusKm
    ) {
      eligible = false;
      ineligibleReason = `Distance (${candidate.distanceKm} km) exceeds coverage radius (${candidate.maxRadiusKm} km)`;
    } else if (
      (incidentPriority === IncidentPriority.CRITICAL ||
        incidentCategory === IncidentCategory.MEDICAL) &&
      matchedSkills.length === 0
    ) {
      eligible = false;
      ineligibleReason =
        'Restricted critical/medical assignment requires matching medical or rescue skills';
    }

    // Weighted Score (0-100)
    const skillRatio = targetSkills.size > 0 ? matchedSkills.length / targetSkills.size : 0;
    const skillScore = Math.min(
      35,
      Math.round(skillRatio * 30) + (hasVerifiedMatch ? 5 : 0),
    );

    const proximityScore =
      candidate.distanceKm === null
        ? 15
        : Math.max(
            0,
            Math.round(
              30 * (1 - Math.min(candidate.distanceKm, candidate.maxRadiusKm) / Math.max(1, candidate.maxRadiusKm)),
            ),
          );

    const availabilityScore =
      candidate.availability === VolunteerAvailability.AVAILABLE ? 15 : 0;

    const resourceScore = this.scoreResourceCompatibility(
      candidate.availableResources,
      requiredAssistance,
      incidentCategory,
    );

    const workloadScore = candidate.activeAssignmentsCount === 0 ? 10 : 0;

    const totalScore = Math.min(
      100,
      skillScore + proximityScore + availabilityScore + resourceScore + workloadScore,
    );

    return {
      volunteerProfileId: candidate.volunteerProfileId,
      userId: candidate.userId,
      fullName: candidate.fullName,
      verificationStatus: candidate.verificationStatus,
      availability: candidate.availability,
      city: candidate.city,
      region: candidate.region,
      distanceKm: candidate.distanceKm,
      matchedSkills,
      availableResources: candidate.availableResources,
      activeAssignmentsCount: candidate.activeAssignmentsCount,
      eligible,
      ineligibleReason,
      totalScore,
      scoreBreakdown: {
        skillScore,
        proximityScore,
        availabilityScore,
        resourceScore,
        workloadScore,
      },
    };
  }

  private scoreResourceCompatibility(
    volunteerResources: string[],
    requiredAssistance: string[],
    category: IncidentCategory,
  ): number {
    if (volunteerResources.length === 0) return 0;
    const normResources = volunteerResources.map((r) => r.toLowerCase());
    const keywords = [
      ...requiredAssistance.map((a) => a.toLowerCase()),
      category.toLowerCase().replace(/_/g, ' '),
    ];

    let matches = 0;
    for (const res of normResources) {
      if (
        keywords.some((kw) =>
          kw.split(/\s+/).some((word) => word.length > 3 && res.includes(word)),
        )
      ) {
        matches += 1;
      }
    }

    if (matches >= 2) return 10;
    if (matches === 1) return 7;
    return 3;
  }
}
