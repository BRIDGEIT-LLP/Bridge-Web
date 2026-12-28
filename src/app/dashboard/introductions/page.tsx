"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/Card";
import { AsyncState } from "@/components/ui/AsyncState";
import { useAuth } from "@/components/auth/AuthProvider";
import { TablePager } from "@/components/dashboard/TablePager";
import { fetchIntroductions, saveIntroductionOutcome } from "@/services/admin.service";
import { queueRoleLabel } from "@/lib/verification-queue-format";
import { isStaffRole } from "@/lib/roles";
import type { AdminIntroduction, AdminIntroductionParty, IntroductionOutcomeField } from "@/types/api.types";
import type { ApiError } from "@/lib/axios";

const PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;
const ACCEPTED = "Accepted";
const STATUSES = [ACCEPTED, "Pending", "Viewed", "Deferred", "Declined", "Withdrawn", "Expired"];
const COLUMNS = ["Requested by", "Introduced to", "Fit", "Status", "Requested", "Meeting held", "Progressed"];

const FIELD_CLASS =
  "h-10 rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3 text-sm text-on-surface outline-none focus:border-primary disabled:opacity-50";

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function Party({ party }: { party: AdminIntroductionParty }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-bold text-on-surface">{party.name ?? "—"}</p>
      <p className="text-xs text-on-surface-variant">
        {[party.company, party.role && queueRoleLabel(party.role)].filter(Boolean).join(" · ") || "—"}
      </p>
    </div>
  );
}

function OutcomeSelect({ label, value, disabled, onChange }: {
  label: string;
  value: boolean | null;
  disabled: boolean;
  onChange: (value: boolean | null) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value === null ? "" : String(value)}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "true")}
      className={FIELD_CLASS}
    >
      <option value="">Not recorded</option>
      <option value="true">Yes</option>
      <option value="false">No</option>
    </select>
  );
}

/** Admin list of introductions (connection requests), where staff record what came of the accepted ones. */
export default function IntroductionsPage() {
  const router = useRouter();
  const { role, isLoaded } = useAuth();
  const isStaff = isLoaded && isStaffRole(role);

  const [status, setStatus] = useState(ACCEPTED);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reloads, setReloads] = useState(0);
  const [rows, setRows] = useState<AdminIntroduction[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // "connectionId:field" of the answers being saved.
  const [saving, setSaving] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (isLoaded && !isStaffRole(role)) router.replace("/dashboard");
  }, [isLoaded, role, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!isStaff) return;
    // A slower earlier request must not replace the results of a later one.
    let current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the loader while the new page is fetched
    setLoading(true);
    setError(null);
    fetchIntroductions({ status: status || undefined, search: search || undefined, page, limit: PAGE_SIZE })
      .then((result) => {
        if (!current) return;
        setRows(result.introductions);
        setTotal(result.total);
      })
      .catch((err: ApiError) => current && setError(err.message))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [isStaff, status, search, page, reloads]);

  const record = async (row: AdminIntroduction, field: IntroductionOutcomeField, value: boolean | null) => {
    const key = `${row.connectionId}:${field}`;
    setSaving((prev) => new Set(prev).add(key));
    try {
      const saved = await saveIntroductionOutcome(row.connectionId, field, value);
      setRows((prev) => prev.map((r) => (r.connectionId === row.connectionId ? { ...r, [field]: saved[field] } : r)));
      toast.success("Saved.");
    } catch {
      toast.error("Couldn't save. Please try again.");
    } finally {
      setSaving((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  if (!isStaff) return null;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 md:p-8">
      <div className="mb-5">
        <h1 className="font-headline text-2xl font-extrabold tracking-[-0.02em] text-on-surface md:text-3xl">
          Introductions
        </h1>
        <p className="mt-1 text-on-surface-variant">
          Record what came of each accepted introduction. Changes save straight away.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search name or company"
          aria-label="Search introductions"
          className={`${FIELD_CLASS} min-w-0 flex-1 sm:max-w-xs`}
        />
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className={FIELD_CLASS}
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <Card surface="lowest" padding="none" className="overflow-hidden">
        <AsyncState
          loading={loading}
          error={error}
          onRetry={() => setReloads((n) => n + 1)}
          isEmpty={rows.length === 0}
          emptyIcon="groups"
          emptyText="No introductions found."
        >
          <div className="rtable-wrap overflow-x-auto">
            <table className="rtable w-full border-separate border-spacing-0 text-left">
              <thead>
                <tr>
                  {COLUMNS.map((label) => (
                    <th
                      key={label}
                      className="border-b border-outline/10 bg-surface-container-lowest px-5 py-3 text-sm font-bold text-on-surface-variant"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const select = (field: IntroductionOutcomeField, label: string) => (
                    <OutcomeSelect
                      label={`${label}: ${row.requester.name ?? ""} and ${row.recipient.name ?? ""}`}
                      value={row[field]}
                      disabled={saving.has(`${row.connectionId}:${field}`)}
                      onChange={(value) => void record(row, field, value)}
                    />
                  );
                  const accepted = row.status === ACCEPTED;
                  return (
                    <tr key={row.connectionId} className="last:[&>td]:border-0 [&>td]:border-b [&>td]:border-outline/5">
                      <td data-label="Requested by" className="px-5 py-4"><Party party={row.requester} /></td>
                      <td data-label="Introduced to" className="px-5 py-4"><Party party={row.recipient} /></td>
                      <td data-label="Fit" className="px-5 py-4 text-sm text-on-surface-variant">
                        {row.matchPercentage === null ? "—" : `${row.matchPercentage}%`}
                      </td>
                      <td data-label="Status" className="px-5 py-4 text-sm text-on-surface-variant">{row.status}</td>
                      <td data-label="Requested" className="whitespace-nowrap px-5 py-4 text-sm text-on-surface-variant">
                        {formatDate(row.requestedAt)}
                      </td>
                      <td data-label="Meeting held" className="px-5 py-4">{accepted ? select("meetingHeld", "Meeting held") : "—"}</td>
                      <td data-label="Progressed" className="px-5 py-4">{accepted ? select("progressed", "Progressed") : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <TablePager
            page={page}
            totalPages={totalPages}
            rangeStart={total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}
            rangeEnd={Math.min(page * PAGE_SIZE, total)}
            total={total}
            noun="introductions"
            onPage={setPage}
          />
        </AsyncState>
      </Card>
    </div>
  );
}
