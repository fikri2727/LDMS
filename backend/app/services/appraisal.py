"""Performance Appraisal rules, ported from the Appraisal prototype (prototype/appraisal.html).

- Scoring matches "Blank - New Appraisal 2026_v1.1.xlsx": goals 60%, behaviours 40%, Excel ROUNDUP.
  The same rules live in frontend/src/lib/appraisal.ts for the live score while typing; the server
  recomputes and enforces them on every save and step.
- Workflow: draft (appraisee) -> appraiser -> hod (Head of Division) -> done.
- Probation appraisal: exactly the same form and steps, for staff on probation, without a yearly cycle.
- Staff come from the HR Master. Head of Division = going up the supervisor chain, the last person
  before the CEO; staff reporting straight to the CEO have the CEO.
"""

import copy
import math
import re
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AppraisalPeer, EmployeeMaster

# ---------- Scoring ----------

GOAL_POINTS = {"EX": 100, "ON": 75, "PA": 55, "BE": 25}
GOAL_LABELS = {"EX": "Exceeds Target", "ON": "On Target", "PA": "Partially On Target", "BE": "Below Target"}
BEHAV_POINTS = {"S": 100, "D": 0}
BEHAV_LABELS = {"S": "Strength", "D": "Development Area"}
RATINGS = [
    {"n": 5, "label": "Exceptional", "min": 90},
    {"n": 4, "label": "High Performer", "min": 70},
    {"n": 3, "label": "Performer", "min": 50},
    {"n": 2, "label": "Average", "min": 30},
    {"n": 1, "label": "Below Average", "min": 0},
]
GOAL_COUNT = 5
DEV_GOAL_MAX = 5
GOAL_MIN = 4  # goals each appraisal needs; same number in frontend/src/lib/appraisal.ts
DEV_GOAL_MIN = 1
BEHAVIOURS = [
    "Integrity & Accountability",
    "Communication & Collaboration",
    "Problem-Solving & Decision-Making",
    "Adaptability & Continuous Improvement",
    "Work Quality & Customer Focus",
]


def round_up(x: float, digits: int) -> float:
    """Excel ROUNDUP for positive numbers; rounding to 9 places first strips float noise."""
    f = 10**digits
    return math.ceil(round(x * f, 9)) / f


def rating_for(score: float) -> dict:
    return next((r for r in RATINGS if score >= r["min"]), RATINGS[-1])


def _num(v) -> float:
    try:
        return float(v) if v not in (None, "") else 0.0
    except (TypeError, ValueError):
        return 0.0


def compute_score(goals: list[dict], behaviours: list) -> dict:
    """goals: [{weight, eval}], behaviours: ['S'|'D'|None]."""
    weight_total = sum(_num(g.get("weight")) for g in goals)
    weight_ok = abs(weight_total - 100) < 1e-9
    goals_score = sum(_num(g.get("weight")) / 100 * GOAL_POINTS.get(g.get("eval"), 0) for g in goals)
    goals_part = goals_score / 100 * 60
    behav_count = sum(1 for b in behaviours if b in ("S", "D"))
    behav_complete = behav_count == 5
    behav_score = round_up(sum(BEHAV_POINTS.get(b, 0) for b in behaviours) / 5, 3)
    behav_used = behav_score if behav_complete else 0
    behav_part = behav_used / 100 * 40
    total = round_up(goals_part + behav_part, 2)
    weighted = [g for g in goals if _num(g.get("weight")) > 0]
    return {
        "weightTotal": weight_total,
        "weightOk": weight_ok,
        "goalsScore": goals_score,
        "goalsPart": goals_part,
        "behavCount": behav_count,
        "behavComplete": behav_complete,
        "behavScore": behav_score,
        "behavUsed": behav_used,
        "behavPart": behav_part,
        "total": total,
        "rating": rating_for(total),
        "goalCount": len(weighted),
        "unrated": sum(1 for g in weighted if g.get("eval") not in GOAL_POINTS),
    }


def score_of(data: dict) -> dict:
    return compute_score(data["goals"], [b.get("rating") for b in data["behav"]])


# ---------- The form ----------


def blank_dev_goal() -> dict:
    return {"goal": "", "objective": "", "result": "", "eval": None}


def blank_data() -> dict:
    return {
        "goals": [{"goal": "", "objective": "", "result": "", "weight": None, "eval": None} for _ in range(GOAL_COUNT)],
        "devGoals": [blank_dev_goal()],
        "behav": [{"rating": None, "goals": ""} for _ in BEHAVIOURS],
        "next": {"h1": "", "h2": ""},
        "dev": {"summary": "", "plans": ""},
        "comments": {"appraiser": "", "appraisee": "", "hod": ""},
        "dates": {"planning": "", "review": ""},
    }


def _text(v, limit: int = 4000) -> str:
    return str(v or "")[:limit]


def _weight(v):
    if v in (None, ""):
        return None
    try:
        w = float(v)
    except (TypeError, ValueError):
        return None
    if math.isnan(w):
        return None
    w = max(0.0, min(100.0, w))
    return int(w) if w.is_integer() else round(w, 2)


def today_my() -> str:
    """Today in Malaysia, as the form stores dates."""
    return datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")


def _links(v) -> str:
    nums = sorted({int(n) for n in re.findall(r"\d+", str(v or "")) if 1 <= int(n) <= GOAL_COUNT})
    return ", ".join(str(n) for n in nums)


# Workflow. `owner` is whose turn it is; `edit` lists the field groups that person may change.
STATUS = {
    "draft": {"label": "With appraisee", "step": 1, "owner": "appraisee",
              "edit": {"goalText", "weights", "eval", "behav", "next", "cAppraisee"}},
    "appraiser": {"label": "With appraiser", "step": 2, "owner": "appraiser",
                  "edit": {"goalText", "weights", "eval", "behav", "dev", "cAppraiser"}},
    "hod": {"label": "With Head of Division", "step": 3, "owner": "hod",
            "edit": {"goalText", "weights", "eval", "behav", "dev", "cHod"}},
    "done": {"label": "Completed", "step": 4, "owner": None, "edit": set()},
}
STATUS_LABEL = {"none": "Not started", **{k: v["label"] for k, v in STATUS.items()}}


def merge_data(stored: dict, incoming: dict, groups: set[str]) -> dict:
    """Copy into `stored` only the fields the person may change right now. Everything else in
    `incoming` is ignored, so editing the page in a browser can't change someone else's part."""
    out = copy.deepcopy(stored)
    inc = incoming if isinstance(incoming, dict) else {}
    goals_in = inc.get("goals") if isinstance(inc.get("goals"), list) else []
    for i in range(GOAL_COUNT):
        g_in = goals_in[i] if i < len(goals_in) and isinstance(goals_in[i], dict) else {}
        g = out["goals"][i]
        if "goalText" in groups:
            for k in ("goal", "objective", "result"):
                if k in g_in:
                    g[k] = _text(g_in[k], 1000 if k == "goal" else 4000)
        if "weights" in groups and "weight" in g_in:
            g["weight"] = _weight(g_in["weight"])
        if "eval" in groups and "eval" in g_in:
            g["eval"] = g_in["eval"] if g_in["eval"] in GOAL_POINTS else None

    dev_in = inc.get("devGoals")
    if isinstance(dev_in, list):
        dev_in = [d if isinstance(d, dict) else {} for d in dev_in[:DEV_GOAL_MAX]] or [{}]
        cur = out.get("devGoals") or [blank_dev_goal()]
        if "goalText" in groups:
            new = []
            for i, d in enumerate(dev_in):
                old = cur[i] if i < len(cur) else blank_dev_goal()
                item = {k: _text(d.get(k, old.get(k)), 1000 if k == "goal" else 4000) for k in ("goal", "objective", "result")}
                item["eval"] = (d.get("eval") if d.get("eval") in GOAL_POINTS else None) if "eval" in groups else old.get("eval")
                if "selfEval" in old:
                    item["selfEval"] = old["selfEval"]
                new.append(item)
            out["devGoals"] = new
        elif "eval" in groups:
            for i, old in enumerate(cur):
                if i < len(dev_in) and "eval" in dev_in[i]:
                    old["eval"] = dev_in[i]["eval"] if dev_in[i]["eval"] in GOAL_POINTS else None
            out["devGoals"] = cur

    behav_in = inc.get("behav") if isinstance(inc.get("behav"), list) else []
    if "behav" in groups:
        for i, b in enumerate(out["behav"]):
            b_in = behav_in[i] if i < len(behav_in) and isinstance(behav_in[i], dict) else {}
            if "rating" in b_in:
                b["rating"] = b_in["rating"] if b_in["rating"] in BEHAV_POINTS else None
            if "goals" in b_in:
                b["goals"] = _links(b_in["goals"])

    def put(section: str, key: str, group: str, fn=_text):
        part = inc.get(section)
        if group in groups and isinstance(part, dict) and key in part:
            out[section][key] = fn(part[key])

    put("next", "h1", "next")
    put("next", "h2", "next")
    put("dev", "summary", "dev")
    put("dev", "plans", "dev")
    put("comments", "appraiser", "cAppraiser")
    put("comments", "appraisee", "cAppraisee")
    put("comments", "hod", "cHod")
    # "dates" are never typed in: see _save (planning) and apply_snapshots (review discussion).
    return out


# ---------- Staff (from the HR Master) ----------

CEO_POSITION = "CHIEF EXECUTIVE OFFICER"


@dataclass
class Person:
    no: str
    name: str
    pos: str
    grade: str
    dept: str
    sec: str
    loc: str
    prob: bool
    sup: str | None
    hod: str | None
    in_appraisal: bool
    joined: datetime | None = None

    @property
    def union(self) -> bool:
        return bool(re.match(r"^U", self.grade or "", re.IGNORECASE))

    @property
    def manager(self) -> bool:
        return bool(re.match(r"^M\d", self.grade or "", re.IGNORECASE) or re.search(r"MANAGER", self.pos or "", re.IGNORECASE))

    @property
    def appraisee(self) -> bool:
        """Has an appraisal: in the appraisal group (set by the HR Master) and has an appraiser."""
        return self.in_appraisal and bool(self.sup)

    def brief(self) -> dict:
        return {"no": self.no, "name": self.name, "pos": self.pos, "grade": self.grade, "dept": self.dept,
                "manager": self.manager}


class Directory:
    """Everyone working (not resigned) in the HR Master, with supervisor and Head of Division.
    Resigned staff are only found through record() and name(), for appraisals they already have."""

    def __init__(self, db: Session):
        everyone = db.scalars(select(EmployeeMaster)).all()
        rows = [r for r in everyone if r.status != "Resigned"]
        self._left = {r.employee_no: r for r in everyone if r.status == "Resigned"}
        raw = {r.employee_no: r for r in rows}
        ceo = next((r.employee_no for r in rows if (r.job_position or "").strip().upper() == CEO_POSITION), None)
        self.ceo = ceo

        def head_of_division(no: str) -> str | None:
            if no == ceo:
                return None
            path, cur = [], no
            while cur and cur != ceo and cur in raw and cur not in path:
                path.append(cur)
                cur = raw[cur].supervisor_no
            if cur != ceo:  # the chain doesn't reach the CEO (missing or resigned supervisor): top of the chain
                return path[-1] if len(path) > 1 else None
            return ceo if len(path) == 1 else path[-1]

        self.people: dict[str, Person] = {}
        for r in rows:
            sup = None if r.employee_no == ceo else (r.supervisor_no if r.supervisor_no in raw else None)
            self.people[r.employee_no] = self._person(r, sup, head_of_division(r.employee_no) if sup else None)

    @staticmethod
    def _person(r: EmployeeMaster, sup: str | None, hod: str | None) -> Person:
        return Person(
            no=r.employee_no,
            name=r.full_name,
            pos=r.job_position or "",
            grade=r.job_grade or "",
            dept=r.department or "",
            sec=r.section or "",
            loc=r.branch or "",
            prob=(r.status or "") == "Probation",
            sup=sup,
            hod=hod,
            in_appraisal=bool(r.in_appraisal),
            joined=r.date_joined,
        )

    def get(self, no: str | None) -> Person | None:
        return self.people.get(no) if no else None

    def record(self, no: str) -> Person:
        """Anyone an appraisal is about, also after they resigned or were taken out of the HR Master."""
        if p := self.people.get(no):
            return p
        if r := self._left.get(no):
            return self._person(r, r.supervisor_no, None)
        return Person(no=no, name="Not listed", pos="", grade="", dept="", sec="", loc="", prob=False, sup=None,
                      hod=None, in_appraisal=False)

    def name(self, no: str | None) -> str:
        return self.record(no).name if no else "—"

    def appraisees(self) -> list[Person]:
        return sorted((p for p in self.people.values() if p.appraisee), key=lambda p: p.name)


# The staff details an approved appraisal keeps, whatever changes in the HR Master later.
KEPT = ("name", "pos", "grade", "dept", "sec", "loc")


def as_approved(p: Person, status: str, handled: dict | None) -> Person:
    """The person as they were when the appraisal was approved."""
    kept = (handled or {}).get("emp") if status == "done" else None
    return replace(p, **{k: kept[k] for k in KEPT if k in kept}) if kept else p


# ---------- Who does what ----------


def handlers(status: str, handled: dict, emp: Person) -> dict:
    """Appraiser and Head of Division shown for an appraisal. Once the appraiser has sent it on, the
    appraiser stays whoever did it even if the staff list changes; once approved, the same for the HoD."""
    h = handled or {}
    return {
        "sup": h.get("appraiser") or emp.sup if status in ("hod", "done") else emp.sup,
        "hod": h.get("hod") or emp.hod if status == "done" else emp.hod,
    }


def owner_no(status: str, emp: Person) -> str | None:
    o = STATUS.get(status, {}).get("owner")
    return emp.no if o == "appraisee" else emp.sup if o == "appraiser" else emp.hod if o == "hod" else None


def roles_of(me_no: str, emp: Person, status: str = "none", handled: dict | None = None) -> set[str]:
    r = set()
    who = handlers(status, handled or {}, emp)
    if me_no == emp.no:
        r.add("appraisee")
    if me_no in (emp.sup, who["sup"]):
        r.add("appraiser")
    if me_no in (emp.hod, who["hod"]):
        r.add("hod")
    return r


def editable_groups(status: str, emp: Person, me_no: str, cycle_open: bool) -> set[str]:
    if not cycle_open or status == "done":
        return set()
    if owner_no(status, emp) == me_no:
        return set(STATUS[status]["edit"])
    if status == "hod" and me_no == emp.no:
        return {"cAppraisee"}
    return set()


def can_see_report(status: str, roles: set[str], hr: bool) -> bool:
    if status in ("none", "draft"):
        return False
    if hr:
        return True
    return bool(roles) if status == "done" else bool(roles - {"appraisee"})


def peers_of(db: Session, cycle_id: int, emp_no: str) -> list[AppraisalPeer]:
    return list(db.scalars(
        select(AppraisalPeer).where(AppraisalPeer.cycle_id == cycle_id, AppraisalPeer.employee_no == emp_no)
        .order_by(AppraisalPeer.id)
    ).all())


PEER_MAX = 10
PEER_MIN_MANAGERS = 2
FREQ = {"often": "Often", "almost": "Almost Always"}
RESULT = {"below": "Below Expectations", "meet": "Meet Expectations", "exceed": "Exceed Expectations"}
PEER_QS = [
    {"id": "q1", "short": "Collaborates", "opts": FREQ,
     "text": "This person collaborates effectively with others in order to achieve together."},
    {"id": "q2", "short": "Dares to disrupt", "opts": FREQ,
     "text": "This person dares to disrupt, challenges the status quo, and acts upon innovative ideas."},
    {"id": "q3", "short": "Different perspectives", "opts": FREQ,
     "text": "This person's actions and decisions embrace different perspectives."},
    {"id": "q4", "short": "Acts like an owner", "opts": FREQ,
     "text": "This person takes responsibility and acts like an owner in everything they do."},
    {"id": "q5", "short": "Individual results", "opts": RESULT,
     "text": "Based on your interactions, how would you evaluate this person's individual results?"},
    {"id": "q6", "short": "Start / stop / continue", "opts": None,
     "text": "In addition to your responses above, what specific actions do you recommend this person start, stop and continue?"},
]
ANSWER_LABEL = {**FREQ, **RESULT}


# ---------- Workflow steps ----------


def action_checks(action: str, data: dict) -> list[str]:
    """What must be complete before a step. Peers are not checked: staff can choose them later."""
    r = score_of(data)
    goals = data["goals"]
    titled = sum(1 for g in goals if g["goal"].strip())
    wt = f"{round(r['weightTotal'], 2):g}"
    weighted_untitled = any(_num(g["weight"]) > 0 and not g["goal"].strip() for g in goals)
    if action == "submit":
        dev_titled = sum(1 for g in data.get("devGoals") or [] if g["goal"].strip())
        out = [
            titled < GOAL_MIN and f"Write a minimum of {GOAL_MIN} performance goals (you have {titled}).",
            any(g["goal"].strip() and not g["objective"].strip() for g in goals) and "Every goal needs an objective.",
            not r["weightOk"] and f"Goal weights must total 100% (now {wt}%).",
            r["unrated"] > 0 and f"Evaluate every weighted goal ({r['unrated']} still to evaluate).",
            weighted_untitled and "Every weighted goal needs a goal title.",
            dev_titled < DEV_GOAL_MIN and f"Write a minimum of {DEV_GOAL_MIN} development goal.",
            not r["behavComplete"] and f"Rate all 5 behaviours in Part II ({5 - r['behavCount']} still to rate).",
        ]
    elif action == "toHod":
        out = [
            not r["weightOk"] and f"Goal weights must total 100% (now {wt}%).",
            r["goalCount"] < GOAL_MIN and f"Give a minimum of {GOAL_MIN} goals a weight.",
            r["unrated"] > 0 and f"Evaluate every weighted goal ({r['unrated']} still to evaluate).",
            weighted_untitled and "Every weighted goal needs a goal title.",
            not r["behavComplete"] and f"Rate all 5 behaviours ({5 - r['behavCount']} still to rate).",
            not (data["dev"]["summary"].strip() or data["dev"]["plans"].strip()) and "Write the development plans in Part V.",
        ]
    elif action == "approve":
        out = [
            not r["weightOk"] and f"Goal weights must total 100% (now {wt}%).",
            r["goalCount"] < GOAL_MIN and f"A minimum of {GOAL_MIN} goals need a weight.",
            r["unrated"] > 0 and f"Evaluate every weighted goal ({r['unrated']} still to evaluate).",
            not r["behavComplete"] and f"Rate all 5 behaviours ({5 - r['behavCount']} still to rate).",
        ]
    else:
        out = []
    return [m for m in out if m]


def hod_changed(data: dict) -> bool:
    return any(
        "apprEval" in g and ((g.get("apprEval") or None) != (g.get("eval") or None) or _num(g.get("apprWeight")) != _num(g.get("weight")))
        for g in data["goals"]
    ) or any("appr" in b and b.get("appr") != (b.get("rating") or None) for b in data["behav"])


# action id -> (from status, to status, history verb, note required)
ACTIONS = {
    "submit": ("draft", "appraiser", "sent it to the appraiser", False),
    "toHod": ("appraiser", "hod", "sent it to the Head of Division", False),
    "backToAppraisee": ("appraiser", "draft", "sent it back to the appraisee", True),
    "approve": ("hod", "done", "approved the appraisal", False),
    "hodBack": ("hod", "appraiser", "sent it back to the appraiser", True),
}


def apply_snapshots(action: str, data: dict) -> dict:
    """Keep what the appraisee / appraiser sent, so everyone can see what the next person changed."""
    d = copy.deepcopy(data)
    if action == "submit":
        for g in d["goals"]:
            g["selfEval"], g["selfWeight"] = g.get("eval"), g.get("weight")
        for b in d["behav"]:
            b["self"] = b.get("rating")
        for g in d.get("devGoals") or []:
            g["selfEval"] = g.get("eval")
    # Review discussion date = the day the supervisor finished their review.
    if action == "toHod" or (action == "approve" and not d["dates"]["review"]):
        d["dates"]["review"] = today_my()
    if action == "toHod":
        for g in d["goals"]:
            g["apprEval"], g["apprWeight"] = g.get("eval"), g.get("weight")
        for b in d["behav"]:
            b["appr"] = b.get("rating")
    return d
