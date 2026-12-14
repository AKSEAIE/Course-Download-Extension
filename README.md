# myCourses Download Sorter
 
A Chrome extension for RIT myCourses that keeps your course files organized.
 
- Files you download from myCourses go into a folder for that course
- Inside each course, files are split into week folders
- New files your professors post get downloaded automatically
- You get a notification when new files come in
 
Example:
 
```
Downloads/
  myCourses/
    BIOG-140/
      Week 1/
        Syllabus.pdf
      Week 3/
        Lab 2 Handout.pdf
    SOCI-301/
      Week 6/
        Reading B.pdf
```
 
Not affiliated with RIT or D2L.
 
## Install
 
1. Download the latest zip from the Releases page
2. Unzip it somewhere you'll keep it. Chrome runs the extension from that folder, so don't delete it
3. Open Chrome and go to `chrome://extensions`
4. Turn on Developer mode (top right)
5. Click Load unpacked and select the unzipped folder
6. Pin it from the puzzle icon in the toolbar so it's easy to reach
7. Open myCourses and log in. The extension picks up your courses from there
 
The first time it checks, it'll find the files already posted in your courses and ask you to choose:
 
- Download all: grabs everything now
- Only new from now on: skips what's already there and only downloads future uploads
 
If Chrome is set to ask where to save each file, turn that off in Settings > Downloads, otherwise you'll get a save window for every file.
 
## Settings
 
Click the extension icon to open the popup.
 
- Open my course files: opens the main myCourses folder
- Folder button next to a course: opens that course's folder
- Auto-download: turn it on or off and choose how often it checks (15 min to 3 hours)
- Check now: checks for new files right away
- Week folders: turn week subfolders on or off
- Week 1 starts: the first day of classes. Leave it empty to use each course's start date from myCourses
- Course checkboxes: pick which courses get auto-downloaded
- Course name boxes: rename a course's folder, for example `Bio` instead of `BIOG-140`
 
## How weeks are decided
 
- If the professor named the module something like "Week 3" or "Wk 3", the file goes in Week 3
- Otherwise it counts weeks from the semester start, using the date the file was released or uploaded. Weeks run Monday to Sunday
- Files posted before classes start go in Week 0
- If a professor updates a file later, the new version stays in the same week folder
- Date-based weeks keep counting through breaks like spring break, so they can end up a week or two ahead of what the professor calls it. Module names always take priority
 
## Limitations
 
- Only runs while Chrome is open. It catches up on the next check after you reopen it
- You need to be logged in to myCourses. When your session expires you'll get one notification, and it picks back up once you log in again
- Only files in Content get auto-downloaded. Links, videos, assignment attachments and announcements are skipped. Anything you download yourself still gets sorted
- Files are saved inside your Downloads folder, since Chrome extensions can't save anywhere else. You can change Chrome's download location if you want them somewhere else
- Files you downloaded before installing aren't moved
- There's a small `About this folder.txt` file in the myCourses folder. The extension uses it to open the folder, so it'll come back if you delete it
 
## Privacy
 
- Everything runs locally in your browser
- It only connects to mycourses.rit.edu, using the login you already have
- It never sees your password and doesn't send anything anywhere else
- Settings and your course list are stored in Chrome's local storage
 
## Updating
 
1. Download the new zip from Releases
2. Replace the files in your old folder with the new ones
3. Go to `chrome://extensions` and click reload on the extension
 
Your settings are kept.
 
## Troubleshooting
 
- Files ending up in Unsorted: open the course page in myCourses once, then download again
- Popup says logged out: open myCourses, log in, then click Check now
- "Couldn't read course list" error: reload a myCourses tab. Folder names will fall back to page titles
- Week numbers are off: set Week 1 starts to the actual first day of classes
- A save window pops up for every file: turn off "Ask where to save each file" in Chrome's download settings
 
## Files
 
- `manifest.json`: extension config and permissions
- `background.js`: sorts downloads and runs the auto-download checks
- `content.js`: runs on myCourses pages to get your course list
- `common.js`: shared code for course IDs, folder names, weeks and API calls
- `popup.html`, `popup.js`: the settings popup
 
