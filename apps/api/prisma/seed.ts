import { PrismaClient, RoleCode, ResourceType, VolunteerAvailability, VolunteerVerificationStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { PERMISSIONS } from '@resqnet/shared-types';

const prisma = new PrismaClient();

const ROLE_DEFINITIONS: Array<{ code: RoleCode; name: string; description: string }> = [
  { code: RoleCode.CITIZEN, name: 'Citizen', description: 'Can submit and track SOS emergency reports' },
  { code: RoleCode.VOLUNTEER, name: 'Volunteer', description: 'Can onboard, accept assignments, and update rescue progress' },
  { code: RoleCode.COORDINATOR, name: 'Coordinator', description: 'Can verify incidents, assign volunteers, manage zones and resources' },
  { code: RoleCode.ADMINISTRATOR, name: 'Administrator', description: 'Full system configuration, user management, and audit review' },
];

const PERMISSION_DEFINITIONS = [
  { code: PERMISSIONS.INCIDENT_CREATE, name: 'Create Incident SOS', module: 'incidents' },
  { code: PERMISSIONS.INCIDENT_READ_OWN, name: 'Read Own Incidents', module: 'incidents' },
  { code: PERMISSIONS.INCIDENT_READ_ALL, name: 'Read All Incidents', module: 'incidents' },
  { code: PERMISSIONS.INCIDENT_VERIFY, name: 'Verify Incidents', module: 'incidents' },
  { code: PERMISSIONS.INCIDENT_OVERRIDE_PRIORITY, name: 'Override Priority', module: 'incidents' },
  { code: PERMISSIONS.INCIDENT_ASSIGN, name: 'Assign Incidents', module: 'incidents' },
  { code: PERMISSIONS.INCIDENT_RESOLVE, name: 'Resolve Incidents', module: 'incidents' },
  { code: PERMISSIONS.VOLUNTEER_ONBOARD, name: 'Volunteer Onboarding', module: 'volunteers' },
  { code: PERMISSIONS.VOLUNTEER_VERIFY, name: 'Verify Volunteer Credentials', module: 'volunteers' },
  { code: PERMISSIONS.VOLUNTEER_READ_ALL, name: 'View Volunteer Roster', module: 'volunteers' },
  { code: PERMISSIONS.ASSIGNMENT_RESPOND, name: 'Respond to Assignments', module: 'assignments' },
  { code: PERMISSIONS.ASSIGNMENT_UPDATE, name: 'Update Assignment Progress', module: 'assignments' },
  { code: PERMISSIONS.RESOURCE_READ, name: 'View Relief Resources', module: 'resources' },
  { code: PERMISSIONS.RESOURCE_MANAGE, name: 'Manage Relief Resources', module: 'resources' },
  { code: PERMISSIONS.ZONE_MANAGE, name: 'Manage Disaster Zones', module: 'geospatial' },
  { code: PERMISSIONS.ANALYTICS_READ, name: 'Read Operational Analytics', module: 'analytics' },
  { code: PERMISSIONS.USER_MANAGE, name: 'Manage Users and Roles', module: 'admin' },
  { code: PERMISSIONS.AUDIT_READ, name: 'Read Audit Logs', module: 'audit' },
];

const ROLE_PERMISSION_MAP: Record<RoleCode, string[]> = {
  [RoleCode.CITIZEN]: [
    PERMISSIONS.INCIDENT_CREATE,
    PERMISSIONS.INCIDENT_READ_OWN,
    PERMISSIONS.RESOURCE_READ,
  ],
  [RoleCode.VOLUNTEER]: [
    PERMISSIONS.INCIDENT_CREATE,
    PERMISSIONS.INCIDENT_READ_OWN,
    PERMISSIONS.VOLUNTEER_ONBOARD,
    PERMISSIONS.ASSIGNMENT_RESPOND,
    PERMISSIONS.ASSIGNMENT_UPDATE,
    PERMISSIONS.RESOURCE_READ,
  ],
  [RoleCode.COORDINATOR]: [
    PERMISSIONS.INCIDENT_CREATE,
    PERMISSIONS.INCIDENT_READ_OWN,
    PERMISSIONS.INCIDENT_READ_ALL,
    PERMISSIONS.INCIDENT_VERIFY,
    PERMISSIONS.INCIDENT_OVERRIDE_PRIORITY,
    PERMISSIONS.INCIDENT_ASSIGN,
    PERMISSIONS.INCIDENT_RESOLVE,
    PERMISSIONS.VOLUNTEER_VERIFY,
    PERMISSIONS.VOLUNTEER_READ_ALL,
    PERMISSIONS.RESOURCE_READ,
    PERMISSIONS.RESOURCE_MANAGE,
    PERMISSIONS.ZONE_MANAGE,
    PERMISSIONS.ANALYTICS_READ,
  ],
  [RoleCode.ADMINISTRATOR]: Object.values(PERMISSIONS),
};

const SKILLS_CATALOG = [
  { code: 'FIRST_AID', name: 'First Aid & CPR', category: 'medical', requiresCertification: true },
  { code: 'MEDICAL_PRO', name: 'Licensed Medical Practitioner', category: 'medical', requiresCertification: true },
  { code: 'SEARCH_RESCUE', name: 'Urban & Flood Search and Rescue', category: 'rescue', requiresCertification: true },
  { code: 'FOOD_DISTRIBUTION', name: 'Food & Water Distribution', category: 'relief', requiresCertification: false },
  { code: 'TRANSPORTATION', name: 'Emergency Transportation', category: 'logistics', requiresCertification: true },
  { code: 'SHELTER_COORD', name: 'Shelter Coordination', category: 'shelter', requiresCertification: false },
  { code: 'GENERAL_RELIEF', name: 'General Community Relief', category: 'relief', requiresCertification: false },
  { code: 'LOGISTICS', name: 'Supply Chain & Logistics', category: 'logistics', requiresCertification: false },
];

const RESOURCE_CATALOG = [
  { code: 'FOOD_PACKETS', name: 'Emergency Ready-to-Eat Food Rations', resourceType: ResourceType.FOOD, unit: 'packs' },
  { code: 'DRINKING_WATER', name: 'Potable Drinking Water', resourceType: ResourceType.DRINKING_WATER, unit: 'liters' },
  { code: 'TRAUMA_KIT', name: 'First Aid & Trauma Kit', resourceType: ResourceType.MEDICAL_SUPPLIES, unit: 'kits' },
  { code: 'RESCUE_VEHICLE', name: '4x4 Evacuation Vehicle', resourceType: ResourceType.VEHICLES, unit: 'vehicles' },
  { code: 'TEMP_SHELTER', name: 'Temporary Relief Shelter Capacity', resourceType: ResourceType.TEMPORARY_SHELTER, unit: 'beds' },
  { code: 'THERMAL_BLANKETS', name: 'Thermal Emergency Blankets', resourceType: ResourceType.BLANKETS, unit: 'units' },
];

async function main() {
  console.warn('[seed] Seeding RBAC roles and permissions...');
  for (const roleDef of ROLE_DEFINITIONS) {
    await prisma.role.upsert({
      where: { code: roleDef.code },
      update: { name: roleDef.name, description: roleDef.description },
      create: roleDef,
    });
  }

  for (const permDef of PERMISSION_DEFINITIONS) {
    await prisma.permission.upsert({
      where: { code: permDef.code },
      update: { name: permDef.name, module: permDef.module },
      create: permDef,
    });
  }

  const allRoles = await prisma.role.findMany();
  const allPerms = await prisma.permission.findMany();
  const permMap = new Map(allPerms.map((p) => [p.code, p.id]));

  for (const role of allRoles) {
    const codes = ROLE_PERMISSION_MAP[role.code] ?? [];
    for (const code of codes) {
      const permissionId = permMap.get(code);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
    }
  }

  console.warn('[seed] Seeding standard emergency skills and resource catalog...');
  for (const skill of SKILLS_CATALOG) {
    await prisma.skill.upsert({
      where: { code: skill.code },
      update: { name: skill.name, category: skill.category, requiresCertification: skill.requiresCertification },
      create: skill,
    });
  }

  for (const resource of RESOURCE_CATALOG) {
    await prisma.resource.upsert({
      where: { code: resource.code },
      update: { name: resource.name, resourceType: resource.resourceType, unit: resource.unit },
      create: resource,
    });
  }

  // Dev/Demo accounts are strictly excluded from production unless explicitly opted in
  if (process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO_ACCOUNTS === 'true') {
    console.warn('[seed] Creating non-production demo accounts...');
    const roleMap = new Map(allRoles.map((r) => [r.code, r.id]));
    const demoPassword = await argon2.hash('ResqnetDemo#2026', { type: argon2.argon2id });

    const demoUsers = [
      { email: 'admin@resqnet.local', fullName: 'ResQNet System Admin', role: RoleCode.ADMINISTRATOR },
      { email: 'coordinator@resqnet.local', fullName: 'Maya Nair (Coordinator)', role: RoleCode.COORDINATOR },
      { email: 'volunteer@resqnet.local', fullName: 'Rohan Verma (Volunteer)', role: RoleCode.VOLUNTEER },
      { email: 'citizen@resqnet.local', fullName: 'Priya Patel (Citizen)', role: RoleCode.CITIZEN },
    ];

    for (const demo of demoUsers) {
      const user = await prisma.user.upsert({
        where: { email: demo.email },
        update: { fullName: demo.fullName },
        create: {
          email: demo.email,
          fullName: demo.fullName,
          passwordHash: demoPassword,
          isActive: true,
          emailVerifiedAt: new Date(),
        },
      });

      const roleId = roleMap.get(demo.role);
      if (roleId) {
        await prisma.userRole.upsert({
          where: { userId_roleId: { userId: user.id, roleId } },
          update: {},
          create: { userId: user.id, roleId },
        });
      }

      if (demo.role === RoleCode.CITIZEN) {
        await prisma.citizenProfile.upsert({
          where: { userId: user.id },
          update: {},
          create: { userId: user.id, defaultRegion: 'Metro Central' },
        });
      }

      if (demo.role === RoleCode.VOLUNTEER) {
        await prisma.volunteerProfile.upsert({
          where: { userId: user.id },
          update: {},
          create: {
            userId: user.id,
            verificationStatus: VolunteerVerificationStatus.VERIFIED,
            availability: VolunteerAvailability.AVAILABLE,
            city: 'Mumbai',
            region: 'Western Suburbs',
            verifiedAt: new Date(),
          },
        });
      }
    }
  }

  console.warn('[seed] Complete.');
}

main()
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
