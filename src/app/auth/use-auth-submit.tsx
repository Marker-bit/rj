"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { identify } from "@/lib/posthog";
import { validateRequest } from "@/lib/validate-request";

/**
 * Sends credentials to an auth endpoint, identifies the user and goes to
 * `returnTo`. Users who are already signed in are sent there straight away.
 */
export function useAuthSubmit({
  endpoint,
  returnTo,
  errorTitle,
  successMessage,
}: {
  endpoint: string;
  returnTo: string;
  errorTitle: string;
  successMessage?: string;
}) {
  const router = useRouter();

  useEffect(() => {
    (async () => {
      const { user } = await validateRequest();
      if (user) {
        router.replace(returnTo);
      }
    })();
  }, [router, returnTo]);

  return useMutation({
    mutationFn: async (values: unknown) => {
      const res = await fetch(endpoint, {
        body: JSON.stringify(values),
        method: "POST",
      });
      if (res.ok) {
        try {
          const data = await res.json();
          await identify(data.id);
        } catch (error) {
          console.error("Failed to identify user with PostHog:", error);
        }
        router.replace(returnTo);
        if (successMessage) toast.success(successMessage);
      } else {
        const data = await res.json();
        if (data.error) {
          toast.error(errorTitle, { description: data.error });
          return;
        }
        throw new Error("Authentication request failed");
      }
    },
    onError: () => {
      toast.error(errorTitle, {
        description:
          "Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.",
      });
    },
    meta: { errorHandled: true },
  });
}

const linkClass = "text-blue-500 underline underline-offset-2";

export function AuthConsent({ action }: { action: string }) {
  return (
    <p className="text-xs">
      При {action} вы соглашаетесь с{" "}
      <Link href="/privacy-policy" className={linkClass}>
        политикой конфиденциальности
      </Link>{" "}
      и с{" "}
      <Link href="/terms-of-service" className={linkClass}>
        условиями использования
      </Link>
    </p>
  );
}
