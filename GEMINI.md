

# Vault â€” AI Development Instructions



## 1. Product identity



Vault is a flexible academic learning environment, not simply an examination app.



Its guiding philosophy is **"the Android of Learning"**: provide students with useful tools and freedom to organise their own learning experience. Do not impose unnecessary workflows or assume every student studies in the same way.



Vault supports two academic stages:

- Preclinicals

- Clinicals



## 2. Development principles



- Preserve working functionality unless a change is explicitly required.

- Prefer small, focused, testable changes over unnecessary rewrites.

- Prioritise usability, especially on mobile devices.

- Keep the application lightweight. Avoid unnecessary dependencies and large uploads.

- Explain technical decisions in beginner-friendly language.

- Do not introduce paid services or recurring costs without explicit approval.

- Do not deploy, publish, or modify production systems without explicit approval.



## 3. Understand before changing



The current application is a local-first prototype.



Its existing features include:

- Preclinicals and Clinicals academic structure.

- Clinicals course catalogue preview.

- Local calendar and reminders.

- Local study group and activity creation.

- Personal assessment creation and practice.

- MCQ and other assessment workflows.

- Practical stations and image-identification workflows.



Important existing limitations:

- Data is primarily stored in browser localStorage.

- There is no completed authenticated multi-user backend.

- Cross-device synchronisation is not implemented.

- Share-link access is not enforced.

- Personal notes, flashcards, question-bank organisation, analytics and resource management remain future work.

- Case-Based Questions are not currently included.



**Never describe a planned feature as already implemented.**



Before making changes, inspect the relevant source files and existing implementation notes. Establish what exists, what works, and what is missing.



## 4. Data protection



- Do not casually change existing localStorage keys or data structures.

- Do not clear, reset, overwrite or migrate existing user data without explicit approval.

- Preserve compatibility with existing group and personal assessment records.

- Treat data migration and backend integration as separate, carefully planned tasks.

- Never expose secrets, API keys or environment variables.

- Do not commit `.env` files or credentials.



## 5. Backend direction



Supabase is the preferred backend direction, but its integration must be verified from the actual codebase.



Do not assume Supabase is installed, configured or connected merely because it is planned.



Any proposed backend architecture must consider:

- Authentication and user ownership.

- Personal learning data.

- Study groups and group membership.

- Access control and permissions.

- Cross-device synchronisation.

- Data security and recovery.

- Free-tier constraints and the target of approximately 100 students.



Do not implement backend changes until the current architecture and migration approach have been reviewed.



## 6. Working procedure



For every task:



1. Restate the requested outcome.

2. Inspect the relevant existing implementation.

3. Identify potential regressions and affected files.

4. Explain the proposed changes before substantial modifications.

5. Make only the changes required.

6. Run appropriate checks and report their actual results.

7. Summarise changed files, remaining issues and any manual testing needed.



If requirements are unclear, ask before making assumptions.



## 7. Git discipline



- Check Git status before making changes.

- Never discard or overwrite uncommitted user work.

- Make focused changes that can be reviewed and reverted.

- Do not run destructive Git commands without explicit permission.

- Do not commit changes unless asked.



## 8. Current instruction



Begin with a **read-only audit** of the existing project.



Do not modify, create, delete, rename or format any project files.



Report:

- Project structure and technology stack.

- Features actually implemented.

- Current data storage and state-management approach.

- Whether Supabase is present and connected.

- Important existing data structures and localStorage keys.

- Build and lint status, if safely verifiable.

- Bugs, architectural risks and incomplete areas.

- Recommended next development milestone.



Clearly separate verified facts from assumptions and recommendations.




