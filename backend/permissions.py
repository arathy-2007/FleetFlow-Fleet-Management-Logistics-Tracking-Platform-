
ROLE_PERMISSIONS = {
    "admin": {
        "users:manage",
        "fleet:read", "fleet:manage",
        "drivers:read", "drivers:manage",
        "shipments:read", "shipments:manage",
        "trips:read", "trips:assign", "trips:update_assigned",
        "maintenance:read", "maintenance:manage",
        "fuel:read", "fuel:manage",
        "analytics:read", "reports:read",
        "attendance:read_all", "attendance:mark_absent",
        "background_jobs:read", "background_jobs:run",
        "driver_activity:read_all",
    },

    "fleet_manager": {
        "fleet:read", "fleet:manage",
        "drivers:read", "drivers:manage",
        "shipments:read",
        "trips:read", "trips:assign", "trips:update_assigned",
        "maintenance:read", "maintenance:manage",
        "fuel:read", "fuel:manage",
        "analytics:read", "reports:read",
        "attendance:read_all", "driver_activity:read_all",
        "background_jobs:read", "background_jobs:run",
    },

    "dispatcher": {
        "fleet:read",
        "drivers:read",
        "shipments:read", "shipments:manage",
        "trips:read", "trips:assign", "trips:update_assigned",
        "analytics:read", "reports:read",
    },

    "driver": {
        "trips:read_assigned", "trips:update_assigned",
        "shipments:read_assigned", "shipments:update_assigned",
        "attendance:read_own", "attendance:check_in", "attendance:check_out",
        "driver_activity:read_own",
    },
}


def has_permission(role: str, permission: str) -> bool:
    return permission in ROLE_PERMISSIONS.get(role, set())
