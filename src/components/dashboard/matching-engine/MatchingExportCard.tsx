"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Input } from "@/components/ui/input";
import { downloadMatchingExport, fetchMatchingExportSummary, runMatchingExportChecks } from "@/services/admin.service";
import type { MatchingExportChecks, MatchingExportSummary } from "@/types/api.types";
import type { ApiError } from "@/lib/axios";

const FORBIDDEN = 403;
const NOT_SET_UP = 503;

const failureText = (err: ApiError, text: string) =>
  err.status === NOT_SET_UP ? "The export isn't set up on the server yet: MATCHING_EXPORT_KEY is missing." : text;

/** Matching data export: date filter, download, and the checks that compare it with the database. */
export function MatchingExportCard() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [summary, setSummary] = useState<MatchingExportSummary | null>(null);
  const [result, setResult] = useState<MatchingExportChecks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [allowed, setAllowed] = useState(true);
  const [busy, setBusy] = useState<"download" | "checks" | null>(null);

  const badRange = !!from && !!to && from > to;

  const loadSummary = useCallback(() => {
    let current = true;
    if (!badRange) {
      fetchMatchingExportSummary({ from, to })
        .then((data) => {
          if (!current) return;
          setSummary(data);
          setError(null);
        })
        .catch((err: ApiError) => {
          if (!current) return;
          if (err.status === FORBIDDEN) setAllowed(false);
          setSummary(null);
          setError("Couldn't load the export summary. Please try again.");
        });
    }
    return () => {
      current = false;
    };
  }, [from, to, badRange]);

  useEffect(() => loadSummary(), [loadSummary]);

  const changeDate = (set: (value: string) => void, value: string) => {
    set(value);
    setResult(null);
  };

  const handleDownload = async () => {
    setBusy("download");
    try {
      await downloadMatchingExport({ from, to });
      toast.success("Export downloaded.");
    } catch (err) {
      toast.error(failureText(err as ApiError, "Couldn't download the export. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  const handleChecks = async () => {
    setBusy("checks");
    try {
      setResult(await runMatchingExportChecks({ from, to }));
    } catch (err) {
      toast.error(failureText(err as ApiError, "Couldn't run the checks. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  if (!allowed) return null;

  const failedDays = summary?.failedSaves?.filter((day) => day.count > 0) ?? [];

  return (
    <Card surface="lowest" padding="md">
      <h2 className="mb-1 font-headline text-base font-bold text-on-surface">Export Matching Data</h2>
      <p className="mb-4 text-xs text-on-surface-variant">
        One row per introduction shown, with members as codes. Dates are when it was first shown; leave them empty for all.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-44">
          <Input label="From" type="date" max={to || undefined} value={from} onChange={(e) => changeDate(setFrom, e.target.value)} />
        </div>
        <div className="w-full sm:w-44">
          <Input label="To" type="date" min={from || undefined} value={to} onChange={(e) => changeDate(setTo, e.target.value)} />
        </div>
        <Button leadingIcon="download" disabled={badRange || busy !== null} onClick={handleDownload}>
          {busy === "download" ? "Downloading…" : "Download CSV"}
        </Button>
        <Button variant="secondary" leadingIcon="fact_check" disabled={badRange || busy !== null} onClick={handleChecks}>
          {busy === "checks" ? "Checking…" : "Run checks"}
        </Button>
      </div>

      <div className="mt-4 flex flex-col gap-1 text-sm text-on-surface-variant" aria-live="polite">
        {badRange && <p className="text-error">The From date must not be after the To date.</p>}
        {!badRange && error && <p className="text-error">{error}</p>}
        {!badRange && summary && (
          <>
            <p>
              <strong className="text-on-surface">{summary.rows.toLocaleString()}</strong> introductions in this export.{" "}
              <strong className="text-on-surface">{summary.requestsWithoutSuggestion.toLocaleString()}</strong>{" "}
              requests didn&apos;t come from an introduction, so they aren&apos;t included.
            </p>
            {summary.failedSaves === null ? (
              <p>The number of failed saves isn&apos;t available right now.</p>
            ) : failedDays.length === 0 ? (
              <p>No matching data failed to save in the last {summary.failedSaves.length} days.</p>
            ) : (
              <p className="text-error">
                Matching data that failed to save: {failedDays.map((day) => `${day.day}: ${day.count}`).join(", ")}
              </p>
            )}
          </>
        )}
      </div>

      {result && (
        <ul className="mt-4 flex flex-col gap-2 border-t border-outline/10 pt-4">
          {result.checks.map((check) => (
            <li key={check.key} className="flex items-center gap-2 text-sm text-on-surface">
              <Icon name={check.ok ? "check_circle" : "error"} size={18} className={check.ok ? "text-primary" : "text-error"} />
              <span className="sr-only">{check.ok ? "Passed:" : "Failed:"}</span>
              <span className="flex-1">{check.label}</span>
              <span className="text-on-surface-variant">
                {check.ok ? check.actual.toLocaleString() : `${check.actual.toLocaleString()}, expected ${check.expected.toLocaleString()}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
