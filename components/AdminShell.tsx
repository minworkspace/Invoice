import { WorkspaceShell } from "@/components/WorkspaceShell";
import type { WorkspaceLink } from "@/components/WorkspaceNavigation";

type AdminShellProps = {
  children: React.ReactNode;
  userName: string;
};

const links: WorkspaceLink[] = [
  ["Overview", "/admin", "dashboard"],
  ["Companies", "/admin/companies", "companies"],
  ["Users", "/admin/users", "customers"],
  ["Documents", "/admin/documents", "invoice"],
  ["Activity", "/admin/activity", "activity"],
  ["Company App", "/dashboard", "companies"]
];

export function AdminShell({ children, userName }: AdminShellProps) {
  return <WorkspaceShell links={links} title="Super Admin" userName={userName}>{children}</WorkspaceShell>;
}
