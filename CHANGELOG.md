# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

Version 2026122401.

### Added

- The first press of "Suggest competencies with AI" shows core's AI usage policy to a user who has
  not accepted it. Before, the request was refused with a message asking for an acceptance that a
  site with only this placement enabled offered nowhere.
- The drawer shows that a request is running: the pressed button waits with a spinner and refuses a
  second press, and progress and results are written to a status region screen readers announce. Two
  clicks used to be two paid provider requests.
- Under the suggestions, a line says that adding links the competencies to the course at once.
- An empty state when there is no framework to choose, instead of a Suggest button that ended in a
  technical error.

### Fixed

- "Add selected" with nothing ticked asks for at least one competency and keeps the list. It replaced the
  suggestions with an empty result, and getting them back took another paid request.
- The keyboard focus follows the drawer: it goes to the heading of each step and back to the button
  on close. The button tells whether the drawer is open.
- A late answer no longer replaces the pickers after the drawer was opened again, closed, or changed
  to another framework.
- Hidden frameworks are no longer offered, and the service refuses them: core lets none of their
  competencies be added to a course.
- An empty description is refused, in the drawer and in the service, before a provider request is
  spent on it.
- A competency ID number or a provider message with a less-than sign no longer fails the whole
  answer.
- Competency names go through the site's text filters, so a multilingual name is shown and sent to
  the model in the current language only. They are plain text too on a site that turned off "Remove
  HTML tags from all activity names".
- A null parameter of the web service is an invalid parameter error, not a PHP TypeError.
- README: it said nothing is written to the course until the activity form is saved, and that the
  policy must be accepted for the button to appear.
- After "Add selected", the "Course competencies" field now shows the added competencies as
  chips, as the notice says. They were selected in the form and saved, but the field went on
  showing its old selection (often "No selection") until the page was reloaded. Applying also
  marks the form as changed, so leaving the page before saving now warns.

### Changed

- The notices of the suggestion drawer (competencies not sent, answers not matched, and root competencies not
  listed) are now built by the module from the response's numbers and printed escaped once, not handed to the
  `{{#str}}` helper (D200, K41). No visible change; a new test scans every template for a string helper that takes
  a variable, and another renders each notice.
- Release zips and GitHub downloads now carry `lang/pt_br`, with every other language in the
  repository: many sites install straight from GitHub. The package for the Moodle plugins
  directory stays English-only and is built apart.

## [v0.1.2] - Unreleased

### Fixed

- README: it now says what reaches the AI provider (the instruction text, the activity
  description as typed, HTML included, cut to 20,000 characters, and at most 200 candidate
  competency short names; no ids, idnumbers or profile data) and what is stored (no tables of
  the plugin's own; core_ai's request log, and how a data request and a deletion treat it). It
  also lists every capability the request checks, the placement's two core settings, and
  explains that a missing provider fails inside core_ai rather than in the web service.
- The privacy metadata string said the AI provider records the request; core_ai does. It now
  also names the competency short names that are sent.

### Added

- A `LICENSE` file beside `COPYING.txt`, as the plugins directory requires a licence file in
  the package.
- `tests/marketplace_readiness_test.php`, the fleet's file-reading check of the plugins
  directory guidelines, and tests that pin the README's statements on what is sent to the
  provider to the code; `mutations/gates.conf` holds each guard.
- README "Settings", "Capabilities", "What is sent to the AI provider", "Data stored" and
  "Translations" sections.

### Changed

- `lang/pt_br` stays in the repository but leaves the release package: the plugins directory
  accepts only English strings in a package, and translations reach sites through AMOS.
- `local_dimensions` now has one branch per Moodle version, numbered in that version's
  namespace (5.1 `20251006XX`, 5.2 `20260420XX`, 5.3 `20261005XX`), below its old date-numbered
  releases. The declared dependency moves from `2026072700` to `2025100600`, the first 5.1
  release, which every branch meets and which has both web services this placement calls.
- CI: one job per supported Moodle version, each installing `local_dimensions` from the branch
  for that version; a 5.3 job (the full PHP x DB matrix) is added, so the top of the declared
  range is tested.

## [v0.1.1] - 2026-07-31

### Fixed

- Corrected the declared `local_dimensions` dependency from `2026072801` (a version
  that was never released) to `2026072700` (current main). The scaffold anticipated a
  future release; both web services this placement consumes
  (`local_dimensions_browse_structure`, `local_dimensions_link_competency_course`)
  already ship in `2026072700`. The stale requirement blocked Moodle site
  installation whenever both plugins were present.

## [v0.1] - 2026-07-29

### Added

- Initial release: AI-assisted competency suggestions on the activity edit form,
  delegating linking and browsing to `local_dimensions` web services.
