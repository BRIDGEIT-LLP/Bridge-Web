/** Rules shared by the registration Documents step and the re-upload after a KYC rejection. */
import { DOC_MAX_MB } from "@/config/docTypes";
import type { ScannedDoc } from "@/components/onboarding/DocumentUploadCard";
import type { KycDocFile, KycRequirement } from "@/types/api.types";

/** Map a scanned slot to the save-kyc-info file shape (s3 key + file metadata). */
export const toKycFile = (doc: ScannedDoc): KycDocFile => ({
  s3_key: doc.s3Key,
  mimetype: doc.mimetype,
  file_name: doc.fileName,
  file_size: doc.fileSize,
});

const MIME_NAMES: Record<string, string> = { "image/png": "PNG", "image/jpeg": "JPG", "application/pdf": "PDF" };

/** Size limit enforced in the browser: the frontend's own DOC_MAX_MB, falling back to what the API sends. */
export function maxMbFor(doc: KycRequirement) {
  return DOC_MAX_MB[doc.document_type] ?? doc.max_size_mb;
}

/** "PNG, JPG or PDF, up to 10 MB" / "PDF only, up to 20 MB": formats from the API, size from maxMbFor. */
export function hintFor(doc: KycRequirement) {
  const names = doc.accepted_mime_types.map((m) => MIME_NAMES[m] ?? m);
  const formats = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return `${formats}, up to ${maxMbFor(doc)} MB`;
}

/** Which scan endpoint a document goes through: images, PDFs, or whichever the chosen file is. */
export function scanTypeFor(doc: KycRequirement): "image" | "document" | "auto" {
  const imageOnly = doc.accepted_mime_types.every((m) => m.startsWith("image/"));
  const pdfOnly = doc.accepted_mime_types.every((m) => m === "application/pdf");
  return imageOnly ? "image" : pdfOnly ? "document" : "auto";
}

/** Upload tile label: "Aadhaar, front" for two-sided documents, else the document's own label. */
export function tileLabel(doc: KycRequirement, side: "front" | "back") {
  return doc.sides.length > 1 ? `${doc.label.replace(/ card$/i, "")}, ${side}` : doc.label;
}
