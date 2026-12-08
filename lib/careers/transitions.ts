import type { ApplicationStatus } from "@/content/careers";

/** Allowed status moves. Enforced on the server in changeStatus. */
export const transitions: Record<ApplicationStatus, ApplicationStatus[]> = {
  new: ["shortlisted", "interview_scheduled", "on_hold", "rejected", "withdrawn"],
  shortlisted: ["interview_scheduled", "on_hold", "rejected", "withdrawn"],
  interview_scheduled: ["qualified", "on_hold", "rejected", "withdrawn"],
  qualified: ["hired", "interview_scheduled", "on_hold", "rejected", "withdrawn"],
  on_hold: ["shortlisted", "interview_scheduled", "rejected", "withdrawn"],
  rejected: ["shortlisted"],
  withdrawn: ["shortlisted"],
  hired: ["qualified"],
};

export function canMove(from: ApplicationStatus, to: ApplicationStatus, role: "owner" | "hr"): boolean {
  if (!transitions[from]?.includes(to)) return false;
  if (from === "hired" && role !== "owner") return false;
  return true;
}

/** A reason must be given for these moves. */
export function reasonRequired(from: ApplicationStatus, to: ApplicationStatus): boolean {
  return to === "rejected" || from === "rejected" || from === "withdrawn" || from === "hired";
}
