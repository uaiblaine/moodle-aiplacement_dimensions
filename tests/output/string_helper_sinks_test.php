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

namespace aiplacement_dimensions\output;

use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * The notices the suggestion drawer prints are the lang strings its module builds, escaped once.
 *
 * amd/src/suggest.js builds each notice with `core/str` from the response's integers and puts it on the template
 * context; the templates print it with a double stash ({@see string_helper_arguments_test}, fleet D200, defect
 * shape K41). Each case renders the real template with the context the module builds (the sentence as
 * `get_string()` makes it), and with a sentence holding a quote, an ampersand and a bracket, to show that the
 * template is the sink that escapes.
 *
 * @package    aiplacement_dimensions
 * @category   test
 * @copyright  2026 Anderson Blaine
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[CoversNothing]
final class string_helper_sinks_test extends \advanced_testcase {
    /** @var string A sentence with every character that matters in text. */
    private const NASTY = 'O\'Brien "A&B" <i>';

    /**
     * The two suggestion notices: the template, the context key, the element that carries it and the sentence the module builds.
     *
     * The pickers notice is left out: it sits inside `{{#branches.length}}`, which only the JavaScript renderer can read
     * (the template is never rendered in PHP), so a PHP render never reaches it. The scanning test holds that template.
     *
     * @return array Name => [template, context, element pattern, key, the string key and its argument].
     */
    public static function notice_provider(): array {
        $alert = '~<div class="alert alert-warning" data-region="aiplacement-dimensions-notice">\s*(.*?)\s*</div>~s';
        return [
            'truncated' => [
                'aiplacement_dimensions/suggestions',
                ['truncated' => true, 'discarded' => 0],
                'truncatedlabel',
                $alert,
                'truncatednotice',
                (object) ['sent' => 12, 'total' => 20],
            ],
            'discarded' => [
                'aiplacement_dimensions/suggestions',
                ['truncated' => false, 'discarded' => 2],
                'discardedlabel',
                $alert,
                'discardednotice',
                2,
            ],
        ];
    }

    /**
     * A notice is the text of its element, escaped once, whether the sentence is plain or holds markup.
     *
     * @param string $template The template.
     * @param array $context The context the module builds, apart from the sentence.
     * @param string $labelkey The context key of the sentence.
     * @param string $pattern The element that carries it, capturing its text.
     * @param string $key The lang string the module builds the sentence from.
     * @param mixed $a The lang string's argument.
     * @return void
     */
    #[DataProvider('notice_provider')]
    public function test_a_notice_is_printed_escaped_once(
        string $template,
        array $context,
        string $labelkey,
        string $pattern,
        string $key,
        mixed $a
    ): void {
        global $OUTPUT;

        $sentence = get_string($key, 'aiplacement_dimensions', $a);
        foreach ([$sentence, self::NASTY] as $label) {
            $html = $OUTPUT->render_from_template($template, $context + [$labelkey => $label]);
            $this->assertSame(1, preg_match_all($pattern, $html, $found), 'The page carries the notice.');
            $this->assertSame(s($label), $found[1][0]);
            $this->assertStringNotContainsString('<i>', $html);
            $this->assertStringNotContainsString('&amp;amp;', $html);
        }
    }
}
