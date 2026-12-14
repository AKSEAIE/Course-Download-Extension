# myCourses Download Sorter
 
A Chrome extension for **RIT myCourses** (D2L Brightspace) that keeps your course files organized automatically.
 
- 📁 **Sorts downloads by course.** Anything you download from myCourses goes into its own course folder instead of piling up in Downloads.
- 🗓️ **Sorts by week.** Inside each course, files are grouped into `Week 1`, `Week 2`, and so on.
- ⬇️ **Auto-downloads new files.** Checks your current courses every 30 minutes and grabs anything new your professors post.
- 🔔 **Notifies you** when new files arrive.
 
```
Downloads/
└── myCourses/
    ├── BIOG-140/
    │   ├── Week 1/
    │   │   └── Syllabus.pdf
    │   └── Week 3/
    │       └── Lab 2 Handout.pdf
    └── SOCI-301/
        └── Week 6/
            └── Reading B.pdf
```
 
> Not affiliated with or endorsed by RIT or D2L.
 
---
 
## Install
 
1. Go to [**Releases**](../../releases) and download the latest `mycourses-sorter.zip`.
2. Unzip it somewhere you'll keep it (don't delete the folder afterwards, Chrome runs the extension from it).
3. Open Chrome and go to `chrome://extensions`.
4. Turn on **Developer mode** (top right).
5. Click **Load unpacked** and select the unzipped `mycourses-sorter` folder.
6. Pin the extension: click the puzzle icon 🧩 in the toolbar → pin **myCourses Download Sorter**.
7. Open [myCourses](https://mycourses.rit.edu) and log in. The extension picks up your course list automatically.
 
**First check:** the extension finds the files already in your courses and asks what to do:
- **Download all** grabs everything now.
- **Only new from now on** skips what's already there and only downloads future uploads.
 
> **Tip:** if Chrome is set to *"Ask where to save each file"* (Settings → Downloads), turn it off, or you'll get a save window for every file.
 
---
 
## Using it
 
Click the extension icon to open the popup:
 
| Option | What it does |
|---|---|
| **📂 Open my course files** | Opens the main `myCourses` folder |
| **📂** next to a course | Opens that course's folder |
| **Auto-download** | Turn automatic downloads on/off, and choose how often to check (15 min to 3 hours) |
| **Check now** | Checks for new files immediately |
| **Week folders** | Turn week subfolders on/off |
| **Week 1 starts** | Set the first day of classes. Leave empty to use each course's start date from myCourses |
| **Course tickboxes** | Choose which courses get auto-downloaded |
| **Folder name boxes** | Rename a course's folder (e.g. `Bio` instead of `BIOG-140`) |
 
### How weeks are worked out
 
1. If the professor's Content module is named like **"Week 3"** or **"Wk 3"**, the file goes in `Week 3`.
2. Otherwise, the week is counted from the semester start using the file's release date (or upload date). Weeks run Monday to Sunday. Files posted before classes start go in `Week 0`.
3. If a professor updates a file later, the new version stays in the same week folder.
 
> Date-based week numbers keep counting through breaks (e.g. spring break), so they can drift from what your professor calls the week. Module names always win.
 
---
 
## Good to know
 
- **Only works while Chrome is open.** It catches up on the next check when you reopen Chrome.
- **You need to be logged in to myCourses.** When your session expires you'll get one notification. Log in again and it resumes on its own.
- **Only files in Content are auto-downloaded.** Links, videos, assignment attachments and announcements are skipped. (Anything you download yourself is still sorted.)
- **Files stay in your Downloads folder.** Chrome extensions can only save inside Downloads. You can change Chrome's download location in Settings → Downloads if you want everything somewhere else.
- **Already-downloaded files aren't moved.** Only new downloads get sorted.
- There's a small `About this folder.txt` note inside `myCourses/`. The extension uses it to open the folder for you, so it comes back if you delete it.
 
---
 
## Privacy
 
- Everything runs **locally in your browser**.
- The extension only talks to `mycourses.rit.edu`, using your existing login.
- It never sees or stores your password, and sends **nothing** to any other server.
- Settings and your course list are saved in Chrome's local extension storage.
 
---
 
## Updating
 
1. Download the new zip from [Releases](../../releases).
2. Replace the old folder's contents with the new files.
3. Go to `chrome://extensions` and click the **↻ reload** icon on the extension.
 
Your settings and course list are kept.
 
---
 
## Troubleshooting
 
| Problem | Fix |
|---|---|
| Files land in `Unsorted` | Open the course page in myCourses once, then download again |
| Popup says **"Logged out"** | Open myCourses, log in (approve Duo), then click **Check now** |
| Red **"Couldn't read course list"** message | Reload a myCourses tab. Folder names will fall back to page titles |
| Wrong week numbers | Set **Week 1 starts** to the first day of classes |
| A save window pops up for every file | Turn off *"Ask where to save each file"* in Chrome's download settings |
 
---
 
## Files
 
| File | Purpose |
|---|---|
| `manifest.json` | Extension config and permissions |
| `background.js` | Sorts downloads, runs auto-download checks |
| `content.js` | Runs on myCourses pages to learn your course list |
| `common.js` | Shared helpers (course IDs, folder names, week logic, API calls) |
| `popup.html` / `popup.js` | The settings popup |
 
---
