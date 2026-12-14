const $ = id => document.getElementById(id);
const store = chrome.storage.local;
const DEFAULTS = { autoSync: true, intervalMin: 30, weekFolders: true, semesterStart: "" };
const send = msg => chrome.runtime.sendMessage(msg);

// Chrome can't open an arbitrary folder, but it can reveal a downloaded file
// in its folder. So we open the folder by revealing the latest file in it.
async function stillExists(dlId) {
  if (dlId == null) return false;
  try {
    const [it] = await chrome.downloads.search({ id: dlId });
    return !!it && it.exists !== false && it.state !== "interrupted";
  } catch { return false; }
}

async function openFolder(dlId) {
  if (await stillExists(dlId)) { chrome.downloads.show(dlId); return; }
  const { lastDl = {}, lastDlAny } = await store.get(["lastDl", "lastDlAny"]);
  for (const cand of [lastDlAny, ...Object.values(lastDl)]) {
    if (await stillExists(cand)) { chrome.downloads.show(cand); return; }
  }
  chrome.downloads.showDefaultFolder();
  $("openHint").textContent = "Nothing downloaded yet. Opened your Downloads folder instead.";
}

// Open the top-level myCourses folder. Chrome can only reveal files, so we keep
// one small note file in myCourses/ and reveal that.
const MARKER_TEXT =
  "This folder is managed by the myCourses Download Sorter extension.\n" +
  "Course files are sorted into <Course>/Week N/ subfolders.\n" +
  "You can delete this note; it comes back next time you click \"Open my course files\".\n";

async function waitComplete(id, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const [it] = await chrome.downloads.search({ id });
    if (it && it.state === "complete") return true;
    if (it && it.state === "interrupted") return false;
    await new Promise(r => setTimeout(r, 100));
  }
  return false;
}

async function openRoot() {
  const { markerId } = await store.get("markerId");
  if (await stillExists(markerId)) {
    const [it] = await chrome.downloads.search({ id: markerId });
    // Only reuse it if it really sits inside the myCourses folder
    if (it && new RegExp(`[\\\\/]${ROOT_FOLDER}[\\\\/][^\\\\/]+$`).test(it.filename)) {
      chrome.downloads.show(markerId);
      return;
    }
  }
  try {
    const id = await chrome.downloads.download({
      url: "data:text/plain;charset=utf-8," + encodeURIComponent(MARKER_TEXT),
      filename: `${ROOT_FOLDER}/About this folder.txt`,
      conflictAction: "overwrite",
      saveAs: false
    });
    await store.set({ markerId: id });
    if (await waitComplete(id)) { chrome.downloads.show(id); return; }
  } catch {}
  chrome.downloads.showDefaultFolder();
  $("openHint").textContent = "Couldn't open myCourses directly, so opened Downloads. It's in there.";
}

function when(t) {
  const d = new Date(t), today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function render() {
  const s = await store.get(["courses", "overrides", "coursesFetchedAt", "apiError", "lastDl",
    "settings", "syncOff", "lastSync", "pendingBaseline", "baselineDone", "showPast"]);
  const st = { ...DEFAULTS, ...(s.settings || {}) };
  const courses = s.courses || {};
  const overrides = s.overrides || {};
  const lastDl = s.lastDl || {};
  const syncOff = s.syncOff || {};

  // Auto-download section
  $("autoSync").checked = st.autoSync;
  $("interval").value = String(st.intervalMin);
  $("interval").disabled = !st.autoSync;
  const ls = s.lastSync;
  const status = $("syncStatus");
  if (!ls) status.textContent = st.autoSync ? "First check runs within a minute." : "";
  else if (ls.error === "loggedOut") {
    status.innerHTML = '⚠️ Logged out. <a href="https://mycourses.rit.edu" target="_blank">Log in to myCourses</a>';
  } else if (ls.error) status.textContent = `⚠️ ${ls.error}`;
  else status.textContent = `Checked ${when(ls.at)} · ${ls.newCount} new`;

  const pb = s.pendingBaseline;
  $("baseline").hidden = !(pb && !s.baselineDone);
  if (pb) $("baselineText").textContent =
    `Found ${pb.count} files across ${pb.courses} course${pb.courses === 1 ? "" : "s"}. Download them all now, or only grab new ones from here on?`;

  // Week folders
  $("weekFolders").checked = st.weekFolders;
  $("semStart").disabled = !st.weekFolders;
  $("semStart").value = st.semesterStart || "";
  const starts = {};
  for (const c of Object.values(courses)) {
    if (c.active !== false && c.start) { const d = c.start.slice(0, 10); starts[d] = (starts[d] || 0) + 1; }
  }
  const detected = Object.entries(starts).sort((a, b) => b[1] - a[1])[0];
  $("semHint").textContent = (st.semesterStart
      ? "Using your date for all courses. "
      : detected
        ? `Auto: each course's own start date (most start ${new Date(detected[0]).toLocaleDateString([], { month: "short", day: "numeric" })}). `
        : "Auto: couldn't detect a start date yet, so set one. ") +
    "Modules named \"Week 3\" etc. always win over dates.";

  // Courses
  const all = Object.keys(courses);
  const ids = all.filter(id => s.showPast || courses[id].active !== false);
  $("showPast").checked = !!s.showPast;
  $("status").textContent = s.coursesFetchedAt
    ? `${ids.length} course${ids.length === 1 ? "" : "s"} · updated ${when(s.coursesFetchedAt)}`
    : "No courses yet. Open any myCourses page.";
  $("error").textContent = s.apiError
    ? `Couldn't read course list (${s.apiError}). Using page titles instead.` : "";

  const rows = ids
    .map(id => ({ id, c: courses[id], def: folderFor(id, courses, {}) }))
    .sort((a, b) => ((b.c.active !== false) - (a.c.active !== false)) || a.def.localeCompare(b.def));

  const table = document.createElement("table");
  for (const { id, c, def } of rows) {
    const tr = table.insertRow();

    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = !syncOff[id] && c.active !== false;
    chk.disabled = c.active === false;
    chk.title = c.active === false ? "Past course: not auto-downloaded" : "Auto-download this course";
    chk.addEventListener("change", () => updateKey("syncOff", o => { if (chk.checked) delete o[id]; else o[id] = true; }));
    tr.insertCell().appendChild(chk);

    const name = tr.insertCell();
    name.className = "name";
    name.textContent = c.name || c.code || id;
    name.title = `${c.code} — ${c.name} (ID ${id})`;

    const inp = document.createElement("input");
    inp.type = "text";
    inp.placeholder = def;
    inp.value = overrides[id] || "";
    inp.addEventListener("change", () =>
      updateKey("overrides", o => { if (inp.value.trim()) o[id] = inp.value.trim(); else delete o[id]; }));
    tr.insertCell().appendChild(inp);

    const cell = tr.insertCell();
    if (lastDl[id] != null) {
      const btn = document.createElement("button");
      btn.className = "small";
      btn.textContent = "📂";
      btn.title = "Open this course's folder";
      btn.addEventListener("click", () => openFolder(lastDl[id]));
      cell.appendChild(btn);
    }
  }
  $("list").replaceChildren(table);
}

async function updateKey(key, fn) {
  const cur = (await store.get(key))[key] || {};
  fn(cur);
  await store.set({ [key]: cur });
}

async function saveSettings() {
  await updateKey("settings", o => {
    o.autoSync = $("autoSync").checked;
    o.intervalMin = Number($("interval").value);
  });
  await send({ type: "reschedule" });
}

$("openAll").addEventListener("click", openRoot);
$("autoSync").addEventListener("change", saveSettings);

async function saveWeekSettings() {
  await updateKey("settings", o => {
    o.weekFolders = $("weekFolders").checked;
    o.semesterStart = $("semStart").value || "";
  });
  await send({ type: "clearIndex" });
}
$("weekFolders").addEventListener("change", saveWeekSettings);
$("semStart").addEventListener("change", saveWeekSettings);
$("semClear").addEventListener("click", () => { $("semStart").value = ""; saveWeekSettings(); });
$("interval").addEventListener("change", saveSettings);

async function busy(btn, label, msg) {
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = label;
  try { await send(msg); } finally { btn.disabled = false; btn.textContent = old; render(); }
}
$("syncNow").addEventListener("click", () => busy($("syncNow"), "Checking…", { type: "syncNow" }));
$("dlAll").addEventListener("click", () => busy($("dlAll"), "Downloading…", { type: "baseline", mode: "all" }));
$("onlyNew").addEventListener("click", () => busy($("onlyNew"), "Saving…", { type: "baseline", mode: "new" }));

$("showPast").addEventListener("change", async () => { await store.set({ showPast: $("showPast").checked }); render(); });
$("refresh").addEventListener("click", async () => {
  await store.set({ forceRefresh: true });
  $("hint").textContent = "Reload any myCourses tab to refresh, or hit Check now.";
});

// Live-update while open (but don't redraw under someone typing)
let t;
store.onChanged.addListener(() => {
  clearTimeout(t);
  t = setTimeout(() => {
    const a = document.activeElement;
    if (a && a.tagName === "INPUT" && a.type === "text") return;
    render();
  }, 150);
});

render();
