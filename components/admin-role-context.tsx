"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { AdminRole } from "@/lib/admin-permissions";

const AdminRoleContext = createContext<AdminRole | null>(null);

export function AdminRoleProvider({
  children,
  role,
}: {
  children: ReactNode;
  role: AdminRole;
}) {
  return (
    <AdminRoleContext.Provider value={role}>
      {children}
    </AdminRoleContext.Provider>
  );
}

export function useAdminRole() {
  const role = useContext(AdminRoleContext);
  if (!role) throw new Error("Admin role context is not available.");
  return role;
}
