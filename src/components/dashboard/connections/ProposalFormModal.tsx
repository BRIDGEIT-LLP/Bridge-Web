"use client";

import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Modal } from "@/components/modal/Modal";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Icon } from "@/components/ui/Icon";
import { ROLE_META, type Role } from "@/lib/roles";
import { companyInitials } from "@/lib/explore-format";
import { getIntentOptions } from "@/lib/connection-intent-options";
import { sendConnectionRequest } from "@/services/connections.service";
import type { SenderIdentity } from "@/components/dashboard/connections/sender-identity";
import type { ApiError } from "@/lib/axios";

const MESSAGE_MAX = 300;
const FORM_ID = "proposal-form";

interface ProposalFormValues {
  intent: string;
  message: string;
}

/** Recipient identifiers sent to the backend, plus display identity (name/role/company)
 *  shown read-only in the modal — sourced from the Explore match the request is sent from. */
export interface ProposalRecipient {
  id: string;
  roleId?: number;
  companyId?: string;
  name: string;
  company: string;
  role: Role | null;
  /** The engine's "why matched" text for this profile, forwarded with the request. */
  rationale?: string | null;
  /** The engine's compatibility score (0–100) for this profile, forwarded with the request. */
  matchPercentage?: number | null;
  /** The introduction card this request comes from, and its place on screen (from 1). */
  suggestionId?: string | null;
  displayedPosition?: number;
}

interface ProposalFormModalProps {
  open: boolean;
  onClose: () => void;
  /** The RECIPIENT identifiers — used in the payload. */
  recipient: ProposalRecipient;
  /** The SENDER's prepopulated identity (from GET /users/profile). */
  sender: SenderIdentity;
  /** Fired after a successful send (e.g. advance the deck / refresh). */
  onSent?: () => void;
  /** Monthly request allowance — when both are given, the footer shows "used / total" and the count after this request. */
  requestsUsed?: number;
  requestsTotal?: number;
}

/**
 * "Request an introduction" dialog. Shows who the request goes to (with their fit %),
 * a role-specific "What's it about?" dropdown and an optional ≤300-char note.
 */
export function ProposalFormModal({ open, onClose, recipient, sender, onSent, requestsUsed, requestsTotal }: ProposalFormModalProps) {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProposalFormValues>({
    defaultValues: { intent: "", message: "" },
  });

  const message = useWatch({ control, name: "message" }) ?? "";
  const intent = useWatch({ control, name: "intent" }) ?? "";

  const recipientRoleMeta = recipient.role ? ROLE_META[recipient.role] : undefined;
  const options = getIntentOptions(sender.role);
  const firstName = recipient.name.split(" ")[0] || "them";
  const showAllowance = requestsUsed != null && requestsTotal != null;
  const fit = typeof recipient.matchPercentage === "number" ? Math.round(recipient.matchPercentage) : null;

  const close = () => {
    reset();
    onClose();
  };

  const onSubmit = async (values: ProposalFormValues) => {
    try {
      await sendConnectionRequest({
        recipientUserId: recipient.id,
        recipientRoleId: recipient.roleId,
        recipientCompanyId: recipient.companyId,
        personalMessage: values.message?.trim() ?? "",
        bussinessIntent: [values.intent],
        ...(recipient.rationale?.trim() ? { matchRationale: recipient.rationale.trim() } : {}),
        ...(fit != null ? { matchPercentage: fit } : {}),
        ...(recipient.suggestionId ? { suggestionId: recipient.suggestionId } : {}),
        ...(recipient.displayedPosition ? { displayedPosition: recipient.displayedPosition } : {}),
      });
      toast.success("Introduction request sent.");
      onSent?.();
      close();
    } catch (err) {
      toast.error((err as ApiError).message ?? "Couldn't send the request. Please try again.");
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Request an introduction"
      maxWidthClass="max-w-lg"
      footer={
        <>
          <button
            type="button"
            onClick={close}
            className="flex h-10 items-center justify-center whitespace-nowrap rounded-lg border border-outline-variant/50 px-5 text-sm font-semibold text-primary transition-colors hover:bg-surface-container"
          >
            Cancel
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={isSubmitting || !intent}
            className="flex h-10 items-center justify-center whitespace-nowrap rounded-lg bg-primary px-5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dim disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Sending…" : "Send request"}
          </button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
        {/* Recipient — who the request goes TO, read-only */}
        <div className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary text-sm font-black text-white">
            {companyInitials(recipient.name || recipient.company || "—")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-bold text-on-surface">{recipient.name || "—"}</h3>
              {fit != null && fit >= 80 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                  <Icon name="verified_user" size={12} />
                  Verified
                </span>
              )}
            </div>
            <p className="truncate text-xs text-on-surface-variant">
              {[recipientRoleMeta?.label, recipient.company].filter(Boolean).join(" · ")}
            </p>
          </div>
          {fit != null && (
            <div className="shrink-0 text-right leading-tight">
              <div className="text-xl font-bold text-primary">{fit}%</div>
              <div className="text-[11px] text-on-surface-variant">fit</div>
            </div>
          )}
        </div>

        {/* What's it about — role-specific single-select */}
        <Controller
          control={control}
          name="intent"
          rules={{ validate: (v) => !!v || "Please choose what this is about." }}
          render={({ field }) => (
            <Select
              label="What's it about?"
              required
              placeholder="Select…"
              options={options}
              value={field.value}
              onChange={field.onChange}
              error={errors.intent?.message}
            />
          )}
        />

        {/* Optional note, ≤300 chars */}
        <div className="flex flex-col gap-1">
          <Textarea
            label={`A note for ${firstName} (optional)`}
            rows={4}
            maxLength={MESSAGE_MAX}
            placeholder="Why you'd like to meet, in a sentence or two"
            {...register("message", { maxLength: MESSAGE_MAX })}
          />
          <span className={`px-1 text-xs ${message.length >= MESSAGE_MAX ? "text-error" : "text-on-surface-variant"}`}>
            {message.length} of {MESSAGE_MAX} characters
          </span>
        </div>

        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-surface-variant">
          <span>We&apos;ll tell {firstName} why we think you should meet.</span>
          {showAllowance && (
            <>
              <span className="rounded-full border border-outline-variant/50 bg-surface-container-low px-2 py-0.5 font-medium">
                {requestsUsed} / {requestsTotal}
              </span>
              <span>
                after this: {requestsUsed + 1} of {requestsTotal}
              </span>
            </>
          )}
        </p>
      </form>
    </Modal>
  );
}
