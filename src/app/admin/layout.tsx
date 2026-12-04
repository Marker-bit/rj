import NavBar from "@/components/navigation/navbar";
import { getBuildInfo } from "@/lib/build-info";
import { QueryProvider } from "@/components/providers/query-client-provider";
import { SettingsProvider } from "@/components/settings/settings-dialog";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { db } from "@/lib/db";
import { requireAdminPage } from "@/lib/require-admin";
import { validateRequest } from "@/lib/server-validate-request";

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireAdminPage();

  const auth = validateRequest().then(async ({ user: authUser }) => {
    if (!authUser) {
      return { user: null, unread: null };
    }
    const unread = await db.supportAnswer.count({
      where: {
        read: {
          none: {
            userId: authUser.id,
          },
        },
        question: {
          fromUserId: authUser.id,
        },
      },
    });
    return { user: authUser, unread };
  });

  return (
    <TooltipProvider>
      <QueryProvider>
        <SettingsProvider user={Promise.resolve(user)}>
          <div className="flex min-h-screen w-full flex-col">
            <NavBar admin auth={auth} build={getBuildInfo()} />
            {children}
          </div>
        </SettingsProvider>
      </QueryProvider>
      <Toaster />
    </TooltipProvider>
  );
}
