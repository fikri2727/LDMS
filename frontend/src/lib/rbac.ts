import type { SessionData } from "@/lib/session";

/** HR Master: Admins, plus staff an Admin gave HR Master access, upload the employee report. */
export function canManageMaster(session: SessionData) {
  return session.roleType === "ADMIN" || !!session.permissions?.canManageMaster;
}

/** Staff List module: manage staff records and org structure. */
export function canManageStaff(session: SessionData) {
  return session.roleType === "ADMIN";
}

/** Only admins manage divisions/departments/sections and HOD assignment. */
export function canManageOrg(session: SessionData) {
  return session.roleType === "ADMIN";
}

/** Create/edit/delete Public & Inhouse training sessions, manage participants. */
export function canManageTraining(session: SessionData) {
  return session.roleType === "ADMIN";
}

/**
 * OJT: Clerk keeps this one carve-out even though it otherwise behaves like
 * Staff — they can key in OJT sessions and participants on behalf of others,
 * but the participant evaluates their own before/after skill survey.
 */
export function canManageOjt(session: SessionData) {
  return session.roleType === "ADMIN" || session.roleType === "CLERK";
}

/** Whether this session may view org-wide dashboard data vs. own department only. */
export function hasOrgWideView(session: SessionData) {
  return session.roleType === "ADMIN";
}

/**
 * Admin can view (read-only) any staff member's PME record for monitoring
 * purposes — only the assigned supervisor can actually fill it in.
 */
export function canViewAllPme(session: SessionData) {
  return session.roleType === "ADMIN";
}

/**
 * Admin can fill in a pending Public/Inhouse survey or OJT evaluation for a participant,
 * and a due PME for the staff member's supervisor (the supervisor stays "Evaluated By").
 */
export function canEvaluateOnBehalf(session: SessionData) {
  return session.roleType === "ADMIN";
}

/** E-Learning: Admin and Creator build/manage modules — everyone else is a learner. */
export function canManageElearning(session: SessionData) {
  return session.roleType === "ADMIN" || session.roleType === "CREATOR";
}

/** TNA: Admin sees every submission, picks who keys in a Team TNA, and can step in for any approver. */
export function canManageTna(session: SessionData) {
  return session.roleType === "ADMIN";
}

/** Shows the TNA shortcut. The API decides who keys in or approves what (backend services/tna.py). */
export function canSubmitTna(session: SessionData) {
  return session.isHod || session.designation === "EXECUTIVE" || session.designation === "MANAGER";
}

/** Staff Training Requisition: HODs approve/reject applications from their own department's staff. */
export function canReviewRequisitions(session: SessionData) {
  return session.isHod;
}

/** Staff Training Requisition: Admin sees every application org-wide, read-only. */
export function canViewAllRequisitions(session: SessionData) {
  return session.roleType === "ADMIN";
}
