import { STATUS_LABEL, type Status } from "@/lib/roadmap";

/** Shipped: green dot. In progress: pulsing cyan dot. Planned: hollow ring. */
export function StatusChip({ status, className = "" }: { status: Status; className?: string }) {
  return (
    <span className={`chip chip-${status} ${className}`}>
      <span aria-hidden className="chip-dot" />
      {STATUS_LABEL[status]}
    </span>
  );
}
