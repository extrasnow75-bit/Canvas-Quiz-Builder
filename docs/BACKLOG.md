# Backlog

Changes agreed but not started. Each waits for the result of testing v0.1.0 in the Canvas sandbox.

## 1. Upload a Word document (no Google sign-in needed)

**Why:** some people have trouble signing in to Google in these apps. Uploading a .docx gives
them another way in. It also covers people who can't sign in: they can open a Google Doc and
choose File → Download → Microsoft Word (.docx).

**What changes:**
- Google sign-in becomes optional. Only the Canvas token is needed to start.
- Step 1 gets a third choice, **Upload a Word document**, beside the Drive picker and the link box.
- The .docx is read into the same lines the app already uses (bold, highlight, headings, numbered
  lists), so quiz splitting, the automatic fixes, Gemini, the checks and Canvas creation are unchanged.
- Fixes can't go in a new tab without Google, so **Fix automatically** saves a new Word file next to
  the original. It has the time stamp, notes and highlighted changes at the top, and the original is
  not changed. Gemini's version is a second Word file in the same way.
- Review stays the same: check the new file in Word, then upload it to build the quizzes.
- Help Center: when to use Google Docs and when to use Word.

**Decided against:** pasting a Google Doc link shared as "Anyone with the link" without signing in.
It works technically, but it means the quiz and its answer key have to be readable by anyone with
the link. Downloading a .docx does the same job without that risk.

## 2. Say "Classic Quiz" or "New Quiz" in the extracted Doc

**Why:** the Doc that step 1 Option B writes doesn't say which kind of quiz each one came from.

**What changes:**
- A line under each quiz title (after the module name) reading **Classic Quiz** or **New Quiz**,
  with no "From:" in front. Red, bold, 11-point Arial, like the feedback labels.
- It is for information only. The app skips it when it reads the Doc, and it is not a
  "Quiz type:" line, which the app reads as a survey setting.
- Tests, and the Help Center or README wherever they describe the extracted layout.

**When:** the next test build.

## 3. Mac install video on the GitHub release page

**Why:** people installing on a Mac hit warnings the video walks them through.

**What changes:**
- In the release notes that `.github/workflows/release.yml` writes, a clickable picture under
  "Installing on Mac" that opens the video:
  https://boisestate.hosted.panopto.com/Panopto/Pages/Viewer.aspx?id=94d8cad5-1963-44fb-a66d-b507015e0d6e
  (anyone with the link can watch it).
- A picture, not a player, because GitHub release pages remove embedded videos. Same layout as
  the Rubric Creator's release page: `docs/` holds the picture, the notes link to it on `main`,
  and a line underneath says it opens on Panopto without signing in.
- A "Watch the walkthrough" section too, with a placeholder picture ("Walkthrough video coming
  soon") that isn't a link yet. Swap in the real picture and link when the video exists.
- Show both pictures to the user before they go in.

**When:** the next public release.

## 4. Start new quizzes as Classic

**Why (colleague):** "I forgot to select Classic and my quiz deployed as a New Quiz." The app
starts on New Quizzes the first time it is used.

**What changes:**
- First-time default becomes **Classic**. The app still remembers the last type used after that.
- The confirm-your-review line and the Upload button name the type, e.g. "Create 2 Classic
  quizzes", so the choice is in view at the moment of uploading.

**When:** the next test build.

## 5. Bulleted and numbered lists inside a question

**Why (colleague):** keep bullets, not just bold and italics. (Bold, italics, underline,
superscript and subscript are already in the test build.)

**What changes:**
- A list inside the question text becomes a real list in Canvas, in both quiz types.
- The hard part: answer choices are often typed as a list too, so the app has to tell a list in
  the question from the choices. Lists right after the question line and before the first
  `a)` choice would count as part of the question.
- Step 2 preview shows the list; tests for lists that are and aren't choices.

**When:** after the formatting test results.
