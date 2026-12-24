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
 * Competency suggestions on the activity form.
 *
 * local_dimensions_browse_structure browses one already-chosen framework's competency
 * tree: it requires a frameworkid (there is no contextid parameter) and returns
 * {items, total}, not a list of frameworks. The framework list itself comes from
 * core_competency_list_competency_frameworks instead, the same external function
 * tool_lp's own competency picker calls from a course or activity form
 * (see admin/tool/lp/amd/src/form_competency_element.js), with includes: 'parents'
 * because frameworks live above the course/module context this placement runs in.
 *
 * @module     aiplacement_dimensions/suggest
 * @copyright  2026 Anderson Blaine
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'core/ajax',
    'core/templates',
    'core/notification',
    'core/str',
    'core/custom_interaction_events',
    'core_ai/policy',
    'core_ai/policymodal'
], function(Ajax, Templates, Notification, Str, CustomEvents, Policy, PolicyModal) {

    var SELECTORS = {
        LAUNCH: '[data-action="aiplacement-dimensions-suggest"]',
        CLOSE: '[data-action="aiplacement-dimensions-close"]',
        RUN: '[data-action="aiplacement-dimensions-run"]',
        APPLY: '[data-action="aiplacement-dimensions-apply"]',
        DRAWER: '#aiplacement-dimensions-drawer',
        BODY: '#aiplacement-dimensions-drawer .aiplacement-dimensions-body',
        FRAMEWORK: '[data-region="framework"]',
        BRANCH: '[data-region="branch"]',
        PICK: 'input[data-region="aiplacement-dimensions-pick"]',
        HEADING: '[data-region="aiplacement-dimensions-heading"]',
        NOTICE: '[data-region="aiplacement-dimensions-notice"]',
        NOCONTENT: '[data-region="aiplacement-dimensions-nocontent"]',
        NOPICKS: '[data-region="aiplacement-dimensions-nopicks"]',
        STATUS: '[data-region="aiplacement-dimensions-status"]',
        WAIT: '[data-region="aiplacement-dimensions-wait"]',
        WAITING: '[data-aiplacement-dimensions-waiting]',
        COMPETENCIES: 'select[name="competencies[]"]'
    };

    /** The operations of the drawer that wait for the server. */
    var OPERATIONS = {
        OPEN: 'open',
        BRANCHES: 'branches',
        SUGGEST: 'suggest',
        APPLY: 'apply'
    };

    /** What counts as content without any text, as core's html_is_blank() has it. */
    var CONTENT_ELEMENTS = 'img, object, applet, input, select, textarea, hr, iframe';

    /*
     * The drawer body has one owner at a time. Every operation that will write to it takes a
     * token when it starts, and only touches the DOM while its token is the current one.
     * Opening, closing and changing the framework all take the ownership away from a request
     * still in flight, whatever its kind: the answer for one framework must never replace the
     * pickers of another.
     *
     * pendingOperation names the operation being waited for, or is empty. It is what refuses a
     * second click, since each suggestion request is one paid call to the provider. It is
     * released with the token, on failure and on being superseded too, or the buttons would
     * stay blocked.
     */
    var operationToken = 0;
    var pendingOperation = '';

    /**
     * Write to the live region that is on the page from the start.
     *
     * A status element inserted together with its text is not reliably announced, so progress
     * and results are written here and not only drawn in the drawer.
     *
     * @param {String} text The text to announce, or an empty string to clear the region.
     * @return {void}
     */
    var announce = function(text) {
        var status = document.querySelector(SELECTORS.STATUS);
        if (status) {
            status.textContent = text;
        }
    };

    /**
     * Give the drawer back: drop the current operation and everything that shows it waiting.
     *
     * @return {void}
     */
    var release = function() {
        operationToken++;
        pendingOperation = '';
        document.querySelectorAll(SELECTORS.WAIT).forEach(function(spinner) {
            spinner.remove();
        });
        document.querySelectorAll(SELECTORS.WAITING).forEach(function(button) {
            button.removeAttribute('data-aiplacement-dimensions-waiting');
            button.removeAttribute('aria-disabled');
            button.classList.remove('disabled');
        });
        document.querySelector(SELECTORS.BODY).removeAttribute('aria-busy');
        announce('');
    };

    /**
     * Start an operation, superseding the one in flight, and show it waiting.
     *
     * The button that waits keeps its place and its focus: it gets aria-disabled, never
     * disabled, which would drop the keyboard focus. The handlers in init() refuse the click.
     *
     * @param {String} operation One of OPERATIONS.
     * @param {String} selector The button that shows the wait.
     * @param {Promise} progress Resolves to the sentence that says what is being waited for.
     * @return {Number} The operation's token.
     */
    var begin = function(operation, selector, progress) {
        release();
        var token = operationToken;
        pendingOperation = operation;
        document.querySelector(SELECTORS.BODY).setAttribute('aria-busy', 'true');

        var button = document.querySelector(selector);
        if (button) {
            var spinner = document.createElement('span');
            spinner.className = 'spinner-border spinner-border-sm me-1';
            spinner.setAttribute('aria-hidden', 'true');
            spinner.setAttribute('data-region', 'aiplacement-dimensions-wait');
            button.prepend(spinner);
            button.setAttribute('data-aiplacement-dimensions-waiting', '');
            button.setAttribute('aria-disabled', 'true');
            button.classList.add('disabled');
        }

        progress.then(function(text) {
            if (token === operationToken) {
                announce(text);
            }
            return text;
        }).catch(Notification.exception);

        return token;
    };

    /**
     * Release the drawer when an operation ends, and report its failure if it is still wanted.
     *
     * @param {Number} token The operation's token.
     * @param {Promise} operation The operation.
     * @return {Promise} Resolves when the operation has ended, and never rejects.
     */
    var settle = function(token, operation) {
        return operation.then(function() {
            // An operation that drew its result has released the drawer already.
            if (token === operationToken) {
                release();
            }
            return true;
        }).catch(function(error) {
            if (token !== operationToken) {
                // Nobody is waiting for it any more.
                return false;
            }
            release();
            Notification.exception(error);
            return false;
        });
    };

    /**
     * Replace the drawer body with the result of an operation and reveal the drawer.
     *
     * The focus moves to the new body's heading, since the button that was pressed went away
     * with the old one. It stays where it is when the user has gone on to another field.
     *
     * @param {Object} rendered The html and js of the template.
     * @param {String} errormessage Provider text for the empty error region, if the body has one.
     * @return {Object} The rendered template.
     */
    var showBody = function(rendered, errormessage) {
        var drawer = document.querySelector(SELECTORS.DRAWER);
        var body = document.querySelector(SELECTORS.BODY);
        var launch = document.querySelector(SELECTORS.LAUNCH);
        var focused = document.activeElement;
        var follows = !focused || focused === document.body || focused === launch || drawer.contains(focused);

        release();
        body.innerHTML = rendered.html;
        Templates.runTemplateJS(rendered.js);
        var errorRegion = body.querySelector('[data-region="aiplacement-dimensions-providererror"]');
        if (errorRegion) {
            errorRegion.textContent = errormessage || '';
        }
        drawer.hidden = false;
        launch.setAttribute('aria-expanded', 'true');

        if (follows) {
            body.querySelector(SELECTORS.HEADING).focus();
        }
        announce(Array.prototype.map.call(
            body.querySelectorAll(SELECTORS.NOTICE + ', [data-region="aiplacement-dimensions-providererror"]'),
            function(notice) {
                return notice.textContent.replace(/\s+/g, ' ').trim();
            }
        ).join(' '));
        return rendered;
    };

    /**
     * Hide the drawer and return the focus to the button that opened it.
     *
     * A request in flight is dropped, except the one that is adding competencies: its result is
     * already happening, so it still gets shown.
     *
     * @return {void}
     */
    var closeDrawer = function() {
        if (pendingOperation !== OPERATIONS.APPLY) {
            release();
        }
        document.querySelector(SELECTORS.DRAWER).hidden = true;
        var launch = document.querySelector(SELECTORS.LAUNCH);
        launch.setAttribute('aria-expanded', 'false');
        launch.focus();
    };

    /**
     * Fetch the visible competency frameworks readable from the given context.
     *
     * Core refuses to add a competency of a hidden framework to a course, so a hidden one is
     * not offered, as in core's own competency picker.
     *
     * @param {Number} contextId The activity or course context id.
     * @return {Promise} Resolves to the array of framework records (id, shortname, ...).
     */
    var loadFrameworks = function(contextId) {
        return Ajax.call([{
            methodname: 'core_competency_list_competency_frameworks',
            args: {
                context: {contextid: contextId},
                includes: 'parents',
                onlyvisible: true
            }
        }])[0];
    };

    /**
     * Fetch the root competencies (branches) of one framework.
     *
     * The server paginates at STRUCTURE_PAGE_SIZE (25) and reports the true count in
     * `total`, so callers that only look at `items` would silently truncate a framework
     * with more than 25 roots. Both fields are returned so the caller can tell.
     *
     * @param {Number} frameworkId The competency framework id.
     * @return {Promise} Resolves to {items: Array, total: Number} of the root competencies.
     */
    var loadBranches = function(frameworkId) {
        return Ajax.call([{
            methodname: 'local_dimensions_browse_structure',
            args: {frameworkid: frameworkId, parentid: 0}
        }])[0];
    };

    /**
     * Fetch the notice that says the branch list is a page of a longer one.
     *
     * The string is built here from the two counts and printed by the template with a double
     * stash: handing the counts to the template's string helper would print the lang string
     * unescaped (fleet D200).
     *
     * @param {Number} shown How many root competencies the page lists.
     * @param {Number} total The true count of root competencies on the server.
     * @return {Promise} Resolves to the notice, or to an empty string when the list is whole.
     */
    var loadBranchesNotice = function(shown, total) {
        if (total <= shown) {
            return Promise.resolve('');
        }
        return Str.get_string('branchestruncated', 'aiplacement_dimensions', {shown: shown, total: total});
    };

    /**
     * Build the template context shared by the initial render and the branch reload,
     * including the truncation notice fields consumed by the pickers template.
     *
     * @param {Array} frameworks The framework records to list in the select.
     * @param {Boolean} hasFrameworks Whether there is a framework to choose at all.
     * @param {Array} branches The root competency nodes of the selected framework.
     * @param {Number} branchesTotal The true count of root competencies on the server.
     * @param {String} truncatedNotice The notice {@see loadBranchesNotice} resolved to.
     * @return {Object} The pickers template context.
     */
    var buildPickersContext = function(frameworks, hasFrameworks, branches, branchesTotal, truncatedNotice) {
        return {
            frameworks: frameworks,
            hasframeworks: hasFrameworks,
            branches: branches,
            branchestruncated: branchesTotal > branches.length,
            branchestruncatedlabel: truncatedNotice
        };
    };

    /**
     * Render the framework and branch pickers into the drawer body and reveal the drawer.
     *
     * SELECTORS.BODY is always a live descendant of the activity edit page's own <form>
     * (the drawer is a MoodleQuickForm static element, see lib.php), so
     * aiplacement_dimensions/pickers must never wrap its content in a <form> of its own:
     * a browser parsing a nested <form> through innerHTML silently drops the inner start
     * tag while still inserting its children, leaving the wrapper, and any selector on it,
     * absent from the DOM with no error anywhere. See the comment in pickers.mustache.
     *
     * @param {Number} token The token of the opening operation.
     * @param {Array} frameworks The framework records to list in the select.
     * @param {Array} branches The root competency nodes of the selected framework.
     * @param {Number} branchesTotal The true count of root competencies on the server.
     * @return {Promise} Resolves once the pickers are in the drawer, or without touching the
     *                    DOM if superseded.
     */
    var renderPickers = function(token, frameworks, branches, branchesTotal) {
        return loadBranchesNotice(branches.length, branchesTotal).then(function(notice) {
            return Templates.renderForPromise(
                'aiplacement_dimensions/pickers',
                buildPickersContext(frameworks, frameworks.length > 0, branches, branchesTotal, notice)
            );
        }).then(function(rendered) {
            return token === operationToken ? showBody(rendered) : rendered;
        });
    };

    /**
     * Re-render only the branch fieldset for the framework just chosen in the select,
     * leaving the framework select itself, and the focus on it, untouched.
     *
     * The old fieldset goes at once: until the new one arrives, its boxes are branches of
     * another framework.
     *
     * @param {Number} token The token of the operation.
     * @param {Number} frameworkId The competency framework id chosen in the select.
     * @return {Promise} Resolves once the branch fieldset has been re-rendered, or
     *                    resolves without touching the DOM if superseded.
     */
    var reloadBranches = function(token, frameworkId) {
        var structure = null;
        var body = document.querySelector(SELECTORS.BODY);
        var oldfieldset = body.querySelector('fieldset');
        if (oldfieldset) {
            oldfieldset.remove();
        }
        return loadBranches(frameworkId).then(function(loaded) {
            structure = loaded;
            return loadBranchesNotice(structure.items.length, structure.total);
        }).then(function(notice) {
            return Templates.renderForPromise(
                'aiplacement_dimensions/pickers',
                buildPickersContext([], true, structure.items, structure.total, notice)
            );
        }).then(function(rendered) {
            if (token !== operationToken) {
                return rendered;
            }
            var container = document.createElement('div');
            container.innerHTML = rendered.html;
            var newfieldset = container.querySelector('fieldset');
            if (newfieldset) {
                body.querySelector(SELECTORS.NOCONTENT).insertAdjacentElement('beforebegin', newfieldset);
            }
            Templates.runTemplateJS(rendered.js);
            return rendered;
        });
    };

    /**
     * Open the drawer and render the framework and branch pickers.
     *
     * Defaults the branch checkboxes to the first framework in the list. Picking a
     * different framework from the select re-fetches and re-renders its branches
     * through the change listener bound once in init().
     *
     * @param {Number} token The token of the operation.
     * @param {Number} contextId The activity or course context id.
     * @return {Promise} Resolves once the pickers are in the drawer.
     */
    var openPickers = function(token, contextId) {
        var frameworks = [];
        return loadFrameworks(contextId).then(function(loadedframeworks) {
            frameworks = loadedframeworks;
            return frameworks.length ? loadBranches(frameworks[0].id) : {items: [], total: 0};
        }).then(function(structure) {
            return renderPickers(token, frameworks, structure.items, structure.total);
        });
    };

    /**
     * Show core's AI usage policy, and open the drawer when the user accepts it.
     *
     * The dialogue is the one core's own placements use. It records the acceptance itself,
     * without telling when it is stored, which is why the policy is asked for here, before the
     * pickers, and not in front of the suggestion request that the server refuses without it.
     *
     * @param {Number} contextId The activity or course context id.
     * @return {Promise} Resolves once the dialogue is on the page.
     */
    var askForPolicy = function(contextId) {
        return PolicyModal.create({
            returnElement: document.querySelector(SELECTORS.LAUNCH)
        }).then(function(modal) {
            modal.getModal().on(CustomEvents.events.activate, modal.getActionSelector('save'), function() {
                launchDrawer(contextId);
            });
            return modal;
        });
    };

    /**
     * Open the drawer, asking first for the acceptance of the AI usage policy when it is missing.
     *
     * @param {Number} contextId The activity or course context id.
     * @return {Promise} Resolves once the pickers, or the policy, are on the page.
     */
    var launchDrawer = function(contextId) {
        var token = begin(
            OPERATIONS.OPEN,
            SELECTORS.LAUNCH,
            Str.get_string('statusopening', 'aiplacement_dimensions')
        );
        return settle(token, Policy.getPolicyStatus(M.cfg.userId).then(function(accepted) {
            return accepted ? openPickers(token, contextId) : askForPolicy(contextId);
        }));
    };

    /**
     * Read the unsaved activity description from the form.
     *
     * @return {String} The content to classify.
     */
    var readContent = function() {
        var textarea = document.querySelector('#id_introeditor, [name="intro[text]"]');
        if (textarea && typeof textarea.value === 'string' && textarea.value.trim()) {
            return textarea.value.trim();
        }
        var editable = document.querySelector('[id^="id_introeditor"][contenteditable="true"]');
        return editable ? editable.textContent.trim() : '';
    };

    /**
     * Whether the description holds nothing to classify once its markup is taken away.
     *
     * The editor sends an empty paragraph for an empty description. The service asks the same
     * question of what it receives; this only saves the request.
     *
     * @param {String} content The description, as HTML.
     * @return {Boolean} True when there is neither text nor an element that is content by itself.
     */
    var isBlank = function(content) {
        var parsed = new DOMParser().parseFromString(content, 'text/html').body;
        return parsed.textContent.trim() === '' && !parsed.querySelector(CONTENT_ELEMENTS);
    };

    /**
     * Say in the drawer's current step what has to be done before its button can be used.
     *
     * @param {String} selector The step's empty alert.
     * @param {Promise} sentence Resolves to the sentence.
     * @return {Promise} Resolves once the sentence is shown.
     */
    var showMissing = function(selector, sentence) {
        var token = operationToken;
        announce('');
        return sentence.then(function(text) {
            var region = document.querySelector(selector);
            if (token === operationToken && region) {
                region.textContent = text;
                region.hidden = false;
                announce(text);
            }
            return text;
        });
    };

    /**
     * Fetch the sentences of the count, truncation and discard notices the response asks for.
     *
     * They are built here from the response's integers and printed by the template with a
     * double stash: handing the numbers to the template's string helper would print the
     * lang string unescaped (fleet D200).
     *
     * @param {Object} response The web service response.
     * @return {Promise} Resolves to {found: String, truncated: String, discarded: String}, an empty string
     *                    for a notice the response does not call for.
     */
    var loadNotices = function(response) {
        var names = [];
        var requests = [];
        if (response.suggestions.length) {
            names.push('found');
            requests.push({
                key: 'foundnotice',
                component: 'aiplacement_dimensions',
                param: response.suggestions.length
            });
        }
        if (response.truncated) {
            names.push('truncated');
            requests.push({
                key: 'truncatednotice',
                component: 'aiplacement_dimensions',
                param: {sent: response.sentcount, total: response.candidatecount}
            });
        }
        if (response.discarded) {
            names.push('discarded');
            requests.push({
                key: 'discardednotice',
                component: 'aiplacement_dimensions',
                param: response.discarded
            });
        }
        var notices = {found: '', truncated: '', discarded: ''};
        if (!requests.length) {
            return Promise.resolve(notices);
        }
        return Str.get_strings(requests).then(function(strings) {
            names.forEach(function(name, index) {
                notices[name] = strings[index];
            });
            return notices;
        });
    };

    /**
     * Build the aiplacement_dimensions/suggestions template context shared by the
     * success and provider-failure paths of runSuggestion().
     *
     * Rendering both paths through the same template, rather than the failure path
     * building its own ad hoc error markup, is what lets a provider failure still
     * surface the truncation and content-truncation notices: the request content was
     * genuinely cut, or the candidate list genuinely truncated, before the call that
     * then failed, and the user should still be told that.
     *
     * @param {Object} response The web service response.
     * @param {Object} notices The found, truncated and discarded sentences {@see loadNotices} resolved to.
     * @return {Object} The template context for aiplacement_dimensions/suggestions.
     */
    var buildSuggestionsContext = function(response, notices) {
        return {
            suggestions: (response.suggestions || []).map(function(suggestion) {
                return Object.assign({}, suggestion, {json: JSON.stringify(suggestion)});
            }),
            foundlabel: notices.found,
            discarded: response.discarded,
            discardedlabel: notices.discarded,
            undecodable: response.undecodable,
            contenttruncated: response.contenttruncated,
            /*
             * A candidatecount of 0 is exactly and only the "nothing was ever in
             * scope" case: the service returns before calling the provider. Without
             * this flag the template would tell the user the model found no clear
             * match, when no model was consulted at all.
             */
            nocandidates: response.candidatecount === 0,
            truncated: response.truncated,
            truncatedlabel: notices.truncated,
            // True only on a provider failure; suppresses the "no suggestions" text
            // so the template's own error region (populated below) is what shows.
            providererror: !response.success
        };
    };

    /**
     * Ask the model and render the resolved suggestions.
     *
     * One request at a time: init() refuses a click while one is in flight, because each is a
     * paid call to the provider. The answer is drawn only while the token is current, so one
     * that arrives after the user went back to the pickers is dropped.
     *
     * On a provider failure, the message shown is the provider's own errormessage
     * when the service returned one (e.g. the translated core_ai default message,
     * ai/classes/manager.php:156-160, on a fresh install with no provider
     * configured), falling back to the generic error_provider string only when
     * errormessage is empty. The text is always written with textContent, never
     * innerHTML, since it can carry provider-supplied content.
     *
     * The .then() calls below are siblings in a single flat chain, not one
     * nested inside another: response and errormessage are threaded across them
     * through the closures declared at the top of this function instead of being
     * resolved from inside another .then()'s callback body.
     *
     * @param {Number} token The token of the operation.
     * @param {Number} cmId The course module id, or 0 for an activity not yet created.
     * @param {Number} courseId The course id.
     * @param {String} content The activity description.
     * @return {Promise} Resolves when the suggestions are rendered, or resolves
     *                    without touching the DOM if superseded.
     */
    var runSuggestion = function(token, cmId, courseId, content) {
        var frameworkSelect = document.querySelector(SELECTORS.FRAMEWORK);
        var branches = Array.prototype.slice.call(
            document.querySelectorAll(SELECTORS.BRANCH + ':checked')
        ).map(function(input) {
            return parseInt(input.value, 10);
        });

        // Set by the first .then() below and read by the later links in the same
        // chain, so the ajax response and its resolved error message never need
        // a second .then() nested inside the first to reach each other.
        var response = null;
        var errormessage = '';

        return Ajax.call([{
            methodname: 'aiplacement_dimensions_suggest_competencies',
            args: {
                cmid: cmId,
                courseid: courseId,
                frameworkid: parseInt(frameworkSelect.value, 10),
                rootids: branches,
                content: content
            }
        }])[0].then(function(ajaxresponse) {
            response = ajaxresponse;
            if (token !== operationToken || response.success) {
                // Superseded, or nothing to resolve: either way there is no
                // provider error message to fetch.
                return '';
            }
            if (response.errormessage) {
                return response.errormessage;
            }
            return Str.get_string('error_provider', 'aiplacement_dimensions', response.errorcode);
        }).then(function(resolvedmessage) {
            errormessage = resolvedmessage;
            if (token !== operationToken) {
                // The drawer was reopened, closed or superseded while this request was in flight.
                return response;
            }
            return loadNotices(response);
        }).then(function(notices) {
            if (token !== operationToken) {
                return notices;
            }
            return Templates.renderForPromise(
                'aiplacement_dimensions/suggestions',
                buildSuggestionsContext(response, notices)
            );
        }).then(function(rendered) {
            if (token !== operationToken) {
                return rendered;
            }
            return showBody(rendered, errormessage);
        });
    };

    /**
     * Append a competency to the form's own competencies select.
     *
     * The form submits this select, not the visible chips, so appending here is
     * what makes tool_lp create the module link on save. We never write the
     * module link ourselves: tool_lp_coursemodule_edit_post_actions diffs this
     * element and would remove anything absent from it.
     *
     * @param {Object} suggestion The resolved suggestion.
     * @return {void}
     */
    var appendToForm = function(suggestion) {
        var select = document.querySelector(SELECTORS.COMPETENCIES);
        if (!select) {
            return;
        }
        var existing = select.querySelector('option[value="' + suggestion.id + '"]');
        if (existing) {
            existing.selected = true;
            return;
        }
        select.appendChild(new Option(suggestion.shortname, suggestion.id, true, true));
    };

    /**
     * Make the competencies field's visible chips match its select.
     *
     * core/form-autocomplete renders the chips only from its own handlers and keeps
     * no listener for outside changes to the select (lib/amd/src/form-autocomplete.js,
     * identical on 5.1, 5.2 and 5.3), and enhanceField() is a no-op on an
     * already-enhanced select. So the chips are re-rendered here through the same
     * core/form_autocomplete_selection_items template core renders them with, built
     * the way its rebuildOptions() builds them: every selected option with a
     * non-empty label, the label being data-html or the option's own HTML.
     *
     * The widget's own chip handlers are delegated on the selection region, so the
     * replaced chips still deselect on click. Its private list of rendered items
     * stays as it was, and it re-renders from the select on its next change in all
     * but one case: when that list and the new selection are both empty, which is
     * a chip added here onto an empty field and then removed. That is why this also
     * runs on every change event of the select, core's own included: after core has
     * rendered, the chips already match and nothing happens.
     *
     * @param {HTMLSelectElement} select The form's competencies select.
     * @return {Promise} Resolves once the chips match the select.
     */
    var syncChips = function(select) {
        var region = select.parentElement.querySelector('.form-autocomplete-selection[role="listbox"]');
        if (!region) {
            // Not enhanced (yet): core renders the chips from the select itself.
            return Promise.resolve();
        }
        var items = Array.prototype.filter.call(select.options, function(option) {
            return option.selected;
        }).map(function(option) {
            return {label: option.dataset.html || option.innerHTML, value: option.value};
        }).filter(function(item) {
            return item.label !== '';
        });
        var shown = Array.prototype.map.call(region.querySelectorAll('[role="option"]'), function(chip) {
            return chip.dataset.value;
        });
        var wanted = items.map(function(item) {
            return item.value;
        });
        if (shown.join(',') === wanted.join(',')) {
            return Promise.resolve();
        }
        // The empty-state text is core's default, which tool_lp's competencies element keeps.
        return Str.get_string('noselection', 'form').then(function(noselection) {
            return Templates.renderForPromise('core/form_autocomplete_selection_items', {
                items: items,
                noSelectionString: noselection
            });
        }).then(function(rendered) {
            Templates.replaceNodeContents(region, rendered.html, rendered.js);
            return rendered;
        });
    };

    /**
     * Link the checked suggestions to the course and select them in the form.
     *
     * Once every request has settled, one change event is dispatched on the select
     * if anything was added, as core's autocomplete does after its own selections:
     * it marks the form changed for core_form/changechecker, so leaving the page
     * unsaved warns, and the change listener in init() redraws the chips.
     *
     * @param {Number} courseId The course id.
     * @return {Promise} Resolves with one outcome record per suggestion.
     */
    var applyPicks = function(courseId) {
        var picks = Array.prototype.slice.call(
            document.querySelectorAll(SELECTORS.PICK + ':checked')
        ).map(function(input) {
            return JSON.parse(input.dataset.suggestion);
        });

        /*
         * One call per competency. A single Ajax.call batch aborts the
         * remainder on the first exception, losing the rest silently.
         */
        return Promise.all(picks.map(function(pick) {
            return Ajax.call([{
                methodname: 'local_dimensions_link_competency_course',
                args: {competencyid: pick.id, courseid: courseId}
            }])[0].then(function() {
                appendToForm(pick);
                return {pick: pick, ok: true};
            }).catch(function() {
                return {pick: pick, ok: false};
            });
        })).then(function(results) {
            var select = document.querySelector(SELECTORS.COMPETENCIES);
            var added = results.some(function(result) {
                return result.ok;
            });
            if (select && added) {
                select.dispatchEvent(new Event('change', {bubbles: true}));
            }
            return results;
        });
    };

    /**
     * Report the outcome by replacing the drawer body.
     *
     * The notice says the added competencies are selected in the field below; the
     * chips showing them are redrawn by syncChips(), from the change event
     * applyPicks() dispatches.
     *
     * The notice replaces the drawer body rather than being inserted after the
     * launch button. Inserting after meant a user scrolled down a long
     * suggestion list might never see the confirmation, and a second Apply
     * stacked a duplicate notice. Replacing keeps the result where the user is
     * already looking and makes a repeat click impossible, since the Apply
     * button goes away with the list it belonged to.
     *
     * @param {Array} results The outcome records from applyPicks.
     * @return {Promise} Resolves once the notice is rendered.
     */
    var showOutcome = function(results) {
        return Templates.renderForPromise('aiplacement_dimensions/applied', {
            added: results.filter(function(r) {
                return r.ok;
            }).map(function(r) {
                return r.pick;
            }),
            failed: results.filter(function(r) {
                return !r.ok;
            }).map(function(r) {
                return r.pick;
            })
        }).then(function(rendered) {
            return showBody(rendered);
        });
    };

    return {
        /**
         * Initialise the placement.
         *
         * @param {Number} cmId The course module id, or 0 for an activity not yet created.
         * @param {Number} courseId The course id.
         * @param {Number} contextId The activity or course context id.
         * @return {void}
         */
        init: function(cmId, courseId, contextId) {
            var launch = document.querySelector(SELECTORS.LAUNCH);
            if (launch) {
                launch.setAttribute('aria-controls', document.querySelector(SELECTORS.DRAWER).id);
            }

            /*
             * CmId, courseId and contextId are captured in this closure on purpose.
             * The click handler below is a plain function, so `this` inside it
             * is the document, not the module — reading this.contextId there
             * would silently yield undefined.
             */
            document.addEventListener('click', function(e) {
                if (e.target.closest(SELECTORS.LAUNCH)) {
                    e.preventDefault();
                    // A suggestion in flight gives way to the pickers; the other two finish first.
                    if (pendingOperation !== OPERATIONS.OPEN && pendingOperation !== OPERATIONS.APPLY) {
                        launchDrawer(contextId);
                    }
                    return;
                }

                if (e.target.closest(SELECTORS.CLOSE)) {
                    e.preventDefault();
                    closeDrawer();
                    return;
                }

                if (e.target.closest(SELECTORS.RUN)) {
                    e.preventDefault();
                    if (pendingOperation) {
                        return;
                    }
                    var content = readContent();
                    if (isBlank(content)) {
                        showMissing(
                            SELECTORS.NOCONTENT,
                            Str.get_string('error_nocontent', 'aiplacement_dimensions')
                        ).catch(Notification.exception);
                        return;
                    }
                    document.querySelector(SELECTORS.NOCONTENT).hidden = true;
                    var suggesttoken = begin(
                        OPERATIONS.SUGGEST,
                        SELECTORS.RUN,
                        Str.get_string('statussuggesting', 'aiplacement_dimensions')
                    );
                    settle(suggesttoken, runSuggestion(suggesttoken, cmId, courseId, content));
                    return;
                }

                if (e.target.closest(SELECTORS.APPLY)) {
                    e.preventDefault();
                    if (pendingOperation) {
                        return;
                    }
                    // Every outcome replaces the suggestions, and asking for them again is another paid request.
                    if (!document.querySelector(SELECTORS.PICK + ':checked')) {
                        showMissing(
                            SELECTORS.NOPICKS,
                            Str.get_string('error_nopicks', 'aiplacement_dimensions')
                        ).catch(Notification.exception);
                        return;
                    }
                    var applytoken = begin(
                        OPERATIONS.APPLY,
                        SELECTORS.APPLY,
                        Str.get_string('statusapplying', 'aiplacement_dimensions')
                    );
                    settle(applytoken, applyPicks(courseId).then(showOutcome));
                    return;
                }
            }, false);

            /*
             * Delegated and bound once, like the click handler above, so re-rendering
             * the drawer body never accumulates duplicate listeners on the select.
             */
            document.addEventListener('change', function(e) {
                var competencies = e.target.closest(SELECTORS.COMPETENCIES);
                if (competencies) {
                    syncChips(competencies).catch(Notification.exception);
                    return;
                }
                var select = e.target.closest(SELECTORS.FRAMEWORK);
                if (!select) {
                    return;
                }
                var frameworkId = parseInt(select.value, 10);
                if (!frameworkId) {
                    return;
                }
                var token = begin(
                    OPERATIONS.BRANCHES,
                    SELECTORS.RUN,
                    Str.get_string('statusbranches', 'aiplacement_dimensions')
                );
                settle(token, reloadBranches(token, frameworkId));
            }, false);
        }
    };
});
