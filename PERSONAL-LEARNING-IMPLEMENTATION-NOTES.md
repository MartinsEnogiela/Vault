# Personal Learning Foundation — local prototype patch

## Purpose
Adds an independent personal assessment workspace to Learn. Students can create, author, publish, practise and review their own assessments without creating or joining a study group.

## Implementation
- Personal assessments are stored in the existing local activity collection using `ownerType: 'personal'` and the reserved `groupId: '__personal__'`. Existing group activity records are unchanged.
- Personal questions and attempts use the same question editor, question storage, assessment publishing, practice engine, scoring and attempt-review flows as group assessments.
- Personal assessments are displayed separately from group activities and are labelled Private.
- Personal assessment creation hides group access controls; it does not create share codes or grant group access.
- A personal Study event is added to the existing local calendar.
- No data reset, dependency installation, backend, account sync or deployment is included.

## Important limitations
- Data remains in this browser's local storage. It is not synced across devices or backed up to a server.
- This milestone covers personal assessment creation and practice only; personal notes, flashcards, question-bank organisation, progress analytics and resource management remain future work.
- Case-Based Questions are not included in this patch.
