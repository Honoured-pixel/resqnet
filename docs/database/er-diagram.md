# ResQNet — Database Entity-Relationship Diagram

```mermaid
erDiagram
    users {
        uuid id PK
        string email UK
        string phone UK
        string password_hash
        string full_name
        boolean is_active
        timestamp last_login_at
        timestamp deleted_at
    }
    roles {
        uuid id PK
        RoleCode code UK
        string name
    }
    permissions {
        uuid id PK
        string code UK
        string module
    }
    user_roles {
        uuid id PK
        uuid user_id FK
        uuid role_id FK
        uuid assigned_by FK
    }
    role_permissions {
        uuid id PK
        uuid role_id FK
        uuid permission_id FK
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        string token_hash UK
        uuid family_id
        timestamp expires_at
        timestamp revoked_at
    }
    citizen_profiles {
        uuid id PK
        uuid user_id FK
        string emergency_contact_name
        string emergency_contact_phone
        jsonb vulnerability_flags
    }
    volunteer_profiles {
        uuid id PK
        uuid user_id FK
        VolunteerVerificationStatus verification_status
        VolunteerAvailability availability
        boolean location_sharing_consent
        geography base_geom
    }
    skills {
        uuid id PK
        string code UK
        string name
        string category
    }
    volunteer_skills {
        uuid id PK
        uuid volunteer_profile_id FK
        uuid skill_id FK
        boolean verified_by_coordinator
    }
    volunteer_verifications {
        uuid id PK
        uuid volunteer_profile_id FK
        string document_type
        string document_storage_key
        VolunteerVerificationStatus status
        uuid reviewed_by_user_id FK
    }
    volunteer_locations {
        uuid id PK
        uuid volunteer_profile_id FK
        decimal latitude
        decimal longitude
        geography geom
        timestamp recorded_at
    }
    disaster_zones {
        uuid id PK
        string name
        HazardType hazard_type
        IncidentPriority severity
        geography boundary
        boolean is_active
    }
    incidents {
        uuid id PK
        string reference_code UK
        string idempotency_key UK
        uuid reporter_user_id FK
        uuid disaster_zone_id FK
        IncidentCategory category
        IncidentPriority priority
        IncidentStatus status
        int affected_people_count
    }
    incident_locations {
        uuid id PK
        uuid incident_id FK
        decimal latitude
        decimal longitude
        geography geom
        LocationSource source
    }
    incident_updates {
        uuid id PK
        uuid incident_id FK
        uuid actor_user_id FK
        IncidentStatus previous_status
        IncidentStatus new_status
        text note
    }
    assignments {
        uuid id PK
        uuid incident_id FK
        uuid volunteer_profile_id FK
        uuid assigned_by_user_id FK
        AssignmentStatus status
        float match_score
    }
    resources {
        uuid id PK
        string code UK
        string name
        ResourceType resource_type
        string unit
    }
    resource_inventory {
        uuid id PK
        uuid resource_id FK
        uuid disaster_zone_id FK
        uuid owner_user_id FK
        int quantity
        ResourceAvailability availability
        geography geom
    }
    notifications {
        uuid id PK
        uuid user_id FK
        NotificationChannel channel
        NotificationStatus status
        string title
        jsonb payload
    }
    device_tokens {
        uuid id PK
        uuid user_id FK
        string platform
        string provider
        string token UK
    }
    audit_logs {
        uuid id PK
        uuid actor_user_id FK
        string action
        string entity_type
        string entity_id
        jsonb before_state
        jsonb after_state
    }

    users ||--o{ user_roles : "assigned"
    roles ||--o{ user_roles : "granted"
    roles ||--o{ role_permissions : "includes"
    permissions ||--o{ role_permissions : "mapped"
    users ||--o{ refresh_tokens : "holds"
    users ||--o| citizen_profiles : "owns"
    users ||--o| volunteer_profiles : "owns"
    users ||--o{ device_tokens : "registers"
    users ||--o{ notifications : "receives"
    users ||--o{ audit_logs : "generates"
    volunteer_profiles ||--o{ volunteer_skills : "has"
    skills ||--o{ volunteer_skills : "defines"
    volunteer_profiles ||--o{ volunteer_verifications : "submits"
    volunteer_profiles ||--o{ volunteer_locations : "reports"
    volunteer_profiles ||--o{ assignments : "handles"
    users ||--o{ incidents : "submits"
    disaster_zones ||--o{ incidents : "contains"
    incidents ||--|| incident_locations : "located_at"
    incidents ||--o{ incident_updates : "tracks"
    incidents ||--o{ assignments : "dispatches"
    resources ||--o{ resource_inventory : "stocked_in"
    disaster_zones ||--o{ resource_inventory : "serves"
    users ||--o{ resource_inventory : "stewards"
```
