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

// NOTE: no MOODLE_INTERNAL test here, this file may be required by behat before including /config.php.

require_once(__DIR__ . '/../../../../../lib/behat/behat_base.php');

/**
 * Step definitions for the aiplacement_dimensions features.
 *
 * A stubbed \core_ai\manager cannot reach the site process a browser talks to, so these steps
 * answer the suggestion request in the browser: the module, the templates and every other web
 * service are the real ones, and only the service that would call the provider is replaced.
 *
 * @package    aiplacement_dimensions
 * @category   test
 * @copyright  2026 Anderson Blaine
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class behat_aiplacement_dimensions extends behat_base {
    /**
     * Holds every suggestion request of the current page until a step answers it.
     *
     * @Given the AI suggestion service holds its answers
     * @return void
     */
    public function the_ai_suggestion_service_holds_its_answers(): void {
        $this->execute_script(<<<'JS'
            (function() {
                const ajax = require('core/ajax');
                const call = ajax.call;
                window.aiplacementDimensionsHeld = [];
                ajax.call = function(requests, ...rest) {
                    if (requests[0].methodname !== 'aiplacement_dimensions_suggest_competencies') {
                        return call(requests, ...rest);
                    }
                    return requests.map(() => new Promise((resolve) => {
                        window.aiplacementDimensionsHeld.push(resolve);
                    }));
                };
            })();
            JS);
    }

    /**
     * Answers one of the held suggestion requests with a competency.
     *
     * @When the AI suggestion service answers request :number with the competency :shortname
     * @param int $number The request, counted from 1.
     * @param string $shortname The short name of an existing competency.
     * @return void
     */
    public function the_ai_suggestion_service_answers(int $number, string $shortname): void {
        global $DB;

        $competency = $DB->get_record('competency', ['shortname' => $shortname], 'id, idnumber, shortname', MUST_EXIST);
        $answer = json_encode([
            'success' => true,
            'errorcode' => 0,
            'errormessage' => '',
            'suggestions' => [[
                'id' => (int) $competency->id,
                'idnumber' => $competency->idnumber,
                'shortname' => $competency->shortname,
                'confidence' => 0.9,
                'why' => 'The description covers it.',
            ]],
            'discarded' => 0,
            'undecodable' => false,
            'contenttruncated' => false,
            'candidatecount' => 1,
            'sentcount' => 1,
            'truncated' => false,
        ], JSON_THROW_ON_ERROR);
        $index = $number - 1;
        $this->execute_script("window.aiplacementDimensionsHeld[{$index}]({$answer});");
    }

    /**
     * Checks how many suggestion requests the page has sent.
     *
     * @Then the AI suggestion service should have received :count request(s)
     * @param int $count The expected number.
     * @return void
     */
    public function the_ai_suggestion_service_should_have_received(int $count): void {
        $received = (int) $this->evaluate_script('return window.aiplacementDimensionsHeld.length;');
        if ($received !== $count) {
            throw new \Behat\Mink\Exception\ExpectationException(
                "The page sent {$received} suggestion request(s), not {$count}.",
                $this->getSession()
            );
        }
    }
}
