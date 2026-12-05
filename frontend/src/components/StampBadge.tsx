export type StampVariant =
  | "verified"
  | "clarify"
  | "escalated"
  | "external"
  | "superseded"
  | "ocr";

interface StampBadgeProps {
  label: string;
  variant: StampVariant;
}

/** Outlined monospace rubber-stamp badge used for verification, OCR, and policy status. */
export function StampBadge({ label, variant }: StampBadgeProps) {
  return <span className={`stamp-badge stamp-${variant}`}>{label}</span>;
}
