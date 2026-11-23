# Vault Learn Page Copy and Layout Cleanup

Applied to the latest tested mobile UX baseline.

Changes:
- Removed the currently-viewing stage bar from the Learn page.
- Removed the Clinicals introductory banner containing “Learn through clinical practice” and its explanatory sentence.
- Removed the starter-catalogue disclaimer below Catalogue Management.
- Shortened the Personal Assessments subtitle to “Create and practise assessments.”
- Shortened the personal empty-state description to “Create a private assessment, add questions and track your attempts.”
- Removed the now-unused HeartPulse icon import.

No data model, localStorage keys, assessment logic, or backend configuration was changed. No npm install is required.


Runtime fix: restored the `HeartPulse` lucide-react import used by the Clinicals course cards. The cleanup had removed the import while the component remained in the page, causing a Learn-page-only ReferenceError. No localStorage keys or data logic were changed.
