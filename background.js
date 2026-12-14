importScripts("common.js");

const LAST_OU_WINDOW_MS = 30 * 60 * 1000;
const INDEX_TTL_MS = 10 * 60 * 1000;
const DEFAULTS = { autoSync: true, intervalMin: 30, weekFolders: true, semesterStart: "" };
const MAX_FAILS = 3;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const store = chrome.storage.local;

async function getSettings() {
  const { settings = {} } = await store.get("settings");
  return { ...DEFAULTS, ...settings };
}

// Read-modify-write a storage object, so parallel updates don't clobber each other
async function updateKey(key, fn) {
  const cur = (await store.get(key))[key] || {};
  fn(cur);
  await store.set({ [key]: cur });
}

// ======================= Course content index (topic -> week) =======================

const idxCache = {}; // ou -> { at, topics: { tid: {...} } }

async function buildIndex(ou) {
  const { le } = await apiVersions();
  const toc = await apiGet(`/d2l/api/le/${le}/${ou}/content/toc`);
  const [{ courses = {} }, st] = await Promise.all([store.get("courses"), getSettings()]);
  const start = Date.parse(st.semesterStart || "") || Date.parse((courses[ou] || {}).start || "") || null;

  const topics = {};
  const walk = (mods, stack) => {
    for (const m of mods || []) {
      const titles = [...stack, m.Title || ""];
      for (const t of m.Topics || []) {
        const date = Date.parse(t.StartDateTime || "") || Date.parse(t.LastModifiedDate || "") || null;
        let week = weekFromTitles([...titles, t.Title || ""]);
        if (week == null) week = weekFromDate(date, start);
        let path = "";
        try { path = decodeURIComponent(new URL(t.Url, BASE).pathname).toLowerCase(); } catch {}
        topics[t.TopicId] = {
          type: t.TypeIdentifier, title: t.Title || "file", mod: t.LastModifiedDate || "",
          broken: !!t.IsBroken, week, path
        };
      }
      walk(m.Modules, titles);
    }
  };
  walk(toc.Modules, []);
  idxCache[ou] = { at: Date.now(), topics };
  return topics;
}

async function getIndex(ou) {
  const c = idxCache[ou];
  if (c && Date.now() - c.at < INDEX_TTL_MS) return c.topics;
  try { return await buildIndex(ou); } catch { return null; }
}

function tidFromUrl(u) {
  try {
    const p = new URL(u).pathname;
    const m = p.match(/\/topics\/(\d+)\/file/i) ||
              p.match(/\/topics\/files\/download\/(\d+)\//i) ||
              p.match(/\/viewContent\/(\d+)\//i);
    return m ? m[1] : null;
  } catch { return null; }
}

// Which week does this download belong to? -> { week, key } or null
async function weekForDownload(ou, urls) {
  let tid = null;
  for (const u of urls) { tid = u && tidFromUrl(u); if (tid) break; }

  // Already placed before (e.g. an updated file): keep it in the same week
  if (tid) {
    const { placed = {} } = await store.get("placed");
    const prev = placed[`${ou}:${tid}`];
    if (prev != null) return { week: prev, key: `${ou}:${tid}` };
  }

  const idx = await getIndex(ou);
  if (!idx) return null;
  let t = tid && idx[tid];
  if (!t) { // match by file path, e.g. /content/enforced/123-BIOG140/lab5.pdf
    outer: for (const u of urls) {
      let p;
      try { p = decodeURIComponent(new URL(u).pathname).toLowerCase(); } catch { continue; }
      for (const [id, x] of Object.entries(idx)) {
        if (x.path && x.path === p) { t = x; tid = id; break outer; }
      }
    }
  }
  return t && t.week != null ? { week: t.week, key: `${ou}:${tid}` } : null;
}

// ======================= 1. Sort every myCourses download =======================

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  (async () => {
    try {
      // Our own "About this folder" note (used to open the myCourses folder)
      if (item.byExtensionId === chrome.runtime.id && (item.url || "").startsWith("data:")) {
        return suggest({ filename: `${ROOT_FOLDER}/About this folder.txt`, conflictAction: "overwrite" });
      }

      const urls = [item.url, item.finalUrl, item.referrer];
      let id = null;
      for (const u of urls) { id = ouFromUrl(u); if (id) break; }
      const fromMyCourses = id || urls.some(isMyCourses);
      if (!fromMyCourses) return suggest(); // not ours, leave it alone

      const [s, st] = await Promise.all([store.get(["courses", "overrides", "lastOu"]), getSettings()]);

      // No course ID in the link: use the course you were last viewing
      if (!id && s.lastOu && Date.now() - s.lastOu.at < LAST_OU_WINDOW_MS) id = s.lastOu.id;

      // Course not known yet: look it up right now
      const courses = s.courses || {};
      if (id && !courses[id] && !(s.overrides && s.overrides[id])) {
        const c = await lookupCourse(id);
        if (c) {
          await updateKey("courses", o => { o[id] = c; });
          courses[id] = c;
        }
      }

      let path = `${ROOT_FOLDER}/${folderFor(id, courses, s.overrides)}`;

      // Week subfolder
      if (id && st.weekFolders) {
        const w = await weekForDownload(id, urls);
        if (w) {
          path += `/Week ${w.week}`;
          await updateKey("placed", o => { o[w.key] = w.week; });
        }
      }

      const base = item.filename.split(/[\\/]/).pop();
      suggest({ filename: `${path}/${base}`, conflictAction: "uniquify" });

      // Remember this download so the popup can open its folder later
      await updateKey("lastDl", o => { o[id || "_unsorted"] = item.id; });
      await store.set({ lastDlAny: item.id });
    } catch (e) {
      console.error("myCourses sorter:", e);
      suggest();
    }
  })();
  return true; // we answer asynchronously
});

// ======================= 2. Auto-download new course files =======================

async function schedule() {
  const st = await getSettings();
  await chrome.alarms.clear("sync");
  if (st.autoSync) chrome.alarms.create("sync", { delayInMinutes: 1, periodInMinutes: st.intervalMin });
}

chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener(a => { if (a.name === "sync") runSync(); });

function notify(title, message) {
  chrome.notifications.create("", { type: "basic", iconUrl: "icon128.png", title, message, priority: 0 });
}

chrome.notifications.onClicked.addListener(async nid => {
  const { lastDlAny } = await store.get("lastDlAny");
  if (lastDlAny != null) { try { chrome.downloads.show(lastDlAny); } catch {} }
  chrome.notifications.clear(nid);
});

let running = false;

async function runSync({ markOnly = false } = {}) {
  if (running) return { busy: true };
  running = true;
  const now = Date.now();
  try {
    // 1. Your courses
    const enr = await fetchEnrollments();
    const st = await store.get(["courses", "syncOff", "seen", "baselineDone", "fails", "pendingBaseline"]);
    await store.set({ courses: { ...(st.courses || {}), ...enr }, coursesFetchedAt: now, apiError: null });

    const syncOff = st.syncOff || {};
    const seen = st.seen || {};
    const fails = st.fails || {};
    const { le } = await apiVersions();

    // 2. Every file in every current course
    const found = [];
    let courseCount = 0;
    for (const [ou, c] of Object.entries(enr)) {
      if (!c.active || syncOff[ou]) continue;
      let topics;
      try { topics = await buildIndex(ou); }
      catch (e) { if (e.status === 401) throw e; continue; } // e.g. content not released yet
      courseCount++;
      for (const [tid, t] of Object.entries(topics)) {
        if (t.type !== "File" || t.broken) continue;
        found.push({ ou, tid, mod: t.mod, title: t.title });
      }
    }

    const isNew = f => {
      const prev = seen[f.ou] && seen[f.ou][f.tid];
      if (prev === undefined) return true;
      return !!(f.mod && prev && prev !== f.mod); // file was updated
    };
    const todo = found.filter(f => isNew(f) && (fails[`${f.ou}:${f.tid}`] || 0) < MAX_FAILS);

    // "Only new files from now on": mark everything as already seen
    if (markOnly) {
      for (const f of found) (seen[f.ou] ??= {})[f.tid] = f.mod;
      await store.set({ seen, baselineDone: true, pendingBaseline: null,
        lastSync: { at: now, newCount: 0, error: null } });
      return { newCount: 0 };
    }

    // First run: don't dump hundreds of files, ask first
    if (!st.baselineDone) {
      if (!todo.length) {
        await store.set({ baselineDone: true, pendingBaseline: null, lastSync: { at: now, newCount: 0, error: null } });
        return { newCount: 0 };
      }
      await store.set({ pendingBaseline: { count: todo.length, courses: courseCount, at: now },
        lastSync: { at: now, newCount: 0, error: null } });
      if (!st.pendingBaseline) {
        notify("myCourses Sorter", `Found ${todo.length} files in your courses. Open the extension to choose what to download.`);
      }
      return { pending: todo.length };
    }

    // 3. Download what's new (the sorter above puts each one in course/week)
    const names = [];
    for (const f of todo) {
      const key = `${f.ou}:${f.tid}`;
      try {
        const dlId = await chrome.downloads.download({
          url: `${BASE}/d2l/api/le/${le}/${f.ou}/content/topics/${f.tid}/file`,
          saveAs: false,
          conflictAction: "uniquify"
        });
        await updateKey("seen", s => { (s[f.ou] ??= {})[f.tid] = f.mod; });
        await updateKey("inflight", s => { s[dlId] = key; });
        names.push(f.title);
      } catch (e) {
        await updateKey("fails", s => { s[key] = (s[key] || 0) + 1; });
      }
      await sleep(500);
    }

    await store.set({ lastSync: { at: now, newCount: names.length, error: null } });
    if (names.length) {
      const more = names.length > 3 ? ` +${names.length - 3} more` : "";
      notify(`${names.length} new file${names.length > 1 ? "s" : ""} from myCourses`,
        names.slice(0, 3).join(", ") + more);
    }
    return { newCount: names.length };
  } catch (e) {
    const loggedOut = e.status === 401 || e.status === 403;
    const { lastSync } = await store.get("lastSync");
    await store.set({ lastSync: { at: now, newCount: 0, error: loggedOut ? "loggedOut" : String(e.message || e) } });
    if (loggedOut && !(lastSync && lastSync.error === "loggedOut")) {
      notify("myCourses Sorter", "You're logged out of myCourses. Open it and log in so auto-download keeps working.");
    }
    return { error: loggedOut ? "loggedOut" : String(e.message || e) };
  } finally {
    running = false;
  }
}

// If an auto-download fails, retry it next time (up to 3 times)
chrome.downloads.onChanged.addListener(async d => {
  const state = d.state && d.state.current;
  if (state !== "interrupted" && state !== "complete") return;
  const { inflight = {} } = await store.get("inflight");
  const key = inflight[d.id];
  if (!key) return;
  await updateKey("inflight", s => { delete s[d.id]; });
  const reason = d.error && d.error.current;
  if (state === "interrupted" && reason !== "USER_CANCELED") {
    const [ou, tid] = key.split(":");
    await updateKey("seen", s => { if (s[ou]) delete s[ou][tid]; });
    await updateKey("fails", s => { s[key] = (s[key] || 0) + 1; });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    if (msg.type === "syncNow") return reply(await runSync());
    if (msg.type === "reschedule") { await schedule(); return reply({ ok: true }); }
    if (msg.type === "clearIndex") { for (const k in idxCache) delete idxCache[k]; return reply({ ok: true }); }
    if (msg.type === "baseline") {
      if (msg.mode === "all") {
        await store.set({ baselineDone: true, pendingBaseline: null });
        return reply(await runSync());
      }
      return reply(await runSync({ markOnly: true }));
    }
    if (msg.type === "visited") {
      const { lastSync } = await store.get("lastSync");
      if (lastSync && lastSync.error === "loggedOut") runSync();
      return reply({ ok: true });
    }
    reply({});
  })();
  return true;
});
