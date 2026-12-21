export const adminRoles = [
  "super_admin",
  "operations_admin",
  "compliance_officer",
  "finance_officer",
  "customer_support_officer",
  "auditor",
] as const;

export type AdminRole = (typeof adminRoles)[number];

export const adminPermissions = [
  "dashboard.view",
  "customers.view",
  "customers.pii.view",
  "customers.update",
  "customers.identity.manage",
  "customers.suspend",
  "customers.reactivate",
  "customers.flag",
  "customers.notify",
  "customers.support",
  "accounts.view",
  "accounts.restrict",
  "accounts.reactivate",
  "accounts.close",
  "accounts.balance.adjust",
  "ledger.view",
  "ledger.reconcile",
  "ledger.adjustment.request",
  "ledger.adjustment.approve",
  "audit_logs.view",
  "settings.manage",
] as const;

export type AdminPermission = (typeof adminPermissions)[number];

const rolePermissions: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  super_admin: new Set(adminPermissions),
  operations_admin: new Set([
    "dashboard.view",
    "customers.view",
    "customers.pii.view",
    "customers.update",
    "customers.suspend",
    "customers.reactivate",
    "customers.flag",
    "customers.notify",
    "customers.support",
    "accounts.view",
    "accounts.restrict",
    "accounts.reactivate",
    "accounts.close",
    "ledger.view",
  ]),
  compliance_officer: new Set([
    "dashboard.view",
    "customers.view",
    "customers.pii.view",
    "customers.identity.manage",
    "customers.flag",
    "audit_logs.view",
  ]),
  finance_officer: new Set([
    "dashboard.view",
    "customers.view",
    "accounts.view",
    "ledger.view",
    "ledger.reconcile",
    "accounts.balance.adjust",
    "ledger.adjustment.request",
    "ledger.adjustment.approve",
    "audit_logs.view",
  ]),
  customer_support_officer: new Set([
    "dashboard.view",
    "customers.view",
    "customers.pii.view",
    "customers.notify",
    "customers.support",
  ]),
  auditor: new Set([
    "dashboard.view",
    "customers.view",
    "accounts.view",
    "ledger.view",
    "ledger.reconcile",
    "audit_logs.view",
  ]),
};

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && adminRoles.some((role) => role === value);
}

export function hasAdminPermission(
  role: AdminRole,
  permission: AdminPermission,
): boolean {
  return rolePermissions[role].has(permission);
}

export function getAdminRoleLabel(role: AdminRole): string {
  return role
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
