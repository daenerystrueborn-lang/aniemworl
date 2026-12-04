import type { ReleaseState } from "@/lib/release";
export default function AvailabilityBadge({
  state,
  unavailable = false,
}: {
  state: ReleaseState;
  unavailable?: boolean;
}) {
  const label = unavailable
    ? "Stream unavailable"
    : {
        upcoming: "Coming soon",
        released: "Officially released",
        unknown: "Release unconfirmed",
        cancelled: "Cancelled",
      }[state];
  return (
    <span
      className={`inline-block rounded-full border px-2.5 py-1 text-xs font-medium ${unavailable ? "text-red-400 border-red-400/30" : state === "released" ? "text-green-400 border-green-400/30" : "text-accent border-border"}`}
    >
      {label}
    </span>
  );
}
