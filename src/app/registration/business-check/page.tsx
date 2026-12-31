"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BrandLockup } from "@/components/layout/navbar";
import Link from "next/link";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, Check, ShieldCheck } from "lucide-react";
import { ONBOARDING_STEPS, stepNumber } from "@/lib/onboarding-steps";
import { useOnboarding } from "@/components/onboarding/OnboardingProvider";
import { verifyCin, verifyGst, verifyPan } from "@/services/auth.service";
import { getBusinessCheck, saveBusinessCheck } from "@/services/user.service";
import { CIN_REGEX, GST_REGEX, PAN_REGEX } from "@/lib/validation";
import { ERROR_MESSAGES } from "@/lib/messages";
import type { ApiError } from "@/lib/axios";
import "../registration.css";

type CheckState = "idle" | "checking" | "verified" | "failed";
type FieldKey = "gstin" | "cin" | "pan";

interface CheckSpec {
  key: FieldKey;
  label: string;
  placeholder: string;
  hint: string;
  optional?: boolean;
}

/** Fields (and their order) per role, as in the prototype's CHECK_FIELDS. */
const CHECK_FIELDS: Record<"b2b_enterprise" | "startup" | "investor", CheckSpec[]> = {
  b2b_enterprise: [
    { key: "gstin", label: "GSTIN", placeholder: "24AABCS1429B1Z5", hint: "15 characters. We check it live against the GST network." },
    { key: "cin", label: "CIN or LLPIN", placeholder: "U25209GJ2008PTC053311", hint: "From your certificate of incorporation." },
  ],
  startup: [
    { key: "cin", label: "CIN or LLPIN", placeholder: "U72900MH2021PTC351234", hint: "From your certificate of incorporation." },
    { key: "pan", label: "Your PAN", placeholder: "ABCDE1234F", hint: "Format: 5 letters, 4 digits, 1 letter." },
  ],
  investor: [
    { key: "pan", label: "Your PAN", placeholder: "ABCDE1234F", hint: "Format: 5 letters, 4 digits, 1 letter." },
    { key: "cin", label: "Fund or company CIN (optional)", placeholder: "U65990MH2019PTC322110", hint: "Leave blank if you invest personally.", optional: true },
  ],
};

const PAN_ERROR = "PAN is 5 letters, 4 digits, then 1 letter, like ABCDE1234F.";

/** Case/whitespace/punctuation-insensitive name comparison, per FRD §4.8 (cross-reference
 * only — the FRD doesn't call for surfacing the government-registered name itself). */
const normalizeName = (name: string) => name.toUpperCase().replace(/[^A-Z\s]/g, "").replace(/\s+/g, " ").trim();
const namesMatch = (a: string, b: string) => !!a && !!b && normalizeName(a) === normalizeName(b);

/**
 * Step 3: "Check your business". Which data points are asked depends on the role.
 *
 * - Business owner: GSTIN + CIN, both required and verified live (GST network / MCA21).
 * - Founder: CIN (verified against MCA) + PAN (verified live against the Income Tax database).
 * - Investor: PAN + optional fund CIN.
 *
 * PAN is checked live the same way GSTIN/CIN are (App Design S03) — a PAN outside the backend's
 * dev-phase allowlist still gets a live round trip, just resolves to a neutral "format valid,
 * pending review" result rather than a real SurePass call. PUT /business-check stores whatever
 * the role asks for (GSTIN/CIN on the company, PAN in the KYC record).
 */
export default function BusinessCheckPage() {
  const { data, setData, goNext } = useOnboarding();
  const role = String(data.role ?? "");
  const isB2B = role === "b2b_enterprise";
  const specs = CHECK_FIELDS[(role in CHECK_FIELDS ? role : "startup") as keyof typeof CHECK_FIELDS];
  const declaredCompanyName = String(data.legalName ?? "").trim();
  const personName = `${String(data.firstName ?? "")} ${String(data.lastName ?? "")}`.trim();

  const savedCin = String((isB2B ? data.cinNumber : data.businessCin) ?? "");
  const [cin, setCin] = useState(savedCin);
  const [cinState, setCinState] = useState<CheckState>(savedCin ? "verified" : "idle");
  const [gst, setGst] = useState(String(data.gstNumber ?? ""));
  const [gstState, setGstState] = useState<CheckState>(data.gstNumber ? "verified" : "idle");
  const [gstMsg, setGstMsg] = useState("");
  const [gstStatus, setGstStatus] = useState<string | null>(null);
  const gstReq = useRef(0);
  const [cinMsg, setCinMsg] = useState("");
  const [cinStatus, setCinStatus] = useState<string | null>(null);
  const [pan, setPan] = useState(String(data.panNumber ?? ""));
  const [panState, setPanState] = useState<CheckState>("idle");
  const [panMsg, setPanMsg] = useState("");
  const [panRegisteredName, setPanRegisteredName] = useState<string | null>(null);
  const panReq = useRef(0);
  const cinReq = useRef(0);

  // The government-registered name for whatever GSTIN/CIN is currently in the field — from a live
  // verifyGst/verifyCin call, or (if no live call has run this visit) from an earlier saved check.
  // Single source of truth per field, cleared on edit (see onChange below) so it can never show a
  // verdict for a number other than the one currently in the input.
  const [gstRegisteredName, setGstRegisteredName] = useState<string | null>(null);
  const [mcaRegisteredName, setMcaRegisteredName] = useState<string | null>(null);
  // Tracks the live field value without needing it in the prefill effect's deps, so that effect
  // (which can resolve after the user has already edited the field) can check it's still prefilling
  // the number it fetched for, not a newer one the user typed in the meantime.
  const gstRef = useRef(gst);
  const cinRef = useRef(cin);
  const panRef = useRef(pan);
  useEffect(() => {
    gstRef.current = gst;
  }, [gst]);
  useEffect(() => {
    cinRef.current = cin;
  }, [cin]);
  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  // Recomputed whenever either input changes — the registered name (from a live check just now, or
  // a saved one restored above) or declaredCompanyName (data.legalName, which loads asynchronously
  // via OnboardingProvider.refreshFromServer() and can arrive after a live check already finished).
  // Never re-calls verifyGst/verifyCin itself — that would re-bill the vendor for a check that
  // already ran — so the real verdict always appears once both pieces are available, instead of a
  // live check "losing" its own result to a declaredCompanyName that just hadn't loaded yet.
  const gstNameMatch = useMemo(
    () => (declaredCompanyName && gstRegisteredName ? namesMatch(gstRegisteredName, declaredCompanyName) : null),
    [declaredCompanyName, gstRegisteredName],
  );
  const cinNameMatch = useMemo(
    () => (declaredCompanyName && mcaRegisteredName ? namesMatch(mcaRegisteredName, declaredCompanyName) : null),
    [declaredCompanyName, mcaRegisteredName],
  );
  const panNameMatch = useMemo(
    () => (personName && panRegisteredName ? namesMatch(panRegisteredName, personName) : null),
    [personName, panRegisteredName],
  );

  const cinOptional = role === "investor";
  const cinOk = cinState === "verified" || (cinOptional && !cin);
  const gstOk = gstState === "verified";
  const panOk = panState === "verified";
  const busy = cinState === "checking" || gstState === "checking" || panState === "checking";
  // A business owner is not asked for a PAN: the company PAN is characters 3-12 of the verified GSTIN, saved with it
  // so the Documents step does not need a PAN field.
  const gstPan = gstOk ? gst.trim().toUpperCase().slice(2, 12) : "";
  const canContinue = (!isB2B || gstOk) && cinOk && (isB2B || panOk) && !busy;

  const missing: string[] = [];
  for (const s of specs) {
    if (s.key === "gstin" && !gstOk) missing.push("GSTIN");
    if (s.key === "cin" && !cinOk) missing.push("CIN or LLPIN");
    if (s.key === "pan" && !panOk) missing.push("Your PAN");
  }
  const missingText = missing.length ? `Still needed: a verified ${missing.join(" and ")}.` : "";

  const runCin = async (raw: string) => {
    const value = raw.trim().toUpperCase();
    if (!value) {
      setCinState("idle");
      setCinMsg("");
      return;
    }
    if (!CIN_REGEX.test(value)) {
      setCinState("failed");
      setCinMsg("That doesn’t look like a CIN or LLPIN. Check your certificate of incorporation.");
      return;
    }
    const id = ++cinReq.current;
    setCinState("checking");
    try {
      const res = await verifyCin({ cin: value });
      if (id !== cinReq.current) return;
      if (!res.data?.verified) throw { message: res.message ?? ERROR_MESSAGES.CIN_VERIFICATION_FAILED } as ApiError;
      setCinState("verified");
      setCinMsg(res.message ?? "");
      setCinStatus(res.data?.companyStatus ?? null);
      setMcaRegisteredName(res.data?.companyName ?? null);
    } catch (err) {
      if (id !== cinReq.current) return;
      setCinState("failed");
      setCinMsg((err as ApiError).message ?? ERROR_MESSAGES.CIN_VERIFICATION_FAILED);
    }
  };

  const runGst = async (raw: string) => {
    const value = raw.trim().toUpperCase();
    if (!value) {
      setGstState("idle");
      setGstMsg("");
      return;
    }
    if (!GST_REGEX.test(value)) {
      setGstState("failed");
      setGstMsg("Invalid GSTIN. Please check and try again.");
      return;
    }
    const id = ++gstReq.current;
    setGstState("checking");
    try {
      const res = await verifyGst({ gstin: value });
      if (id !== gstReq.current) return;
      if (!res.data?.verified) throw { message: res.message ?? ERROR_MESSAGES.GST_VERIFICATION_FAILED } as ApiError;
      setGstState("verified");
      setGstMsg(res.message ?? "");
      setGstStatus(res.data?.status ?? null);
      setGstRegisteredName(res.data?.legalName ?? res.data?.tradeName ?? null);
    } catch (err) {
      if (id !== gstReq.current) return;
      setGstState("failed");
      setGstMsg((err as ApiError).message ?? ERROR_MESSAGES.GST_VERIFICATION_FAILED);
    }
  };

  const runPan = async (raw: string) => {
    const value = raw.trim().toUpperCase();
    if (!value) {
      setPanState("idle");
      setPanMsg("");
      return;
    }
    if (!PAN_REGEX.test(value)) {
      setPanState("failed");
      setPanMsg(PAN_ERROR);
      return;
    }
    const id = ++panReq.current;
    setPanState("checking");
    try {
      const res = await verifyPan({ pan: value });
      if (id !== panReq.current) return;
      if (!res.data?.verified) throw { message: res.message ?? ERROR_MESSAGES.PAN_VERIFICATION_FAILED } as ApiError;
      setPanState("verified");
      setPanMsg(res.message ?? "");
      setPanRegisteredName(res.data?.registeredName ?? null);
    } catch (err) {
      if (id !== panReq.current) return;
      setPanState("failed");
      setPanMsg((err as ApiError).message ?? ERROR_MESSAGES.PAN_VERIFICATION_FAILED);
    }
  };

  // Prefill from what PUT /business-check stored, e.g. after a refresh, on another device, or when
  // resuming from step 1 with a GSTIN/CIN already carried in the local draft. Only fills fields that
  // are still empty so it never overwrites what the user has typed.
  useEffect(() => {
    let cancelled = false;
    getBusinessCheck()
      .then((res) => {
        const saved = res.data;
        if (cancelled || !saved) return;
        if (saved.cin_number && saved.is_cin_verified) {
          setCin((cur) => cur || saved.cin_number!);
          setCinState((cur) => (cur === "idle" ? "verified" : cur));
          if (saved.mca_registered_name && (cinRef.current === "" || cinRef.current === saved.cin_number)) {
            setMcaRegisteredName(saved.mca_registered_name);
          }
        }
        if (saved.gst_number && saved.is_gst_verified) {
          setGst((cur) => cur || saved.gst_number!);
          setGstState((cur) => (cur === "idle" ? "verified" : cur));
          if (saved.gst_registered_name && (gstRef.current === "" || gstRef.current === saved.gst_number)) {
            setGstRegisteredName(saved.gst_registered_name);
          }
        }
        if (saved.pan_number) setPan((cur) => cur || saved.pan_number!);
        // pan_registered_name is only ever set by a genuine SurePass pass (never on the
        // neutral "pending review" path), so its presence means this PAN was already live-
        // checked and resolved — safe to show as verified without re-billing the vendor.
        // Guarded by panRef the same way the GST/CIN branches above guard their registered-name
        // set: without it, a user who already typed a different PAN before this resolves would
        // see "verified" (and the OLD PAN's name) attached to a value that was never checked.
        if (saved.pan_registered_name && (panRef.current === "" || panRef.current === saved.pan_number)) {
          setPanState((cur) => (cur === "idle" ? "verified" : cur));
          setPanRegisteredName(saved.pan_registered_name);
        } else if (saved.pan_number && (panRef.current === "" || panRef.current === saved.pan_number)) {
          // No genuine SurePass pass yet (e.g. not on the dev allowlist) — the live check never
          // ran this visit, so without re-running it here Continue would stay stuck on
          // "Still needed: a verified PAN" after every reload until the user manually
          // re-triggers it by editing or blurring the field.
          void runPan(saved.pan_number);
        }
      })
      .catch(() => {
        /* nothing saved yet, or offline: the local draft is enough */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Save as draft: the verified GSTIN / CIN and a well-formed PAN are written to the database as they are (nothing
   * is required, nothing unverified is stored) with the step recorded, and the values are kept locally as well.
   */
  const [savedAt, setSavedAt] = useState<number | null>(data.draftSavedAt ? Number(data.draftSavedAt) : null);
  const saveDraft = async () => {
    const vCin = cinState === "verified" ? cin.trim().toUpperCase() : "";
    const vGst = gstState === "verified" ? gst.trim().toUpperCase() : "";
    try {
      await saveBusinessCheck(
        {
          gst_number: isB2B && vGst ? vGst : undefined,
          cin_number: vCin || undefined,
          pan_number: isB2B ? (PAN_REGEX.test(gstPan) ? gstPan : undefined) : PAN_REGEX.test(pan) ? pan : undefined,
        },
        { step: "business" },
      );
    } catch (err) {
      toast.error((err as ApiError).message ?? "Could not save your draft. Please try again.");
      return;
    }
    const now = Date.now();
    setData(isB2B ? { gstNumber: vGst, cinNumber: vCin, draftSavedAt: now } : { businessCin: vCin, panNumber: pan, draftSavedAt: now });
    setSavedAt(now);
    toast.success("Draft saved. You can close this tab and pick up later.");
  };
  const draftLabel = savedAt ? `at ${new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "";

  const [saving, setSaving] = useState(false);
  const handleContinue = async () => {
    const verifiedCin = cinState === "verified" ? cin.trim().toUpperCase() : "";
    setSaving(true);
    try {
      // Persists CIN (company) and PAN (KYC record) on the server; the role decides what it accepts.
      await saveBusinessCheck(
        isB2B
          ? { gst_number: gst.trim().toUpperCase(), cin_number: verifiedCin, pan_number: PAN_REGEX.test(gstPan) ? gstPan : undefined }
          : { cin_number: verifiedCin || undefined, pan_number: pan || undefined }
      );
    } catch (err) {
      toast.error((err as ApiError).message ?? "Could not save your business details. Please try again.");
      setSaving(false);
      return;
    }
    setData(isB2B ? { gstNumber: gst.trim().toUpperCase(), cinNumber: verifiedCin } : { businessCin: verifiedCin, panNumber: pan });
    goNext("business");
  };

  const current = stepNumber("business");

  const Ok = ({ title, detail, warn }: { title: string; detail: string; warn?: boolean }) => (
    <div className={`gst-result ${warn ? "warn" : "ok"}`}>
      <span style={{ color: warn ? "var(--warning)" : "var(--success)" }}>
        {warn ? <AlertCircle size={16} /> : <Check size={16} strokeWidth={3} />}
      </span>
      <div className="stack" style={{ ["--g" as string]: "2px" }}>
        <strong className="small">{title}</strong>
        {detail && <span className="tiny muted">{detail}</span>}
      </div>
    </div>
  );
  const Fail = ({ msg }: { msg: string }) => (
    <div className="gst-result err"><AlertCircle size={16} /><span>{msg}</span></div>
  );
  const Wait = ({ what }: { what: string }) => (
    <div className="gst-result wait"><span className="spin" /><span>Checking with {what}…</span></div>
  );

  const result = (key: FieldKey) => {
    if (key === "gstin") {
      if (gstState === "checking") return <Wait what="the GST network" />;
      if (gstState === "failed") return <Fail msg={gstMsg} />;
      if (gstState === "verified") {
        const matchLabel = gstNameMatch === null ? "Verified" : gstNameMatch ? "Name matches" : "Name does not match";
        return (
          <Ok
            title={gstStatus ? `${matchLabel} · ${gstStatus}` : matchLabel}
            detail={gstMsg || "Verified with the GST network"}
            warn={gstNameMatch === false}
          />
        );
      }
      return null;
    }
    if (key === "cin") {
      if (cinState === "checking") return <Wait what="MCA21" />;
      if (cinState === "failed") return <Fail msg={cinMsg} />;
      if (cinState === "verified") {
        const matchLabel = cinNameMatch === null ? "Verified" : cinNameMatch ? "Name matches" : "Name does not match";
        return (
          <Ok
            title={cinStatus ? `${matchLabel} · ${cinStatus} on MCA21` : `${matchLabel} on MCA21`}
            detail={cinMsg}
            warn={cinNameMatch === false}
          />
        );
      }
      return null;
    }
    if (panState === "checking") return <Wait what="the Income Tax database" />;
    if (panState === "failed") return <Fail msg={panMsg} />;
    if (panState === "verified") {
      const matchLabel = panNameMatch === null ? "Verified" : panNameMatch ? "Name matches" : "Name does not match";
      return (
        <Ok
          title={panRegisteredName ? `${matchLabel} · ${panRegisteredName}` : matchLabel}
          detail={panMsg || "Verified against the Income Tax database"}
          warn={panNameMatch === false}
        />
      );
    }
    return null;
  };

  const valueOf = (key: FieldKey) =>
    key === "gstin" ? gst : key === "cin" ? cin : pan;

  return (
    <div className="bp">
      <div className="ob">
        <div className="ob-top">
          <div className="brand" aria-label="Bridge Platform">
            <BrandLockup />
          </div>
          <div className="hstack">
            {savedAt && (
              <p className="draft-note">
                <span>Draft saved {draftLabel}</span>
              </p>
            )}
            <button
              className="btn secondary sm"
              type="button"
              onClick={() => void saveDraft()}
            >
              Save as draft
            </button>
          </div>
        </div>

        <ol
          className="ob-progress"
          style={{ gridTemplateColumns: `repeat(${ONBOARDING_STEPS.length}, 1fr)` }}
          aria-label="Application progress"
        >
          {ONBOARDING_STEPS.map((s, i) => (
            <li
              key={s.key}
              className={current > i + 1 ? "done" : current === i + 1 ? "current" : ""}
              aria-current={current === i + 1 ? "step" : undefined}
            >
              {i + 1} {s.label}
            </li>
          ))}
        </ol>

        <main className="ob-main">
          <div className="ob-card wide">
            <Link className="back" href="/registration/verify-account">
              <ArrowLeft size={14} /> Back
            </Link>
            <div>
              <h2>Check your business</h2>
              <p className="lede">We verify every member against government records. This takes a few seconds.</p>
            </div>

            {specs.map((s) => (
              <div key={s.key} className="stack" style={{ ["--g" as string]: "8px" }}>
                <div className="field">
                  <label htmlFor={`ck-${s.key}`}>{s.label}</label>
                  <input
                    id={`ck-${s.key}`}
                    type="text"
                    placeholder={s.placeholder}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={s.key === "pan" ? 10 : s.key === "gstin" ? 15 : 21}
                    value={valueOf(s.key)}
                    onChange={(e) => {
                      const v = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
                      if (s.key === "pan") {
                        const next = v.replace(/-/g, "");
                        setPan(next);
                        setPanState("idle");
                        setPanMsg("");
                        setPanRegisteredName(null);
                        // Invalidate any in-flight check: without this, editing down from 10
                        // characters while a request for the old value is still pending lets
                        // that stale response land and mark the now-different value "verified".
                        panReq.current++;
                        if (next.length === 10) void runPan(next);
                        return;
                      }
                      if (s.key === "gstin") {
                        setGst(v.replace(/-/g, ""));
                        setGstState("idle");
                        setGstMsg("");
                        setGstStatus(null);
                        // Without this, a new GSTIN whose live check comes back with no name
                        // (nulled on a non-passed outcome, or a successful check that just
                        // returns none) would keep showing a verdict for the PREVIOUS GSTIN.
                        setGstRegisteredName(null);
                        // Invalidate any in-flight check (see PAN above for why).
                        gstReq.current++;
                        if (v.length === 15) void runGst(v);
                        return;
                      }
                      setCin(v);
                      setCinState("idle");
                      setCinMsg("");
                      setCinStatus(null);
                      setMcaRegisteredName(null);
                      // Invalidate any in-flight check (see PAN above for why).
                      cinReq.current++;
                      if (v.length === 21) void runCin(v);
                    }}
                    onBlur={() => {
                      if (s.key === "cin" && cin && cinState === "idle") void runCin(cin);
                      if (s.key === "gstin" && gst && gstState === "idle") void runGst(gst);
                      if (s.key === "pan" && pan && panState === "idle") void runPan(pan);
                    }}
                  />
                  <p className="msg">{s.hint}</p>
                </div>
                <div>{result(s.key)}</div>
              </div>
            ))}

            <div className="banner info">
              <ShieldCheck size={16} />
              <span className="grow small">
                The name on these records must match <strong>{declaredCompanyName || "your company"}</strong>. If it
                doesn’t, we’ll ask you to explain during review.
              </span>
            </div>

            <div className="foot">
              <span className="spacer" />
              <button className="btn primary" type="button" onClick={handleContinue} disabled={!canContinue || saving}>
                {saving ? <span className="spin" /> : "Continue"}
              </button>
            </div>
            <p className="helper-missing">{missingText}</p>
          </div>
        </main>
      </div>
    </div>
  );
}
