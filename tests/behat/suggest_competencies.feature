@core_ai @aiplacement @aiplacement_dimensions
Feature: AI competency suggestions are offered only when they are allowed, and only the user adds them
  In order to keep AI use under site control and to change only what the user chooses
  As a teacher
  I need the suggestion button to appear only when every gate allows it, a chosen suggestion to
  be linked to the course when I add it, and to the activity only when I save its form

  # A stubbed \core_ai\manager set through \core\di::set() cannot reach the site process the
  # browser talks to, which is not the Behat process. The @javascript scenarios that need an
  # answer replace the suggestion service in the browser instead (see
  # tests/behat/behat_aiplacement_dimensions.php): the module, its templates and the web
  # services of core and local_dimensions are the real ones. What the service itself answers is
  # covered by tests/external/suggest_competencies_test.php, and a real provider by neither.

  Background:
    Given the following "courses" exist:
      | fullname | shortname | category |
      | Course 1 | C1        | 0        |
    And the following "users" exist:
      | username | firstname | lastname | email             |
      | teacher1 | Teacher   | One      | teacher1@test.com |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | C1     | editingteacher |
    And the following "activities" exist:
      | activity | name       | course | idnumber |
      | assign   | Assignment | C1     | assign1  |
    # Both of the rows below are the baseline every scenario in this feature is measured
    # against, mirroring core's own Background for the same kind of gate (ai/placement/
    # courseassist/tests/behat/course_assist_features.feature:29-33): a provider, so
    # get_providers_for_actions() is non-empty, and the placement's own admin toggle turned on.
    # Without both, lib.php's gate (aiplacement_dimensions_coursemodule_definition_after_data())
    # returns before the button is ever drawn, and every "should not exist" scenario below would
    # pass regardless of whether the gate it claims to test was reached at all.
    And the following "core_ai > ai providers" exist:
      | provider          | name            | enabled | apikey | orgid |
      | aiprovider_openai | OpenAI API test | 1       | 123    | abc   |
    And the following config values are set as admin:
      | enabled | 1 | aiplacement_dimensions |

  Scenario: The button is present when every gate allows it
    # The positive case every negative scenario below is a single deviation from: nothing here
    # overrides the Background, so every gate (provider present, placement enabled, capability,
    # course and activity AI toggles) is left open.
    When I log in as "teacher1"
    And I am on the "Assignment" "assign activity editing" page
    Then "Suggest competencies with AI" "button" should exist

  Scenario: The button is absent when the placement is disabled
    # This asserts the standard aiplacement on/off toggle (\core\plugininfo\aiplacement::
    # is_plugin_enabled(), config key "enabled") is honoured, mirroring core's own coverage of
    # the same gate for its placement (ai/placement/courseassist/tests/behat/
    # course_assist_features.feature:53, "AI features are not available if placement is not
    # enabled"). lib.php checks this explicitly, immediately before its is_action_enabled()
    # check (aiplacement_dimensions_coursemodule_definition_after_data()). The single deviation
    # from the positive scenario above is the override below; the Background's provider is
    # otherwise untouched.
    Given the following config values are set as admin:
      | enabled | 0 | aiplacement_dimensions |
    When I log in as "teacher1"
    And I am on the "Assignment" "assign activity editing" page
    Then "Suggest competencies with AI" "button" should not exist

  Scenario: The button is absent for a role that is prohibited
    # The single deviation from the positive scenario is the permission override below; the
    # Background's provider and enabled placement are otherwise untouched.
    Given the following "permission overrides" exist:
      | capability                     | permission | role           | contextlevel | reference |
      | aiplacement/dimensions:suggest | Prohibit   | editingteacher | Course       | C1        |
    When I log in as "teacher1"
    And I am on the "Assignment" "assign activity editing" page
    Then "Suggest competencies with AI" "button" should not exist

  Scenario: The button is absent when AI tools are disabled at course level
    # The single deviation from the positive scenario is turning off the course-level AI
    # toggle; the Background's provider and enabled placement are otherwise untouched.
    # The "Allow AI tools for this course" field is only rendered by course/edit_form.php
    # when aiplacement_courseassist or aiplacement_editor is enabled -- that gate does not
    # check any other placement, including this one. Enabling courseassist here is only
    # what makes the field reachable in the UI; the value it writes, course->enableaitools,
    # is what core_ai\manager::is_action_enabled_in_context() reads for every placement,
    # so it is genuinely this plugin's own gate being exercised below.
    Given the following config values are set as admin:
      | enabled | 1 | aiplacement_courseassist |
    And I log in as "teacher1"
    And I am on the "Course 1" "course editing" page
    When I set the following fields to these values:
      | Allow AI tools for this course | No |
    And I press "Save and display"
    And I am on the "Assignment" "assign activity editing" page
    Then "Suggest competencies with AI" "button" should not exist

  Scenario: The button is absent on a not-yet-created activity when the placement is disabled
    # lib.php resolves a course context for an activity that has no cmid yet
    # (see aiplacement_dimensions_coursemodule_definition_after_data()). This proves the same
    # gates that hide the button on an existing activity's edit page also hide it on the
    # add-activity page, where every capability and is_action_enabled_in_context() check runs
    # against a course context instead of a module context — including the plugin-enabled gate
    # asserted by the negative scenario above. The single deviation from the positive scenario
    # is the same "enabled | 0" override, applied on the add-activity path instead.
    Given the following config values are set as admin:
      | enabled | 0 | aiplacement_dimensions |
    When I log in as "teacher1"
    And I am on "Course 1" course homepage with editing mode on
    And I add a "page" activity to course "Course 1" section "1"
    Then "Suggest competencies with AI" "button" should not exist

  @javascript
  Scenario: The AI usage policy is accepted where the suggestions are asked for
    # Only this placement is enabled, so nothing else on the site offers the policy.
    Given the following "core_competency > frameworks" exist:
      | shortname | idnumber |
      | Framework | fw1      |
    When I log in as "teacher1"
    And I am on the "Assignment" "assign activity editing" page
    And I expand all fieldsets
    And I press "Suggest competencies with AI"
    And I click on "Decline" "button" in the "AI usage policy" "dialogue"
    Then "#aiplacement-dimensions-framework" "css_element" should not exist
    And I press "Suggest competencies with AI"
    And I click on "Accept and continue" "button" in the "AI usage policy" "dialogue"
    And "#aiplacement-dimensions-framework" "css_element" should exist
    # The acceptance is recorded: the policy is not asked for again.
    And I reload the page
    And I expand all fieldsets
    And I press "Suggest competencies with AI"
    And "#aiplacement-dimensions-framework" "css_element" should exist
    And "AI usage policy" "dialogue" should not exist

  @javascript
  Scenario: The picker renders the visible frameworks and their branch competencies
    # Opening the drawer calls only core_competency_list_competency_frameworks and
    # local_dimensions_browse_structure, which need no provider. The provider and the placement
    # toggle come from the Background.
    Given the following "core_competency > frameworks" exist:
      | shortname    | idnumber | visible |
      | Framework    | fw1      | 1       |
      | Last year    | fw0      | 0       |
    And the following "core_competency > competencies" exist:
      | shortname | idnumber | competencyframework |
      | Root      | root1    | fw1                 |
    When I log in as "teacher1"
    And I am on the "Assignment" "assign activity editing" page
    # The button is inserted into the "Competencies" fieldset (see lib.php), which the mod
    # form renders collapsed by default -- the same reason tool_lp's own course_competencies
    # behat coverage has to expand it before it can set the "Course competencies" field.
    And I expand all fieldsets
    And I press "Suggest competencies with AI"
    And I click on "Accept and continue" "button" in the "AI usage policy" "dialogue"
    Then "#aiplacement-dimensions-framework" "css_element" should exist
    And I should see "Framework" in the "#aiplacement-dimensions-framework" "css_element"
    And I should not see "Last year" in the "#aiplacement-dimensions-framework" "css_element"
    And "[data-region='branch']" "css_element" should exist
    And I should see "Root" in the ".aiplacement-dimensions-pickers" "css_element"

  @javascript
  Scenario: With only a hidden framework there is nothing to ask about
    Given the following "core_competency > frameworks" exist:
      | shortname | idnumber | visible |
      | Last year | fw0      | 0       |
    When I log in as "teacher1"
    And I am on the "Assignment" "assign activity editing" page
    And I expand all fieldsets
    And I press "Suggest competencies with AI"
    And I click on "Accept and continue" "button" in the "AI usage policy" "dialogue"
    Then I should see "There is no competency framework you can use here."
    And "[data-action='aiplacement-dimensions-run']" "css_element" should not exist

  @javascript
  Scenario: Suggestions are asked for once, added by the user, and the focus follows each step
    Given the following "core_competency > frameworks" exist:
      | shortname | idnumber |
      | Framework | fw1      |
    And the following "core_competency > competencies" exist:
      | shortname | idnumber | competencyframework |
      | Root      | root1    | fw1                 |
    # TinyMCE writes to its text area on blur, which a step that sets its content does not cause.
    And the following "user preferences" exist:
      | user     | preference | value    |
      | teacher1 | htmleditor | textarea |
    When I log in as "teacher1"
    And I am on the "Assignment" "assign activity editing" page
    And I expand all fieldsets
    And the AI suggestion service holds its answers
    And I press "Suggest competencies with AI"
    And I click on "Accept and continue" "button" in the "AI usage policy" "dialogue"
    Then I should see "Choose what to compare the activity with"
    And "button[aria-expanded='true'][aria-controls='aiplacement-dimensions-drawer']" "css_element" should exist
    And the focused element is "[data-region='aiplacement-dimensions-heading']" "css_element"
    # With no description nothing is sent.
    And I set the field "Description" to ""
    And I click on "[data-action='aiplacement-dimensions-run']" "css_element"
    And I should see "Write the activity description first."
    And the AI suggestion service should have received 0 requests
    # A waiting button keeps the focus and refuses to be pressed again.
    And I set the field "Description" to "Cells and their parts"
    And I click on "[data-action='aiplacement-dimensions-run']" "css_element"
    And "[data-action='aiplacement-dimensions-run'][aria-disabled='true'] .spinner-border" "css_element" should exist
    And the focused element is "[data-action='aiplacement-dimensions-run']" "css_element"
    And I press the enter key
    And the AI suggestion service should have received 1 request
    # An answer that arrives after the pickers were opened again is dropped.
    And I press "Suggest competencies with AI"
    And "[data-action='aiplacement-dimensions-run']:not([aria-disabled])" "css_element" should exist
    And the AI suggestion service answers request 1 with the competency "Root"
    And I click on "[data-action='aiplacement-dimensions-run']" "css_element"
    And the AI suggestion service should have received 2 requests
    And I should not see "Suggested competencies"
    And the AI suggestion service answers request 2 with the competency "Root"
    And I should see "Suggested competencies"
    And the focused element is "[data-region='aiplacement-dimensions-heading']" "css_element"
    # With nothing ticked the list stays, and nothing is added.
    And I click on "input[data-region='aiplacement-dimensions-pick']" "css_element"
    And I press "Add selected"
    And I should see "Tick at least one competency to add."
    And I should see "Suggested competencies"
    And the focused element is "Add selected" "button"
    And I click on "input[data-region='aiplacement-dimensions-pick']" "css_element"
    And I press "Add selected"
    And I should see "Added to the course and selected below."
    And the focused element is "[data-region='aiplacement-dimensions-heading']" "css_element"
    And I click on "[data-action='aiplacement-dimensions-close']" "css_element"
    And the focused element is "Suggest competencies with AI" "button"
