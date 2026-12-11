-- Enable required PostgreSQL extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =============================================================================
-- ENUMS
-- =============================================================================

CREATE TYPE "RoleCode" AS ENUM ('CITIZEN', 'VOLUNTEER', 'COORDINATOR', 'ADMINISTRATOR');
CREATE TYPE "IncidentCategory" AS ENUM ('MEDICAL', 'FOOD_AND_WATER', 'RESCUE', 'SHELTER');
CREATE TYPE "HazardType" AS ENUM ('FLOOD', 'EARTHQUAKE', 'CYCLONE', 'HEATWAVE', 'LANDSLIDE', 'FIRE', 'MEDICAL_EMERGENCY', 'OTHER');
CREATE TYPE "IncidentPriority" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'RESOLVED', 'UNVERIFIED');
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'VERIFIED', 'ASSIGNED', 'EN_ROUTE', 'ASSISTANCE_PROVIDED', 'RESOLVED', 'CANCELLED', 'DUPLICATE', 'REJECTED', 'NEEDS_REVIEW');
CREATE TYPE "VolunteerVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED');
CREATE TYPE "VolunteerAvailability" AS ENUM ('AVAILABLE', 'BUSY', 'OFFLINE', 'UNAVAILABLE');
CREATE TYPE "AssignmentStatus" AS ENUM ('PROPOSED', 'PENDING_ACCEPTANCE', 'ACCEPTED', 'DECLINED', 'EN_ROUTE', 'ON_SCENE', 'COMPLETED', 'FAILED', 'CANCELLED');
CREATE TYPE "ResourceType" AS ENUM ('FOOD', 'DRINKING_WATER', 'MEDICAL_SUPPLIES', 'VEHICLES', 'TEMPORARY_SHELTER', 'BLANKETS', 'OTHER_RELIEF');
CREATE TYPE "ResourceAvailability" AS ENUM ('AVAILABLE', 'LOW_STOCK', 'RESERVED', 'DEPLETED', 'UNAVAILABLE');
CREATE TYPE "LocationSource" AS ENUM ('GPS', 'MANUAL_PIN', 'NETWORK', 'OFFLINE_DRAFT');
CREATE TYPE "ContactPreference" AS ENUM ('PHONE', 'IN_APP', 'SMS_FALLBACK', 'ANY');
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP', 'PUSH_FCM', 'PUSH_EXPO', 'EMAIL', 'SOCKET');
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'QUEUED', 'SENT', 'FAILED', 'READ');

-- =============================================================================
-- TABLES
-- =============================================================================

CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(255) NOT NULL,
    "phone" VARCHAR(32),
    "password_hash" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "preferred_language" VARCHAR(10) NOT NULL DEFAULT 'en',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "email_verified_at" TIMESTAMPTZ(6),
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" "RoleCode" NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "permissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "module" VARCHAR(60) NOT NULL,
    "description" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "role_permissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "family_id" UUID NOT NULL,
    "device_info" VARCHAR(255),
    "ip_address" VARCHAR(64),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "citizen_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "emergency_contact_name" VARCHAR(120),
    "emergency_contact_phone" VARCHAR(32),
    "accessibility_notes" VARCHAR(500),
    "vulnerability_flags" JSONB,
    "preferred_contact_method" VARCHAR(32),
    "default_region" VARCHAR(120),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "citizen_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "volunteer_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "verification_status" "VolunteerVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "availability" "VolunteerAvailability" NOT NULL DEFAULT 'OFFLINE',
    "location_sharing_consent" BOOLEAN NOT NULL DEFAULT false,
    "base_latitude" DECIMAL(9,6),
    "base_longitude" DECIMAL(9,6),
    "base_geom" geography(Point, 4326),
    "city" VARCHAR(120),
    "region" VARCHAR(120),
    "max_radius_km" INTEGER NOT NULL DEFAULT 15,
    "available_resources" JSONB,
    "bio" VARCHAR(500),
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "volunteer_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "skills" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "category" VARCHAR(64) NOT NULL,
    "requires_certification" BOOLEAN NOT NULL DEFAULT false,
    "description" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "volunteer_skills" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "volunteer_profile_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "certification_ref" VARCHAR(120),
    "years_experience" INTEGER NOT NULL DEFAULT 0,
    "verified_by_coordinator" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "volunteer_skills_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "volunteer_verifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "volunteer_profile_id" UUID NOT NULL,
    "document_type" VARCHAR(64) NOT NULL,
    "document_storage_key" VARCHAR(512) NOT NULL,
    "status" "VolunteerVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by_user_id" UUID,
    "review_notes" VARCHAR(500),
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "volunteer_verifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "volunteer_locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "volunteer_profile_id" UUID NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "geom" geography(Point, 4326),
    "accuracy_meters" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "speed_mps" DOUBLE PRECISION,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "volunteer_locations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "disaster_zones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(160) NOT NULL,
    "hazard_type" "HazardType" NOT NULL,
    "severity" "IncidentPriority" NOT NULL DEFAULT 'HIGH',
    "description" VARCHAR(500),
    "boundary" geography(Polygon, 4326),
    "center_latitude" DECIMAL(9,6),
    "center_longitude" DECIMAL(9,6),
    "center_geom" geography(Point, 4326),
    "radius_meters" DOUBLE PRECISION,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "disaster_zones_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "incidents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference_code" VARCHAR(32) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "reporter_user_id" UUID NOT NULL,
    "disaster_zone_id" UUID,
    "category" "IncidentCategory" NOT NULL,
    "hazard_type" "HazardType" NOT NULL DEFAULT 'OTHER',
    "priority" "IncidentPriority" NOT NULL DEFAULT 'UNVERIFIED',
    "calculated_priority_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "priority_overridden_by" UUID,
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "title" VARCHAR(160),
    "description" TEXT NOT NULL,
    "affected_people_count" INTEGER NOT NULL DEFAULT 1,
    "immediate_danger" BOOLEAN NOT NULL DEFAULT false,
    "medical_urgency" VARCHAR(32) NOT NULL DEFAULT 'NONE',
    "environmental_hazards" JSONB,
    "vulnerability_context" VARCHAR(400),
    "required_assistance" JSONB,
    "contact_preference" "ContactPreference" NOT NULL DEFAULT 'ANY',
    "attachment_keys" JSONB,
    "verified_at" TIMESTAMPTZ(6),
    "assigned_at" TIMESTAMPTZ(6),
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "incident_locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "incident_id" UUID NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "geom" geography(Point, 4326),
    "accuracy_meters" DOUBLE PRECISION,
    "address_text" VARCHAR(300),
    "landmark" VARCHAR(200),
    "source" "LocationSource" NOT NULL DEFAULT 'GPS',
    "is_exact_restricted" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "incident_locations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "incident_updates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "incident_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "previous_status" "IncidentStatus",
    "new_status" "IncidentStatus",
    "previous_priority" "IncidentPriority",
    "new_priority" "IncidentPriority",
    "note" TEXT,
    "evidence_keys" JSONB,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "incident_updates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "incident_id" UUID NOT NULL,
    "volunteer_profile_id" UUID NOT NULL,
    "assigned_by_user_id" UUID NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'PENDING_ACCEPTANCE',
    "match_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "coordinator_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "decline_reason" VARCHAR(400),
    "safety_concern_note" VARCHAR(500),
    "accepted_at" TIMESTAMPTZ(6),
    "en_route_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "resources" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "resource_type" "ResourceType" NOT NULL,
    "unit" VARCHAR(32) NOT NULL,
    "description" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "resources_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "resource_inventory" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resource_id" UUID NOT NULL,
    "disaster_zone_id" UUID,
    "owner_user_id" UUID,
    "organization_name" VARCHAR(160),
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "availability" "ResourceAvailability" NOT NULL DEFAULT 'AVAILABLE',
    "location_name" VARCHAR(200) NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "geom" geography(Point, 4326),
    "last_restocked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "resource_inventory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL DEFAULT 'IN_APP',
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "payload" JSONB,
    "read_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "device_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "platform" VARCHAR(20) NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "token" VARCHAR(512) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "actor_role" VARCHAR(64),
    "action" VARCHAR(120) NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" VARCHAR(120),
    "before_state" JSONB,
    "after_state" JSONB,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(512),
    "request_id" VARCHAR(120),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- =============================================================================
-- INDEXES & CONSTRAINTS
-- =============================================================================

CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");
CREATE INDEX "users_is_active_deleted_at_idx" ON "users"("is_active", "deleted_at");

CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");
CREATE INDEX "permissions_module_idx" ON "permissions"("module");

CREATE UNIQUE INDEX "user_roles_user_id_role_id_key" ON "user_roles"("user_id", "role_id");
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

CREATE UNIQUE INDEX "role_permissions_role_id_permission_id_key" ON "role_permissions"("role_id", "permission_id");
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");
CREATE INDEX "refresh_tokens_user_id_revoked_at_idx" ON "refresh_tokens"("user_id", "revoked_at");
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

CREATE UNIQUE INDEX "citizen_profiles_user_id_key" ON "citizen_profiles"("user_id");
CREATE UNIQUE INDEX "volunteer_profiles_user_id_key" ON "volunteer_profiles"("user_id");
CREATE INDEX "volunteer_profiles_verification_status_availability_idx" ON "volunteer_profiles"("verification_status", "availability");

CREATE UNIQUE INDEX "skills_code_key" ON "skills"("code");
CREATE UNIQUE INDEX "volunteer_skills_volunteer_profile_id_skill_id_key" ON "volunteer_skills"("volunteer_profile_id", "skill_id");
CREATE INDEX "volunteer_skills_skill_id_idx" ON "volunteer_skills"("skill_id");
CREATE INDEX "volunteer_verifications_volunteer_profile_id_status_idx" ON "volunteer_verifications"("volunteer_profile_id", "status");
CREATE INDEX "volunteer_locations_volunteer_profile_id_recorded_at_idx" ON "volunteer_locations"("volunteer_profile_id", "recorded_at" DESC);

CREATE INDEX "disaster_zones_is_active_hazard_type_idx" ON "disaster_zones"("is_active", "hazard_type");
CREATE UNIQUE INDEX "incidents_reference_code_key" ON "incidents"("reference_code");
CREATE UNIQUE INDEX "incidents_idempotency_key_key" ON "incidents"("idempotency_key");
CREATE INDEX "incidents_status_priority_created_at_idx" ON "incidents"("status", "priority", "created_at" DESC);
CREATE INDEX "incidents_reporter_user_id_created_at_idx" ON "incidents"("reporter_user_id", "created_at" DESC);
CREATE INDEX "incidents_category_status_idx" ON "incidents"("category", "status");

CREATE UNIQUE INDEX "incident_locations_incident_id_key" ON "incident_locations"("incident_id");
CREATE INDEX "incident_updates_incident_id_created_at_idx" ON "incident_updates"("incident_id", "created_at" DESC);

CREATE INDEX "assignments_incident_id_status_idx" ON "assignments"("incident_id", "status");
CREATE INDEX "assignments_volunteer_profile_id_status_idx" ON "assignments"("volunteer_profile_id", "status");

-- Concurrency guard: prevent conflicting active assignments for the same volunteer
CREATE UNIQUE INDEX "uidx_assignments_active_volunteer"
  ON "assignments"("volunteer_profile_id")
  WHERE "status" IN ('ACCEPTED', 'EN_ROUTE', 'ON_SCENE');

CREATE UNIQUE INDEX "resources_code_key" ON "resources"("code");
CREATE INDEX "resources_resource_type_idx" ON "resources"("resource_type");
CREATE INDEX "resource_inventory_resource_id_availability_idx" ON "resource_inventory"("resource_id", "availability");
CREATE INDEX "resource_inventory_disaster_zone_id_idx" ON "resource_inventory"("disaster_zone_id");

CREATE INDEX "notifications_user_id_read_at_created_at_idx" ON "notifications"("user_id", "read_at", "created_at" DESC);
CREATE UNIQUE INDEX "device_tokens_token_key" ON "device_tokens"("token");
CREATE INDEX "device_tokens_user_id_platform_idx" ON "device_tokens"("user_id", "platform");

CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at" DESC);
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at" DESC);

-- =============================================================================
-- POSTGIS SPATIAL INDEXES (GIST)
-- =============================================================================

CREATE INDEX "idx_incident_locations_geom" ON "incident_locations" USING GIST ("geom");
CREATE INDEX "idx_volunteer_locations_geom" ON "volunteer_locations" USING GIST ("geom");
CREATE INDEX "idx_volunteer_profiles_base_geom" ON "volunteer_profiles" USING GIST ("base_geom");
CREATE INDEX "idx_disaster_zones_boundary" ON "disaster_zones" USING GIST ("boundary");
CREATE INDEX "idx_disaster_zones_center_geom" ON "disaster_zones" USING GIST ("center_geom");
CREATE INDEX "idx_resource_inventory_geom" ON "resource_inventory" USING GIST ("geom");

-- =============================================================================
-- POSTGIS GEOGRAPHY SYNC TRIGGERS
-- =============================================================================

CREATE OR REPLACE FUNCTION resqnet_sync_lat_lng_geom() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.geom := ST_SetSRID(ST_MakePoint(NEW.longitude::double precision, NEW.latitude::double precision), 4326)::geography;
  ELSE
    NEW.geom := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION resqnet_sync_volunteer_base_geom() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.base_latitude IS NOT NULL AND NEW.base_longitude IS NOT NULL THEN
    NEW.base_geom := ST_SetSRID(ST_MakePoint(NEW.base_longitude::double precision, NEW.base_latitude::double precision), 4326)::geography;
  ELSE
    NEW.base_geom := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_incident_locations_sync_geom
  BEFORE INSERT OR UPDATE OF latitude, longitude ON "incident_locations"
  FOR EACH ROW EXECUTE FUNCTION resqnet_sync_lat_lng_geom();

CREATE TRIGGER trg_volunteer_locations_sync_geom
  BEFORE INSERT OR UPDATE OF latitude, longitude ON "volunteer_locations"
  FOR EACH ROW EXECUTE FUNCTION resqnet_sync_lat_lng_geom();

CREATE TRIGGER trg_resource_inventory_sync_geom
  BEFORE INSERT OR UPDATE OF latitude, longitude ON "resource_inventory"
  FOR EACH ROW EXECUTE FUNCTION resqnet_sync_lat_lng_geom();

CREATE TRIGGER trg_volunteer_profiles_sync_base_geom
  BEFORE INSERT OR UPDATE OF base_latitude, base_longitude ON "volunteer_profiles"
  FOR EACH ROW EXECUTE FUNCTION resqnet_sync_volunteer_base_geom();

-- =============================================================================
-- FOREIGN KEYS
-- =============================================================================

ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "citizen_profiles" ADD CONSTRAINT "citizen_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "volunteer_profiles" ADD CONSTRAINT "volunteer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "volunteer_skills" ADD CONSTRAINT "volunteer_skills_volunteer_profile_id_fkey" FOREIGN KEY ("volunteer_profile_id") REFERENCES "volunteer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "volunteer_skills" ADD CONSTRAINT "volunteer_skills_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "volunteer_verifications" ADD CONSTRAINT "volunteer_verifications_volunteer_profile_id_fkey" FOREIGN KEY ("volunteer_profile_id") REFERENCES "volunteer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "volunteer_verifications" ADD CONSTRAINT "volunteer_verifications_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "volunteer_locations" ADD CONSTRAINT "volunteer_locations_volunteer_profile_id_fkey" FOREIGN KEY ("volunteer_profile_id") REFERENCES "volunteer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "disaster_zones" ADD CONSTRAINT "disaster_zones_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "incidents" ADD CONSTRAINT "incidents_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_priority_overridden_by_fkey" FOREIGN KEY ("priority_overridden_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_disaster_zone_id_fkey" FOREIGN KEY ("disaster_zone_id") REFERENCES "disaster_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "incident_locations" ADD CONSTRAINT "incident_locations_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "incident_updates" ADD CONSTRAINT "incident_updates_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "incident_updates" ADD CONSTRAINT "incident_updates_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "assignments" ADD CONSTRAINT "assignments_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_volunteer_profile_id_fkey" FOREIGN KEY ("volunteer_profile_id") REFERENCES "volunteer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "resource_inventory" ADD CONSTRAINT "resource_inventory_resource_id_fkey" FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "resource_inventory" ADD CONSTRAINT "resource_inventory_disaster_zone_id_fkey" FOREIGN KEY ("disaster_zone_id") REFERENCES "disaster_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "resource_inventory" ADD CONSTRAINT "resource_inventory_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
