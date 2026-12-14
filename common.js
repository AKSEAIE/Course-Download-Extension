// Shared helpers (loaded by background, content script and popup)

const ROOT_FOLDER = "myCourses";
const BASE = "https://mycourses.rit.edu";
const HOST_RE = /(^|\.)mycourses\.rit\.edu$/i;

function isMyCourses(u) {
  if (!u) return false;
  try { return HOST_RE.test(new URL(u).hostname); } catch { return false; }
}

// Pull the D2L org unit (course) ID out of a myCourses URL
function ouFromUrl(u) {
  if (!isMyCourses(u)) return null;
  try {
    const url = new URL(u);
    const q = url.searchParams.get("ou") || url.searchParams.get("orgUnitId");
    if (q && /^\d+$/.test(q)) return q;
    const p = url.pathname;
    const pats = [
      /\/d2l\/api\/le\/[\d.]+\/(\d+)\//i,   // API file downloads (auto-sync)
      /\/d2l\/le\/content\/(\d+)/i,
      /\/d2l\/home\/(\d+)/i,
      /\/content\/enforced\/(\d+)-/i,
      /\/d2l\/le\/[a-z]+\/(\d{4,})(?:\/|$)/i,
      /\/d2l\/lms\/[^?]*?\/(\d{5,})(?:\/|$)/i
    ];
    for (const re of pats) {
      const m = p.match(re);
      if (m) return m[1];
    }
  } catch {}
  return null;
}

// "BIOG-140-600 Cell & Molecular..." -> "BIOG-140"
function shortCode(course) {
  if (!course) return null;
  for (const s of [course.code, course.name]) {
    // matches "BIOG-140", "BIOG140", "2261_BIOG140.600", "BIOG.140"...
    const m = (s || "").match(/(?:^|[^A-Za-z])([A-Z]{3,5})[-_.\s]?(\d{3})(?!\d)/);
    if (m) return `${m[1]}-${m[2]}`;
  }
  return course.code || course.name || null;
}

function sanitize(name) {
  const s = String(name || "")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 80);
  return s || "Unsorted";
}

function folderFor(id, courses, overrides) {
  if (!id) return "Unsorted";
  if (overrides && overrides[id]) return sanitize(overrides[id]);
  const c = courses && courses[id];
  return sanitize(shortCode(c) || "Unsorted");
}

// ---------- Week folders ----------

const DAY_MS = 864e5;

// "Week 3 - Cell membranes", "Wk. 3", "WEEK 03" -> 3 (innermost title wins)
function weekFromTitles(titles) {
  for (let i = titles.length - 1; i >= 0; i--) {
    const m = (titles[i] || "").match(/\b(?:week|wk)\.?\s*0*(\d{1,2})\b/i);
    if (m) return Number(m[1]);
  }
  return null;
}

function mondayOf(ms) {
  const d = new Date(ms);
  const back = (d.getDay() + 6) % 7; // days since Monday
  d.setHours(0, 0, 0, 0);
  return d.getTime() - back * DAY_MS;
}

// Week number counting from the semester start (weeks run Mon-Sun). Before classes = 0.
function weekFromDate(ms, startMs) {
  if (!ms || !startMs) return null;
  const n = Math.floor((ms - mondayOf(startMs)) / (7 * DAY_MS)) + 1;
  return n < 1 ? 0 : n;
}

// ---------- myCourses (Brightspace) API, using your logged-in session ----------

class ApiError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

let _versions = null;
async function apiVersions() {
  if (_versions) return _versions;
  const out = { lp: "1.26", le: "1.34" };
  try {
    const r = await fetch(`${BASE}/d2l/api/versions/`,
      { credentials: "include", signal: AbortSignal.timeout(10000) });
    if (r.ok) {
      for (const p of await r.json()) {
        if (p.ProductCode === "lp" && p.LatestVersion) out.lp = p.LatestVersion;
        if (p.ProductCode === "le" && p.LatestVersion) out.le = p.LatestVersion;
      }
      _versions = out;
    }
  } catch {}
  return out;
}

async function apiGet(path) {
  const r = await fetch(BASE + path, { credentials: "include", signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new ApiError(r.status, `HTTP ${r.status}`);
  // A login redirect comes back as an HTML page, not JSON
  if (!(r.headers.get("content-type") || "").includes("json")) throw new ApiError(401, "Not logged in");
  return r.json();
}

// Is this enrollment a current course (not long finished / not far in the future)?
function isActiveAccess(a) {
  if (!a) return true;
  if (a.CanAccess === false || a.IsActive === false) return false;
  const now = Date.now(), DAY = 864e5;
  if (a.EndDate && Date.parse(a.EndDate) < now - 14 * DAY) return false;
  if (a.StartDate && Date.parse(a.StartDate) > now + 14 * DAY) return false;
  return true;
}

async function fetchEnrollments() {
  const { lp } = await apiVersions();
  const map = {};
  let bookmark = "";
  for (let i = 0; i < 50; i++) {
    const d = await apiGet(`/d2l/api/lp/${lp}/enrollments/myenrollments/` +
      (bookmark ? `?bookmark=${encodeURIComponent(bookmark)}` : ""));
    for (const it of d.Items || []) {
      const ou = it.OrgUnit;
      if (!ou) continue;
      const t = ou.Type || {};
      if (t.Code !== "Course Offering" && t.Id !== 3) continue;
      map[ou.Id] = { code: ou.Code || "", name: ou.Name || "", src: "api",
        active: isActiveAccess(it.Access), start: (it.Access && it.Access.StartDate) || null };
    }
    const pi = d.PagingInfo;
    if (pi && pi.HasMoreItems && pi.Bookmark) bookmark = pi.Bookmark;
    else break;
  }
  return map;
}

function decodeEntities(s) {
  return s.replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

// Look up a single course's code/name
async function lookupCourse(id) {
  try {
    const { lp } = await apiVersions();
    const d = await apiGet(`/d2l/api/lp/${lp}/enrollments/myenrollments/${id}`);
    const ou = d.OrgUnit;
    if (ou && (ou.Code || ou.Name)) {
      return { code: ou.Code || "", name: ou.Name || "", src: "api",
        active: isActiveAccess(d.Access), start: (d.Access && d.Access.StartDate) || null };
    }
  } catch {}

  // Fallback: course home page title, e.g. "Homepage - BIOG-140 ..."
  try {
    const r = await fetch(`${BASE}/d2l/home/${id}`, { credentials: "include", signal: AbortSignal.timeout(10000) });
    if (r.ok) {
      const m = (await r.text()).match(/<title[^>]*>([^<]*)<\/title>/i);
      if (m) {
        const title = decodeEntities(m[1]).trim();
        const parts = title.split(" - ").map(s => s.trim()).filter(Boolean);
        const name = parts.length > 1 ? parts.slice(1).join(" - ") : parts[0];
        if (name && !/login|sign in|unsupported/i.test(title)) return { code: "", name, src: "page" };
      }
    }
  } catch {}
  return null;
}
