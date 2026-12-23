"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Drawer } from "@/components/ui/Drawer";
import { Icon } from "@/components/ui/Icon";
import { AsyncState } from "@/components/ui/AsyncState";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { CATEGORY_DESCRIPTION, CATEGORY_ICON, CATEGORY_LABEL } from "@/lib/notification-meta";
import { fetchNotificationPreferences, updateNotificationPreferences } from "@/services/notifications.service";
import type { NotificationCategory, NotificationPreference } from "@/types/notifications";

interface Props {
  open: boolean;
  onClose: () => void;
}

/** "Preferences" — one in-app on/off switch per notification category. Account is locked on. */
export function NotificationPreferencesDrawer({ open, onClose }: Props) {
  const [prefs, setPrefs] = useState<NotificationPreference[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    fetchNotificationPreferences()
      .then(setPrefs)
      .catch(() => setError("Couldn't load your preferences."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() drives loading state
    if (open) load();
  }, [open]);

  const toggle = async (category: NotificationCategory, inApp: boolean) => {
    const previous = prefs;
    // Optimistic — flips instantly, rolls back if the save fails.
    setPrefs((list) => list.map((p) => (p.category === category ? { ...p, in_app: inApp } : p)));
    try {
      setPrefs(await updateNotificationPreferences([{ category, in_app: inApp }]));
    } catch {
      setPrefs(previous);
      toast.error("Couldn't save your preference. Please try again.");
    }
  };

  return (
    <Drawer open={open} onClose={onClose} title="Notification preferences" subtitle="Choose what shows up in your inbox.">
      <AsyncState loading={loading} error={error} onRetry={load} isEmpty={prefs.length === 0}>
        <ul className="flex flex-col divide-y divide-outline-variant/30">
          {prefs.map((p) => (
              <li key={p.category} className="flex items-center gap-3 py-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-container/50 text-primary">
                  <Icon name={CATEGORY_ICON[p.category]} size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-on-surface">{CATEGORY_LABEL[p.category]}</p>
                  <p className="text-xs text-on-surface-variant">{CATEGORY_DESCRIPTION[p.category]}</p>
                </div>
                <ToggleSwitch
                  hideLabel
                  label={`${CATEGORY_LABEL[p.category]} notifications`}
                  checked={p.in_app}
                  disabled={p.in_app_locked}
                  onChange={(v) => void toggle(p.category, v)}
                />
              </li>
          ))}
        </ul>
      </AsyncState>
    </Drawer>
  );
}
