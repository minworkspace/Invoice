import { WorkspaceShell } from "@/components/WorkspaceShell";
import type { WorkspaceLink } from "@/components/WorkspaceNavigation";

type AppShellProps = {
  companyName: string;
  role?: string;
  userName: string;
  children: React.ReactNode;
};

const links: WorkspaceLink[] = [
  ["Dashboard", "/dashboard", "dashboard"],
  ["Customers", "/customers", "customers"],
  ["Quotations", "/quotations", "quotation"],
  ["Invoices", "/invoices", "invoice"],
  ["Receipts", "/receipts", "receipt"],
  ["Settings", "/settings", "settings"]
];

const superAdminLinks: WorkspaceLink[] = [
  ["Admin", "/admin", "dashboard"],
  ["Companies", "/admin/companies", "companies"],
  ["Users", "/admin/users", "customers"],
  ["Documents", "/admin/documents", "invoice"]
];

export function AppShell({ companyName, role, userName, children }: AppShellProps) {
  return (
    <WorkspaceShell links={role === "SUPER_ADMIN" ? superAdminLinks : links} title={companyName} userName={userName}>
      {children}
    </WorkspaceShell>
  );
}
