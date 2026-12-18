"use client";
"use no memo"; // react-hook-form's register()/getValues() are mutable; React Compiler memoisation breaks them in the prod build

import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Modal } from "@/components/modal/Modal";
import { Icon } from "@/components/ui/Icon";
import { fetchFundingOfferDraft } from "@/services/deal-room.service";
import { todayLocalDateStr } from "@/lib/utils";
import type { DealFundingOffer, FundingOfferFormValues, ValuationType } from "./types";

const NOTES_MAX = 500;

/** Field chrome (prototype): bold 12px label above a light-bordered 40px control. */
const LABEL = "text-xs font-bold text-[#1A1F2B]";
const CONTROL =
  "h-10 w-full rounded-lg border border-[#CFD6DF] bg-white px-3 text-[13.5px] text-[#1A1F2B] outline-none transition-colors placeholder:text-[#8A93A1] focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60";
const TEXTAREA = `${CONTROL} h-auto min-h-[76px] resize-y py-2.5`;
const ERROR_BORDER = "border-[#B3261E] focus:border-[#B3261E] focus:ring-[#B3261E]/20";

/**
 * Amounts are typed in the currency's "big" unit, like the prototype's "(₹ Cr)": crore for
 * INR, millions otherwise. The server still stores the full amount, so we scale on the way
 * in and out.
 */
function unitFor(currency: string): { label: string; factor: number } {
  return currency === "INR" ? { label: "₹ Cr", factor: 1e7 } : { label: `${currency} M`, factor: 1e6 };
}

/** Form state: the wire fields (amount in display units) plus the derived `valuation`. */
type OfferFormState = Omit<FundingOfferFormValues, "currency" | "valuationType"> & {
  valuationType: ValuationType;
  valuation: string;
};

const emptyState: OfferFormState = {
  amount: "",
  equityPercent: "",
  valuation: "",
  valuationType: "Pre-money",
  validUntil: "",
  terms: "",
  notes: "",
};

/** Round to 2 decimals and drop trailing zeros ("6", "8.5"). */
const tidy = (n: number) => String(Number(n.toFixed(2)));

/** Implied valuation (in display units) from the cheque and the stake it buys. */
function valuationFrom(amount: number, equityPercent: number, basis: ValuationType): number {
  const post = amount / (equityPercent / 100);
  return basis === "Post-money" ? post : post - amount;
}

function stateFromOffer(offer: DealFundingOffer): OfferFormState {
  const { factor } = unitFor(offer.currency);
  const amount = offer.amount / factor;
  return {
    amount: tidy(amount),
    equityPercent: String(offer.equityPercent),
    valuation: tidy(valuationFrom(amount, offer.equityPercent, offer.valuationType)),
    valuationType: offer.valuationType,
    validUntil: offer.validUntil.slice(0, 10),
    terms: offer.terms ?? "",
    notes: offer.notes ?? "",
  };
}

interface FundingOfferModalProps {
  open: boolean;
  onClose: () => void;
  mode: "create" | "counter";
  dealRoomId: string;
  /** Who the offer goes to — shown under the title as "To Name, Company". */
  counterpartyName: string;
  counterpartyCompany: string;
  /** Counter mode: the offer being countered (pre-fills the form and fixes the currency). */
  sourceOffer?: DealFundingOffer | null;
  /** Create mode: the saved draft to continue editing (skips the lookup when given). */
  draft?: DealFundingOffer | null;
  /** Send. `draftId` is set when sending over a saved draft, so that row is promoted. */
  onConfirm: (values: FundingOfferFormValues, draftId?: string) => Promise<void> | void;
  /** Save as a private draft (create mode only). */
  onSaveDraft: (values: FundingOfferFormValues, draftId?: string) => void;
}

/**
 * "Make a funding offer" dialog (prototype). Investment, equity and valuation are three
 * views of one deal — the server stores only investment + equity + basis — so they stay in
 * sync here: change any of investment / equity / basis and valuation recalculates; change
 * valuation and equity recalculates. Create mode offers "Save as draft" and picks up an
 * existing draft; counter mode (the recipient answering an offer) just sends.
 */
export function FundingOfferModal({
  open,
  onClose,
  mode,
  dealRoomId,
  counterpartyName,
  counterpartyCompany,
  sourceOffer,
  draft: draftProp,
  onConfirm,
  onSaveDraft,
}: FundingOfferModalProps) {
  const counter = mode === "counter";
  // Counters keep the offer's own currency; a fresh offer is in rupees, as the prototype.
  const currency = counter && sourceOffer ? sourceOffer.currency : "INR";
  const { label: unitLabel, factor } = unitFor(currency);

  const {
    register,
    handleSubmit,
    reset,
    getValues,
    setValue,
    control,
    formState: { errors, isSubmitting },
  } = useForm<OfferFormState>({ defaultValues: emptyState });
  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  /** True while looking up the investor's existing draft — saving before it arrives would
   *  create a second draft instead of updating the first. */
  const [draftLoading, setDraftLoading] = useState(false);

  const notes = useWatch({ control, name: "notes" }) ?? "";
  const amountValue = Number(useWatch({ control, name: "amount" }));
  const valuationValue = Number(useWatch({ control, name: "valuation" }));
  const basisValue = useWatch({ control, name: "valuationType" });

  /** "₹6 Cr at ₹58 Cr pre-money buys 9.4%. Post-money ₹64.0 Cr." — the deal in one line,
   *  shown once investment and valuation are both filled in. */
  const money = (n: number | string) => (currency === "INR" ? `₹${n} Cr` : `${currency} ${n} M`);
  let summary: string | null = null;
  if (amountValue > 0 && valuationValue > 0) {
    const pre = basisValue === "Post-money" ? valuationValue - amountValue : valuationValue;
    const post = basisValue === "Post-money" ? valuationValue : valuationValue + amountValue;
    if (pre > 0) {
      const stake = ((amountValue / post) * 100).toFixed(1);
      const [given, other] =
        basisValue === "Post-money"
          ? (["post-money", `Pre-money ${money(pre.toFixed(1))}`] as const)
          : (["pre-money", `Post-money ${money(post.toFixed(1))}`] as const);
      summary = `${money(tidy(amountValue))} at ${money(tidy(valuationValue))} ${given} buys ${stake}%. ${other}.`;
    }
  }

  // Fill the form each time it opens: the offer being countered, or the investor's saved
  // draft (if any) — otherwise blank.
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fresh open starts without a draft id
    setDraftId(undefined);
    if (counter && sourceOffer) {
      reset(stateFromOffer(sourceOffer));
      return;
    }
    if (counter) {
      reset(emptyState);
      return;
    }
    if (draftProp) {
      reset(stateFromOffer(draftProp));
      setDraftId(draftProp.id);
      return;
    }
    reset(emptyState);
    let cancelled = false;
    setDraftLoading(true);
    fetchFundingOfferDraft(dealRoomId)
      .then((draft) => {
        if (cancelled || !draft) return;
        reset(stateFromOffer(draft));
        setDraftId(draft.id);
      })
      .catch(() => {
        // A missing draft is not an error — start blank.
      })
      .finally(() => {
        if (!cancelled) setDraftLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, counter, sourceOffer, draftProp, dealRoomId, reset]);

  /** Re-derive the field the user did NOT just edit. */
  const sync = (changed: "amount" | "equityPercent" | "valuation" | "valuationType") => {
    const amount = Number(getValues("amount"));
    const equity = Number(getValues("equityPercent"));
    const valuation = Number(getValues("valuation"));
    const basis = getValues("valuationType");

    if (changed === "valuation") {
      if (amount > 0 && valuation > 0) {
        const post = basis === "Pre-money" ? valuation + amount : valuation;
        setValue("equityPercent", tidy((amount / post) * 100), { shouldValidate: true });
      }
    } else if (amount > 0 && equity > 0 && equity < 100) {
      setValue("valuation", tidy(valuationFrom(amount, equity, basis)));
    }
  };

  const toValues = (v: OfferFormState): FundingOfferFormValues => ({
    // Display units → the currency's real amount; round away float dust (0.35 Cr → 3500000).
    amount: String(Math.round(Number(v.amount) * factor)),
    currency,
    equityPercent: v.equityPercent,
    valuationType: v.valuationType,
    validUntil: v.validUntil,
    terms: v.terms,
    notes: v.notes,
  });

  const send = handleSubmit(async (v) => {
    await onConfirm(toValues(v), draftId);
  });

  const saveDraft = handleSubmit((v) => {
    onSaveDraft(toValues(v), draftId);
    onClose();
  });

  const fieldError = (message?: string) => (message ? <p className="text-xs text-[#B3261E]">{message}</p> : null);

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      headerBorder={false}
      footer={null}
      bodyClassName="thin-scrollbar flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6 sm:pb-6"
      headerContent={
        <div className="min-w-0 flex-1">
          <h2 className="font-headline text-lg font-bold tracking-[-0.01em] text-[#1A1F2B]">
            {counter ? "Send a counter-offer" : "Make a funding offer"}
          </h2>
          <p className="mt-0.5 truncate text-[13px] text-[#5B6472]">
            To {counterpartyName}
            {counterpartyCompany ? `, ${counterpartyCompany}` : ""}
          </p>
        </div>
      }
    >
      <form onSubmit={send} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className={LABEL}>Investment ({unitLabel})</span>
            <input
              type="number"
              min={0}
              step="any"
              placeholder="6"
              className={`${CONTROL} ${errors.amount ? ERROR_BORDER : ""}`}
              {...register("amount", {
                required: "Enter the investment amount.",
                validate: (v) => Number(v) > 0 || "Enter an amount greater than 0.",
                onChange: () => sync("amount"),
              })}
            />
            {fieldError(errors.amount?.message)}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={LABEL}>Equity (%)</span>
            <input
              type="number"
              min={0}
              max={100}
              step="any"
              placeholder="12"
              className={`${CONTROL} ${errors.equityPercent ? ERROR_BORDER : ""}`}
              {...register("equityPercent", {
                required: "Enter the equity percentage.",
                validate: (v) => (Number(v) > 0 && Number(v) < 100) || "Enter a value between 0 and 100.",
                onChange: () => sync("equityPercent"),
              })}
            />
            {fieldError(errors.equityPercent?.message)}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={LABEL}>Valuation ({unitLabel})</span>
            <input
              type="number"
              min={0}
              step="any"
              placeholder="50"
              className={`${CONTROL} ${errors.valuation ? ERROR_BORDER : ""}`}
              {...register("valuation", {
                validate: (v) => v === "" || Number(v) > 0 || "Enter a valuation greater than 0.",
                onChange: () => sync("valuation"),
              })}
            />
            {fieldError(errors.valuation?.message)}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className={LABEL}>Basis</span>
            <span className="relative block">
              <select
                className={`${CONTROL} appearance-none pr-9`}
                {...register("valuationType", { onChange: () => sync("valuationType") })}
              >
                <option value="Pre-money">Pre-money</option>
                <option value="Post-money">Post-money</option>
              </select>
              <Icon
                name="expand_more"
                size={20}
                className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[#5B6472]"
              />
            </span>
          </label>
        </div>

        {summary && <p className="-mt-1 text-xs text-[#5B6472]">{summary}</p>}

        <label className="flex flex-col gap-1.5">
          <span className={LABEL}>Offer valid until</span>
          <input
            type="date"
            min={todayLocalDateStr()}
            className={`${CONTROL} ${errors.validUntil ? ERROR_BORDER : ""}`}
            {...register("validUntil", {
              required: "Pick a validity date.",
              validate: (v) => (!!v && v > todayLocalDateStr()) || "The validity date must be in the future.",
            })}
          />
          {fieldError(errors.validUntil?.message)}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL}>Key conditions (optional)</span>
          <textarea rows={3} placeholder="Board seat, information rights" className={TEXTAREA} {...register("terms")} />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL}>Note (optional)</span>
          <textarea
            rows={3}
            maxLength={NOTES_MAX}
            placeholder="Anything you’d like them to know"
            className={TEXTAREA}
            {...register("notes", { maxLength: NOTES_MAX })}
          />
          <span className={`text-xs ${notes.length >= NOTES_MAX ? "text-[#B3261E]" : "text-[#5B6472]"}`}>
            {notes.length} of {NOTES_MAX} characters
          </span>
        </label>

        <div className="mt-1 flex items-center justify-end gap-2">
          {counter ? (
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="inline-flex min-h-9 items-center justify-center rounded-lg border border-[#CFD6DF] bg-white px-3.5 text-[12.5px] font-semibold text-[#5B6472] transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={saveDraft}
              disabled={isSubmitting || draftLoading}
              className="inline-flex min-h-9 items-center justify-center rounded-lg border border-[#CFD6DF] bg-white px-3.5 text-[12.5px] font-semibold text-primary transition-colors hover:border-primary hover:bg-[#EAF1FC] disabled:cursor-not-allowed disabled:opacity-60"
            >
              Save as draft
            </button>
          )}
          <button
            type="submit"
            disabled={isSubmitting || draftLoading}
            className="inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0A49B0] disabled:cursor-not-allowed disabled:bg-[#A8BFE8]"
          >
            {isSubmitting ? "Sending…" : "Send"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
