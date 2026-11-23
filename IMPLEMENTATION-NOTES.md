# Practical / Steeplechase / Image Identification – validation and optional checklist fix

This patch updates the local-first assessment authoring experience.

## Changes
- Practical station performance checklists are optional. Authors may remove all checklist rows or leave them blank and save a station without checklist criteria.
- When a practical station has checklist criteria, the learner can self-check them during local practice as before.
- When a practical station has no checklist criteria, the learner gets a simple “I completed this station” checkbox. This remains a local self-assessment, not examiner marking.
- Missing question details now display a prominent red “Action needed” validation notice. The question field is highlighted when the question prompt is missing.
- Attempting to publish an assessment with no saved questions now displays a clear red warning explaining that an uploaded image is part of a question and does not create a question by itself.
- Existing question and attempt storage keys are unchanged. No browser storage reset or dependency installation is required.

## Notes
- An image-identification item still requires a question prompt, an uploaded image, and an accepted identification.
- A practical item still requires a question prompt / station task. Checklist criteria are optional.
- This is still a local prototype; no server-side marking or multi-user delivery is added.
