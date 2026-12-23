import { getCategory } from "@/lib/categories";
import type { AutomationMode, EmailStatus, LeadStage, PriorityTier, ProvenanceType } from "@/lib/types";

export function ModeBadge({ mode }: { mode: AutomationMode }) {
  const styles: Record<AutomationMode, { label: string; cls: string }> = {
    manual: { label: "Manual", cls: "bg-[#F1F0EC] text-[#3F3E39] border-[#DCDAD2]" },
    semi_auto: { label: "HITL Co-Pilot", cls: "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]" },
    auto: { label: "Autopilot", cls: "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]" },
  };
  const s = styles[mode] || styles.manual;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${s.cls}`}>
      {s.label}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: PriorityTier }) {
  const styles: Record<PriorityTier, string> = {
    P0: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
    P1: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]",
    P2: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
    P3: "bg-[#F4F4F5] text-[#52525B] border-[#E4E4E7]",
  };
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold border ${styles[priority]}`}>
      {priority}
    </span>
  );
}

export function StageBadge({ stage }: { stage: LeadStage }) {
  const labelMap: Record<LeadStage, string> = {
    discovered: "Discovered",
    audited: "Audited",
    qualified: "Qualified",
    pending_approval: "Pending HITL",
    approved: "Approved",
    sequenced: "Sequenced",
    replied: "Replied",
    won: "Won",
    suppressed: "Suppressed",
  };
  const cls =
    stage === "won"
      ? "bg-[#141413] text-[#D9F99D] border-[#141413]"
      : stage === "replied"
        ? "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]"
        : stage === "pending_approval"
          ? "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]"
          : stage === "suppressed"
            ? "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
            : "bg-white text-[#44433E] border-[#E4E3DC]";
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${cls}`}>
      {labelMap[stage] || stage}
    </span>
  );
}

export function EmailStatusBadge({ status }: { status: EmailStatus }) {
  const map: Record<EmailStatus, { label: string; cls: string }> = {
    mx_verified: { label: "MX Verified", cls: "bg-[#ECFDF5] text-[#065F46]" },
    role_based: { label: "Role Inbox", cls: "bg-[#EFF6FF] text-[#1D4ED8]" },
    free_webmail: { label: "Free Webmail", cls: "bg-[#FFF7ED] text-[#C2410C]" },
    catch_all_risk: { label: "Catch-All", cls: "bg-[#FEF3C7] text-[#92400E]" },
    no_mx: { label: "No MX", cls: "bg-[#FEF2F2] text-[#B91C1C]" },
    disposable: { label: "Disposable", cls: "bg-[#FEF2F2] text-[#B91C1C]" },
    syntax_invalid: { label: "Invalid", cls: "bg-[#FEF2F2] text-[#B91C1C]" },
    unknown: { label: "Unchecked", cls: "bg-[#F1F0EC] text-[#5C5B55]" },
  };
  const m = map[status] || map.unknown;
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${m.cls}`}>
      {m.label}
    </span>
  );
}

export function ProvenanceBadge({ provenance }: { provenance: ProvenanceType }) {
  const map: Record<ProvenanceType, { label: string; cls: string }> = {
    live_api: { label: "Live API", cls: "text-[#059669]" },
    csv_import: { label: "CSV", cls: "text-[#2563EB]" },
    manual: { label: "Manual", cls: "text-[#5C5B55]" },
    demo_seed: { label: "Demo Seed", cls: "text-[#8A887F]" },
  };
  const m = map[provenance] || map.manual;
  return <span className={`text-[10px] font-mono uppercase tracking-wide ${m.cls}`}>{m.label}</span>;
}

export function CategoryPill({ slug }: { slug: string }) {
  const cat = getCategory(slug);
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#FAFAF8] border border-[#E4E3DC] text-[11px] font-medium text-[#2F2E2A] whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: cat.accentHex }} />
      {cat.shortName}
    </span>
  );
}
