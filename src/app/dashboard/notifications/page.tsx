"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { isUserRole } from "@/lib/roles";
import { NotificationsScreen } from "@/components/notifications/NotificationsScreen";

/** Notifications — the signed-in member's in-app inbox (user roles only; staff have none). */
export default function NotificationsPage() {
  const router = useRouter();
  const { role, isLoaded } = useAuth();

  useEffect(() => {
    if (isLoaded && !isUserRole(role)) router.replace("/dashboard");
  }, [isLoaded, role, router]);

  if (!isLoaded || !isUserRole(role)) return null;

  return <NotificationsScreen />;
}
