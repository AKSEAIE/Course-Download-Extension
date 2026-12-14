// Runs on myCourses pages: learns your course list (ID -> code/name)
// using your existing login session, and remembers which course you're on.

const CACHE_MS = 12 * 60 * 60 * 1000; // refresh course list every 12h
const MIN_RETRY_MS = 5 * 60 * 1000;

function scrapeCourseName() {
  // Fallback: page title is usually "<Tool> - <Course name>"
  const parts = document.title.split(" - ").map(s => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts.slice(1).join(" - ") : parts[0] || "";
}

(async () => {
  const ou = ouFromUrl(location.href);
  if (ou) chrome.storage.local.set({ lastOu: { id: ou, at: Date.now() } });

  // You're on myCourses, so you're probably logged in: let auto-sync retry if it was stuck
  try { chrome.runtime.sendMessage({ type: "visited" }); } catch {}

  const s = await chrome.storage.local.get(["courses", "coursesFetchedAt", "forceRefresh"]);
  let courses = s.courses || {};
  const age = Date.now() - (s.coursesFetchedAt || 0);
  const unknown = ou && !courses[ou];

  if (s.forceRefresh || age > CACHE_MS || (unknown && age > MIN_RETRY_MS)) {
    try {
      const fresh = await fetchEnrollments();
      courses = { ...courses, ...fresh };
      await chrome.storage.local.set({
        courses, coursesFetchedAt: Date.now(), forceRefresh: false, apiError: null
      });
    } catch (e) {
      await chrome.storage.local.set({
        coursesFetchedAt: Date.now(), forceRefresh: false, apiError: String(e.message || e)
      });
    }
  }

  if (ou && !courses[ou]) {
    const name = scrapeCourseName();
    if (name) {
      courses[ou] = { code: "", name, src: "page" };
      await chrome.storage.local.set({ courses });
    }
  }
})();
