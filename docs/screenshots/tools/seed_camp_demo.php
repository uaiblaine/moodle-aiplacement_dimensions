<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Seed the demo data behind the CAMP screenshots (development sites only, CLI).
 *
 * Builds an English competency framework "Blended Teaching Competency Framework" with five branches
 * and eighteen competencies, a course "Teaching with Digital Tools" and one assignment whose
 * description matches several of the competencies, so the AI suggestion drawer has something
 * realistic to classify.
 *
 * Prefix: the framework is found again by its idnumber AIDEMO-FW and the course by its idnumber
 * AIDEMO-DT; the competencies by their idnumbers inside that framework, and the assignment by its
 * name inside that course. The competency idnumbers (PE.1, TL.2, ...) are unprefixed because the
 * screenshots show them. Idempotent and additive: a second run creates nothing, and a record it
 * did not create is never changed.
 *
 * The site must also have an enabled AI provider with the generate_text action, the placement
 * enabled, core_competency enabled and the admin's AI policy accepted; this script changes none
 * of them.
 *
 * Usage, piped to the stack's PHP CLI:
 *   docker exec -i -u www-data m503-webserver-1 php < docs/screenshots/tools/seed_camp_demo.php
 *
 * @package    aiplacement_dimensions
 * @copyright  2026 Anderson Blaine
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require('/var/www/html/config.php');
require_once($CFG->libdir . '/testing/generator/lib.php');

\core\session\manager::set_user(get_admin());
$gen = new testing_data_generator();
$compgen = $gen->get_plugin_generator('core_competency');

// The framework.
$framework = $DB->get_record('competency_framework', ['idnumber' => 'AIDEMO-FW']);
if ($framework) {
    mtrace("Found framework {$framework->id}: {$framework->shortname}");
} else {
    $framework = $compgen->create_framework([
        'shortname' => 'Blended Teaching Competency Framework',
        'idnumber' => 'AIDEMO-FW',
        'description' => 'What teachers should be able to do when they plan, teach and assess with digital tools.',
        'descriptionformat' => FORMAT_HTML,
    ]);
    $framework = $DB->get_record('competency_framework', ['id' => $framework->get('id')], '*', MUST_EXIST);
    mtrace("Created framework {$framework->id}: {$framework->shortname}");
}

// Branches (root competencies) and their children, keyed by idnumber.
$tree = [
    'PE' => ['Professional engagement', [
        'PE.1' => 'Communicating with colleagues and families',
        'PE.2' => 'Collaborating with other teachers',
        'PE.3' => 'Reflecting on teaching practice',
        'PE.4' => 'Planning professional development',
    ]],
    'DR' => ['Digital resources', [
        'DR.1' => 'Selecting digital resources',
        'DR.2' => 'Creating and adapting digital resources',
        'DR.3' => 'Respecting copyright and protecting personal data',
        'DR.4' => 'Organising and sharing resources',
    ]],
    'TL' => ['Teaching and learning', [
        'TL.1' => 'Planning blended lessons',
        'TL.2' => 'Guiding learners with technology',
        'TL.3' => 'Supporting collaborative learning',
        'TL.4' => 'Fostering self-regulated learning',
    ]],
    'AS' => ['Assessment', [
        'AS.1' => 'Using formative assessment strategies',
        'AS.2' => 'Analysing evidence of learning',
        'AS.3' => 'Giving timely feedback',
    ]],
    'EL' => ['Empowering learners', [
        'EL.1' => 'Ensuring accessibility and inclusion',
        'EL.2' => 'Personalising learning',
        'EL.3' => 'Engaging learners actively',
    ]],
];

$existing = $DB->get_records('competency', ['competencyframeworkid' => $framework->id], '', 'idnumber, id');
$make = function (string $idnumber, string $name, int $parentid) use (&$existing, $compgen, $framework): int {
    if (isset($existing[$idnumber])) {
        mtrace("Found competency {$idnumber}: {$name}");
        return (int) $existing[$idnumber]->id;
    }
    $competency = $compgen->create_competency([
        'competencyframeworkid' => $framework->id,
        'shortname' => $name,
        'idnumber' => $idnumber,
        'parentid' => $parentid,
    ]);
    mtrace("Created competency {$idnumber}: {$name} ({$competency->get('id')})");
    return (int) $competency->get('id');
};
foreach ($tree as $rootid => [$rootname, $children]) {
    $parent = $make($rootid, $rootname, 0);
    foreach ($children as $idnumber => $name) {
        $make($idnumber, $name, $parent);
    }
}

// The course.
$course = $DB->get_record('course', ['idnumber' => 'AIDEMO-DT']);
if ($course) {
    mtrace("Found course {$course->id}: {$course->fullname}");
} else {
    $course = $gen->create_course([
        'fullname' => 'Teaching with Digital Tools',
        'shortname' => 'TWDT-101',
        'idnumber' => 'AIDEMO-DT',
        'summary' => 'A short course for teachers who plan, deliver and assess lessons with digital tools.',
    ]);
    mtrace("Created course {$course->id}: {$course->fullname}");
}

// The assignment, found by name inside the course.
$assignname = 'Design a blended lesson';
$assign = $DB->get_record('assign', ['course' => $course->id, 'name' => $assignname]);
if ($assign) {
    $cm = get_coursemodule_from_instance('assign', $assign->id, $course->id, false, MUST_EXIST);
    mtrace("Found assignment {$assign->id} (cmid {$cm->id}): {$assignname}");
} else {
    $intro = '<p>Plan one 90-minute lesson that combines classroom activities with an online component for '
        . 'your own subject and age group.</p>'
        . '<p>Your plan should explain how the online activities help learners work together on a shared task, '
        . 'how you will check understanding during the lesson with a short formative quiz and give each learner '
        . 'feedback straight away, and how you will adapt the materials for learners who use a screen reader '
        . 'or need extra time.</p>'
        . '<p>Submit the lesson plan together with the slides or worksheets you created.</p>';
    $assign = $gen->create_module('assign', [
        'course' => $course->id,
        'name' => $assignname,
        'intro' => $intro,
        'introformat' => FORMAT_HTML,
    ]);
    mtrace("Created assignment {$assign->id} (cmid {$assign->cmid}): {$assignname}");
}

mtrace('Done.');
