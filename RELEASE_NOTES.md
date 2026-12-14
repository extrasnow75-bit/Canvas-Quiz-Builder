## What's new in v0.4.0

**Reads the revised Template Quiz and Canvas Extractor Tools documents**

- **Several blanks in one question.** Fill in the blank questions can have more than one blank, each with its own answers. Classic Quizzes gets a Fill In Multiple Blanks (or Multiple Dropdowns) question; New Quizzes gets a Fill in the Blank question with one blank per answer.
- **Feedback.** General, correct and incorrect feedback lines under a question, and feedback under an answer, are now sent to Canvas in both quiz types.
- **Surveys (Classic Quizzes).** A "Quiz type: Survey" or "Quiz type: Graded survey" line under the quiz title creates that kind of quiz. Survey questions don't need a correct answer. New Quizzes has no surveys, so the app explains this and asks you to choose Classic.
- **Ordering, passages and hot spots.** [ordering] blocks become ordering questions, [stimulus] blocks become a passage shown before the next question, and [hot spot] questions are listed under "To do in Canvas", because the image has to be added there.
- **More answers read correctly.** Numeric questions with several correct answers, matching questions with "Additional Distractors (optional)", and categorization questions with "Category 1:" style names.
- **Clearer mistakes.** An [ordering] or [stimulus] block with no closing line now ends at the next question with a message saying where to add it, instead of swallowing the rest of the quiz. "Quiz type: Survey" only counts above the first question. Blank and dropdown names must be letters, numbers, - or _, each used once. Feedback that runs onto a second line stays together, and "Feedback for answer c" goes to the answer written c).
- **Exact answers in New Quizzes fill in the blank.** A typed blank with one accepted answer is now marked right only on an exact match instead of allowing one typo, the same as Classic Quizzes. List any spellings you accept as extra answers.
- **Canvas Extractor Tools documents.** A quiz questions document from the extractor is split by quiz title, not by module heading. Its notes about images and equations appear under "To do in Canvas", and empty "No answer text provided." answers are left out.

**Extract quizzes from a Canvas course (step 1, Option B)**

- **Two options in step 1.** Step 1 is now "Choose the quiz questions". Option A is the Google Doc, as before. Option B extracts quizzes from a Canvas course. Both start closed; opening one closes the other, and the option you used last opens next time.
- **Extract quizzes from a Canvas course.** Search for a course, and Option B lists its quizzes, Classic and New, grouped by module, with whether each is a survey or graded survey. Tick up to 200 and choose Extract: the app extracts their questions into a new Google Doc in your My Drive, in the template layout, then reads that Doc in step 1. Nothing in Canvas changes. This is the quiz extraction from Canvas Extractor Tools, built in.
- **Second copies.** Step 4 marks the course the quizzes came from, and warns if it is ticked: uploading there makes second copies.
- **Same look as the Template Quiz.** The extracted Doc is in 11-point Arial throughout, and the survey line ("Quiz type: Survey" or "Quiz type: Graded survey") is in the red bold markup, like the other labels.
- **Classic Quiz or New Quiz.** The Doc says under each quiz title which kind of quiz it came from, in red bold. It is a note for you: the quiz type you upload as is still chosen in step 2.
- **Item banks.** Questions drawn from an item bank or question group can't all be extracted. The app says how many quizzes are affected, and the Doc marks them in red.

**Quizzes on several tabs upload together**

- **Tick the tabs.** When a Doc has tabs, step 1 lists them with ticks instead of a dropdown, with the number of quizzes and questions on each. Every tab with questions starts ticked, and step 2 lists their quizzes grouped by tab. The app remembers which tabs you ticked for each Doc.
- **No quiz twice.** A Reformatted questions tab is now made inside the tab it came from, and is listed under it. Ticking one of the pair unticks the other.
- **Fix one tab at a time.** With several tabs ticked, step 3 lists them, each with its own Fix this tab button.
- **Option B course list.** Choosing a course to extract from now works like step 4: a list grouped by term that narrows as you type.

**Bold, italics and other formatting reach Canvas**

- **Formatting kept.** Bold, italics, underline, superscript and subscript in the Doc go to Canvas in the question, the choices of multiple choice, multiple answer and ordering questions, and the feedback, in both Classic and New Quizzes. Step 2 shows them as Canvas will get them, and the Reformatted questions tab keeps them.
- **Bulleted lists in a question.** Bullets in the question text, after the question line and before the first choice, go to Canvas as a list, nested as in the Doc. Answer choices still need their letters.
- **Formatting that would give away the answer is left out.** A correct answer that is entirely bold or underlined is how the answer was marked, so Canvas gets it without that formatting. When every choice is bold, or most questions are entirely bold, italic or underlined, that is the Doc's style, and is left out too. Step 3 has one note for each.
- **Where Canvas keeps none.** Matching pairs, dropdown choices and categories go as plain text, with a note in step 3. New Quizzes also sends the text of a fill in the blank question, and the True and False choices, plain.
- **Questions that point at formatting.** Step 3 notes a question such as "What does the underlined word mean?": screen readers may not announce the underline.

**A person confirms before anything reaches Canvas**

- **Classic Quizzes first.** The first time you use the app, quizzes start as Classic Quizzes. After that, the app starts with the type you used last. The Upload to Canvas button names the type ("Upload to Canvas as Classic Quizzes").

- **"Confirm your review" before Upload to Canvas.** Upload to Canvas stays off until you tick "I checked every question, answer and point value against the original." It unticks itself, and says so, if the questions, the quizzes chosen or their quiz types change afterwards; a retry of failed courses keeps the tick. Pressing Upload to Canvas while the box is the only thing missing takes you to the box. This replaces the per-quiz sign-off in step 3, and step 3 shows "Review before upload" until the box is ticked.
- **A list of changed questions.** The top of the Reformatted questions tab lists, quiz by quiz, the questions with highlighted changes, so they can be found without seeing the colours.
- **Nothing written over new edits.** If the Doc is edited while the app or Gemini is working, nothing is written, so those edits are never undone. Choose Read again and try once more.
- **One tab for the app's changes.** Fix automatically and Gemini now both write to the Doc's "Reformatted questions" tab (yellow highlights for the app, light orange for Gemini), instead of making "Reformatted questions 2" or a separate "Revised by Gemini" tab. The original tab is never changed, and earlier versions are in File → Version history. If the tab may have been edited since the app wrote it, the app asks before replacing it.

**Help Center**

- The question types list covers the new layouts, and links to the revised Template Quiz. The revised Template Quiz is also in the Quiz reference documents folder.

**Please test in a sandbox course first.** Several blanks, feedback, surveys and New Quizzes fill in the blank have not yet been tried against a real Canvas course.
