import { cookies } from "next/headers";
import { MutationForm, MutationSubmitButton } from "@/components/MutationForm";
import { WorkspaceNavigation, type WorkspaceLink } from "@/components/WorkspaceNavigation";
import { clearSession } from "@/lib/auth";
import { mutationSuccess } from "@/lib/mutation-result";

async function logoutAction() {
  "use server";
  await clearSession();
  return mutationSuccess("/login");
}

export async function WorkspaceShell({ children, links, title, userName }: {
  children: React.ReactNode;
  links: WorkspaceLink[];
  title: string;
  userName: string;
}) {
  const preferences = await cookies();

  return (
    <WorkspaceNavigation
      desktopExpanded={preferences.get("nav-desktop")?.value !== "compact"}
      tabletExpanded={preferences.get("nav-tablet")?.value === "expanded"}
      links={links}
      title={title}
      account={
        <>
          <span className="hidden max-w-40 truncate text-sm text-muted sm:block" title={userName}>{userName}</span>
          <MutationForm action={logoutAction}>
            <MutationSubmitButton className="btn btn-secondary h-11 whitespace-nowrap px-3" pendingLabel="Logging out...">
              Log out
            </MutationSubmitButton>
          </MutationForm>
        </>
      }
    >
      {children}
    </WorkspaceNavigation>
  );
}
