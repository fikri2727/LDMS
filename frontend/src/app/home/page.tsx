import { requireSession } from "@/lib/guard";
import { api } from "@/lib/api";
import { canManageMaster, canManageOjt, canManageStaff, canManageTraining, canSubmitTna } from "@/lib/rbac";
import { PortalHome, type PortalApp, type PortalTask } from "@/components/portal/PortalHome";

/** Good morning / afternoon / evening, by Malaysia time. */
function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kuala_Lumpur" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** After login: one screen to pick HR Master, LDMS or Appraisal. One login for all three. */
export default async function PortalHomePage({ searchParams }: { searchParams: Promise<{ tour?: string }> }) {
  const session = await requireSession();
  const master = canManageMaster(session);
  const admin = canManageTraining(session);
  // Exit Interview card: HR, the leaving staff member HR started one for, or a HOD with submitted ones.
  const exit = await api
    .get<{ show: boolean; hr: boolean; pendingId: number | null; team: number }>("/api/exit/home")
    .catch(() => ({ show: master, hr: master, pendingId: null, team: 0 }));

  const apps: PortalApp[] = [
    {
      key: "ldms",
      href: "/dashboard",
      title: "LDMS",
      text: "Learning & Development: training, OJT, E-Learning, TNA and your training record.",
    },
    {
      key: "appraisal",
      href: "/appraisal",
      title: "Appraisal",
      text: "Yearly and probation appraisals: your goals, your team's reviews and approvals, peer feedback.",
    },
    ...(master
      ? [
          {
            key: "master" as const,
            href: "/master",
            title: "HR Master",
            text: "Employee master data shared by LDMS and Appraisal. Upload the HR employee report.",
            badge: "HR only",
          },
        ]
      : []),
    ...(exit.show
      ? [
          {
            key: "exit" as const,
            href: "/exit",
            title: "Exit Interview",
            text: exit.pendingId
              ? "HR has started your exit interview. Please fill it in and submit."
              : exit.hr
                ? "Start and review exit interviews for staff who are leaving."
                : "Exit interviews of staff in your department.",
            badge: exit.pendingId ? "To do" : exit.hr ? "HR only" : undefined,
          },
        ]
      : []),
  ];

  const L = "LDMS";
  const tasks: PortalTask[] = [
    { href: "/training", title: admin ? "Training records" : "My training record", app: L },
    { href: "/training/ojt", title: admin ? "OJT training" : "On Job Training (OJT)", app: L },
    { href: "/elearning/learner", title: "E-Learning: my courses", app: L },
    { href: "/requisition", title: "Staff training requisition", app: L },
    ...(admin || session.isSupervisor
      ? [{ href: "/training/pme", title: admin ? "PME evaluation" : "Evaluate my team after training (PME)", app: L }]
      : []),
    ...(admin ? [{ href: "/training/pending-evaluations", title: "Pending evaluations", app: L }] : []),
    ...(admin ? [{ href: "/training/public/new", title: "Add Public / Inhouse training", app: L }] : []),
    ...(canManageOjt(session) ? [{ href: "/training/ojt/new", title: "Add OJT training", app: L }] : []),
    ...(canSubmitTna(session) || admin ? [{ href: "/tna", title: "Training Need Analysis (TNA)", app: L }] : []),
    ...(canManageStaff(session) ? [{ href: "/staff", title: "Staff list", app: L }] : []),
    { href: "/account", title: "Change my password", app: "My account" },
    { href: "/appraisal", title: "My appraisal", app: "Appraisal" },
    ...(master ? [{ href: "/appraisal/admin", title: "All staff appraisals (HR admin)", app: "Appraisal" }] : []),
    ...(master ? [{ href: "/appraisal/admin?kind=probation", title: "Probation appraisals (HR admin)", app: "Appraisal" }] : []),
    ...(master ? [{ href: "/master", title: "Upload HR employee report", app: "HR Master" }] : []),
    ...(exit.pendingId ? [{ href: `/exit/${exit.pendingId}`, title: "Fill in my exit interview", app: "Exit Interview" }] : []),
    ...(exit.hr ? [{ href: "/exit/admin", title: "Exit interviews (HR admin)", app: "Exit Interview" }] : []),
  ];

  return (
    <PortalHome
      startTour={(await searchParams).tour === "1"}
      staffName={session.staffName} staffNo={session.staffNo} greeting={greeting()} apps={apps} tasks={tasks} />
  );
}
