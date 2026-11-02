/*
* Mypage画面作成時のAI支援に関するJS
*/

(function () {
    'use strict';

    function initializeCareerAssist() {
        const section = document.getElementById('career-decision-assist');
        const form = document.getElementById('career-decision-form');

        if (!section || !form || section.dataset.initialized === 'true') return;

        const fieldNames = [
            'title',
            'dilemma_text',
            'priority_text',
            'result_text'
        ];

        const answerNames = [
            'dilemma_text',
            'priority_text',
            'result_text'
        ];

        const fields = Object.fromEntries(
            ['decision_type', ...fieldNames].map(name => [
                name,
                document.getElementById(name)
            ])
        );

        if (Object.values(fields).some(field => !field)) return;

        section.dataset.initialized = 'true';

        const get = id => section.querySelector('#career-assist-' + id);

        const intro = get('intro');
        const workspace = get('workspace');
        const questions = get('questions');
        const review = get('review');
        const error = get('error');
        const status = get('status');
        const start = get('start');
        const next = get('next');
        const back = get('back');
        const raw = get('raw');
        const type = get('decision-type');

        const answerInputs = {
            dilemma_text: get('dilemma'),
            priority_text: get('priority'),
            result_text: get('result')
        };

        const labels = {
            decision_type: '意思決定の種類',
            title: 'この選択のタイトル',
            dilemma_text: '当時の迷い',
            priority_text: '重視したこと',
            result_text: 'その後の変化'
        };

        const reviewInputs = new Map();

        let snapshot = {};
        let previousSnapshot = {};
        let hasAnswers = false;
        let isOpen = false;
        let step = 0;
        let aiAvailable = false;
        let checkingAvailability = false;
        let busy = false;
        let operation = 0;
        let controller = null;
        let followUp = null;
        let formDisplay = null;
        let savedReview = null;

        function showError(message) {
            error.textContent = message || '';
            error.hidden = !message;
        }

        function clearMessages() {
            showError('');
            status.textContent = '';
        }

        function currentValues() {
            return Object.fromEntries(
                Object.entries(fields).map(([name, field]) => [
                    name,
                    field.value
                ])
            );
        }

        function refreshOptions(target) {
            target.replaceChildren(
                ...Array.from(
                    fields.decision_type.options,
                    option => option.cloneNode(true)
                )
            );
        }

        function validType() {
            return type.value && Array.from(
                fields.decision_type.options
            ).some(option => option.value === type.value);
        }

        function validateType() {
            if (validType()) return true;

            step = 0;
            renderStep(false);
            showError('今回振り返る意思決定の種類を選んでください。');
            type.focus();

            return false;
        }

        function readAnswers() {
            return Object.fromEntries(
                answerNames.map(name => [
                    name,
                    answerInputs[name].value.trim()
                ])
            );
        }

        function setBusy(value) {
            busy = value;
            workspace.setAttribute('aria-busy', String(value));

            questions.querySelectorAll(
                'button, select, textarea'
            ).forEach(control => {
                control.disabled = value;
            });

            if (!value) renderStep(false);
        }

        function renderStep(focusHeading = true) {
            questions.hidden = false;
            review.hidden = true;

            section.querySelectorAll(
                '[data-career-assist-panel]'
            ).forEach(panel => {
                panel.hidden =
                    Number(panel.dataset.careerAssistPanel) !== step;
            });

            section.querySelectorAll(
                '[data-career-assist-step]'
            ).forEach(button => {
                if (Number(button.dataset.careerAssistStep) === step) {
                    button.setAttribute('aria-current', 'step');
                } else {
                    button.removeAttribute('aria-current');
                }
            });

            get('progress').textContent =
                '質問 ' + (step + 1) + ' / 4';

            back.hidden = step === 0;
            raw.hidden = step !== 3 || !aiAvailable;
            get('disclosure').hidden = step !== 3 || !aiAvailable;

            next.textContent = step < 3
                ? '次へ'
                : (
                    aiAvailable
                        ? 'AIで下書きを作る'
                        : '回答をそのまま確認する'
                );

            if (step === 3 && checkingAvailability) {
                status.textContent =
                    'AIの利用状況を確認しています。回答はそのまま確認できます。';
            }

            if (focusHeading) get('question-' + step).focus();
        }

        function restoreForm() {
            if (!formDisplay) return;

            form.hidden = formDisplay.hidden;

            if (formDisplay.value) {
                form.style.setProperty(
                    'display',
                    formDisplay.value,
                    formDisplay.priority
                );
            } else {
                form.style.removeProperty('display');
            }

            formDisplay = null;
        }

        function openAssistant() {
            if (start.disabled) return;

            clearMessages();

            const latest = currentValues();

            refreshOptions(type);

            if (
                hasAnswers &&
                Object.keys(fields).some(
                    name => latest[name] !== previousSnapshot[name]
                )
            ) {
                savedReview = null;
            }

            if (!hasAnswers) {
                type.value = latest.decision_type;

                answerNames.forEach(name => {
                    answerInputs[name].value = latest[name];
                });

                hasAnswers = true;
            } else {
                type.value =
                    previousSnapshot.decision_type === type.dataset.answer
                        ? latest.decision_type
                        : type.dataset.answer;

                answerNames.forEach(name => {
                    if (
                        answerInputs[name].value === previousSnapshot[name]
                    ) {
                        answerInputs[name].value = latest[name];
                    }
                });
            }

            if (!validType()) type.value = '';

            snapshot = latest;
            previousSnapshot = latest;

            formDisplay = {
                hidden: form.hidden,
                value: form.style.getPropertyValue('display'),
                priority: form.style.getPropertyPriority('display')
            };

            form.hidden = true;
            form.style.setProperty('display', 'none', 'important');

            isOpen = true;
            intro.hidden = true;
            workspace.hidden = false;

            if (savedReview) {
                showReview(
                    savedReview.draft,
                    savedReview.generated,
                    savedReview.suggestion
                );

                reviewInputs.forEach((controls, name) => {
                    controls.checkbox.checked =
                        savedReview.selection[name];
                });
            } else {
                renderStep();
            }
        }

        function closeAssistant() {
            if (!review.hidden) {
                savedReview = {
                    draft: Object.fromEntries(
                        Array.from(
                            reviewInputs,
                            ([name, controls]) => [
                                name,
                                controls.input.value
                            ]
                        )
                    ),
                    selection: Object.fromEntries(
                        Array.from(
                            reviewInputs,
                            ([name, controls]) => [
                                name,
                                controls.checkbox.checked
                            ]
                        )
                    ),
                    generated:
                        get('review-source').dataset.generated === 'true',
                    suggestion: followUp
                };
            }

            type.dataset.answer = type.value;

            operation += 1;

            if (controller) controller.abort();

            controller = null;

            setBusy(false);

            isOpen = false;
            workspace.hidden = true;
            intro.hidden = false;

            restoreForm();
            clearMessages();

            start.focus();
        }

        function makeReviewField(name, value) {
            const row = document.createElement('div');
            row.className = 'career-assist-review-field';

            const checkLabel = document.createElement('label');
            checkLabel.className = 'career-assist-select-field';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.id = 'career-assist-include-' + name;
            checkbox.checked = !snapshot[name].trim();

            const caption = document.createElement('span');
            caption.textContent = labels[name] + 'を反映する';

            checkLabel.append(checkbox, caption);
            row.append(checkLabel);

            if (snapshot[name].trim()) {
                const existing = document.createElement('p');
                existing.className = 'career-assist-existing';
                existing.textContent = '現在の内容：' + snapshot[name];
                row.append(existing);
            }

            const editLabel = document.createElement('label');
            editLabel.htmlFor = 'career-assist-preview-' + name;
            editLabel.textContent = labels[name] + 'の下書き';

            let input;

            if (name === 'decision_type') {
                input = document.createElement('select');
                refreshOptions(input);
            } else if (name === 'title') {
                input = document.createElement('input');
                input.type = 'text';
                input.maxLength = 255;
            } else {
                input = document.createElement('textarea');
                input.rows = 4;
                input.maxLength = 3000;
            }

            input.id = editLabel.htmlFor;
            input.value = value;

            row.append(editLabel, input);

            reviewInputs.set(name, { checkbox, input });

            return row;
        }

        function showReview(
            draft,
            generated,
            suggestedFollowUp = null
        ) {
            const container = get('review-fields');

            container.replaceChildren();
            reviewInputs.clear();

            ['decision_type', ...fieldNames].forEach(name => {
                container.append(
                    makeReviewField(
                        name,
                        name === 'decision_type'
                            ? (draft.decision_type || type.value)
                            : draft[name]
                    )
                );
            });

            followUp = suggestedFollowUp;

            get('follow-up').hidden = !followUp;
            get('follow-up-question').textContent =
                followUp ? followUp.question : '';

            get('review-source').textContent = generated
                ? 'AIが回答を整理した下書きです。事実や表現を確認し、自由に直せます。'
                : 'あなたの回答をそのまま並べた下書きです。タイトルなどを自由に整えられます。';

            get('review-source').dataset.generated = String(generated);

            questions.hidden = true;
            review.hidden = false;
            status.textContent = '';

            get('review-title').focus();
        }

        function useRawAnswers() {
            if (!validateType()) return;

            clearMessages();

            showReview(
                { title: '', ...readAnswers() },
                false
            );
        }

        function normalizeDraft(data, answers) {
            if (
                !data ||
                typeof data !== 'object' ||
                !data.draft ||
                typeof data.draft !== 'object'
            ) {
                throw new Error(
                    '下書きの形式を確認できませんでした。回答をそのまま使うこともできます。'
                );
            }

            const draft = {};

            fieldNames.forEach(name => {
                const value = data.draft[name];
                const maximum = name === 'title' ? 255 : 3000;

                if (
                    typeof value !== 'string' ||
                    value.length > maximum
                ) {
                    throw new Error(
                        '下書きの形式を確認できませんでした。回答をそのまま使うこともできます。'
                    );
                }

                draft[name] =
                    name !== 'title' && !answers[name]
                        ? ''
                        : value;
            });

            let suggestion = null;

            if (
                data.follow_up &&
                answerNames.includes(data.follow_up.field) &&
                typeof data.follow_up.question === 'string' &&
                data.follow_up.question.trim() &&
                data.follow_up.question.length <= 300
            ) {
                suggestion = {
                    field: data.follow_up.field,
                    question: data.follow_up.question
                };
            }

            return { draft, suggestion };
        }

        async function generateDraft() {
            if (busy || !validateType()) return;

            const answers = readAnswers();

            const tooLong = answerNames.find(
                name => answers[name].length > 1000
            );

            if (tooLong) {
                step = answerNames.indexOf(tooLong) + 1;

                renderStep();

                showError(
                    'AIで整理する場合は「' +
                    labels[tooLong] +
                    '」を1,000文字以内にまとめてください。回答をそのまま使うこともできます。'
                );

                raw.hidden = false;
                answerInputs[tooLong].focus();

                return;
            }

            if (!Object.values(answers).some(Boolean)) {
                useRawAnswers();
                return;
            }

            clearMessages();
            setBusy(true);

            status.textContent = '回答を整理しています。';

            const currentOperation = ++operation;
            const requestController = new AbortController();

            controller = requestController;

            const timeout = window.setTimeout(
                () => requestController.abort(),
                40000
            );

            try {
                const response = await fetch('/career-ai/draft', {
                    method: 'POST',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Career-AI': '1'
                    },
                    body: JSON.stringify({
                        decision_type: type.value,
                        answers
                    }),
                    signal: requestController.signal
                });

                const data = await response.json().catch(() => null);

                if (!response.ok) {
                    if (response.status === 401) {
                        throw new Error(
                            'ログイン状態をご確認ください。回答はこの画面に残っています。'
                        );
                    }

                    if (response.status === 429) {
                        throw new Error(
                            '少し時間を置いてから、もう一度お試しください。回答はそのまま使うこともできます。'
                        );
                    }

                    if (response.status === 503) {
                        aiAvailable = false;

                        get('readiness').textContent =
                            'AIを利用できません。質問への回答をそのまま入力欄へ反映できます。';
                    }

                    throw new Error(
                        data && typeof data.detail === 'string'
                            ? data.detail
                            : 'AIで整理できませんでした。回答をそのまま使うこともできます。'
                    );
                }

                if (
                    currentOperation !== operation ||
                    !isOpen
                ) {
                    return;
                }

                const result = normalizeDraft(data, answers);

                setBusy(false);

                showReview(
                    result.draft,
                    true,
                    result.suggestion
                );
            } catch (caught) {
                if (
                    currentOperation !== operation ||
                    !isOpen
                ) {
                    return;
                }

                setBusy(false);

                status.textContent = '';

                showError(
                    caught.name === 'AbortError'
                        ? '整理に時間がかかっています。回答は保持されています。そのまま使うか、もう一度お試しください。'
                        : caught.message
                );

                raw.hidden = !aiAvailable;
            } finally {
                window.clearTimeout(timeout);

                if (currentOperation === operation) {
                    controller = null;
                }
            }
        }

        function applyDraft() {
            clearMessages();

            const selected = Array.from(reviewInputs).filter(
                ([, controls]) => controls.checkbox.checked
            );

            if (!selected.length) {
                showError('反映する項目を選んでください。');
                return;
            }

            const typeControls = reviewInputs.get('decision_type');

            const finalType = typeControls.checkbox.checked
                ? typeControls.input.value
                : fields.decision_type.value;

            if (!finalType) {
                showError(
                    '意思決定の種類を選び、反映する項目にチェックを入れてください。'
                );

                typeControls.input.focus();

                return;
            }

            const conflict = selected.find(
                ([name]) => fields[name].value !== snapshot[name]
            );

            if (conflict) {
                showError(
                    'もとの入力欄の「' +
                    labels[conflict[0]] +
                    '」が更新されています。通常の入力に戻って最新の内容を確認してから、もう一度反映する項目を選んでください。'
                );

                return;
            }

            selected.forEach(([name, controls]) => {
                fields[name].value = controls.input.value;

                fields[name].dispatchEvent(
                    new Event('input', { bubbles: true })
                );

                fields[name].dispatchEvent(
                    new Event('change', { bubbles: true })
                );
            });

            closeAssistant();

            hasAnswers = false;
            savedReview = null;

            status.textContent =
                '入力欄に反映しました。内容を確認し、画面下部の保存ボタンで保存できます。';

            fields.title.focus();
        }

        async function checkAvailability() {
            checkingAvailability = true;

            const availabilityController = new AbortController();

            const timeout = window.setTimeout(
                () => availabilityController.abort(),
                10000
            );

            try {
                const response = await fetch('/career-ai/status', {
                    credentials: 'include',
                    signal: availabilityController.signal
                });

                const data = response.ok
                    ? await response.json()
                    : null;

                aiAvailable = !!(
                    data && data.available === true
                );
            } catch (_) {
                aiAvailable = false;
            } finally {
                window.clearTimeout(timeout);

                checkingAvailability = false;

                get('readiness').textContent = aiAvailable
                    ? '一言や箇条書きで答え、AIで文章を整えられます。'
                    : '質問に答えて入力欄へ反映できます。AIによる文章整理は現在準備中です。';

                if (
                    isOpen &&
                    !busy &&
                    !questions.hidden
                ) {
                    if (
                        status.textContent.startsWith(
                            'AIの利用状況を確認'
                        )
                    ) {
                        status.textContent = '';
                    }

                    renderStep(false);
                }
            }
        }

        let ready = false;

        function enableWhenReady() {
            if (
                ready ||
                form.dataset.careerDecisionReady !== 'true'
            ) {
                return;
            }

            ready = true;
            start.disabled = false;

            get('readiness').textContent =
                '一言や箇条書きで答えられます。';

            checkAvailability();
        }

        start.addEventListener('click', openAssistant);

        get('manual').addEventListener('click', () => {
            fields.decision_type.focus();
        });

        get('close').addEventListener('click', closeAssistant);

        back.addEventListener('click', () => {
            clearMessages();
            step = Math.max(0, step - 1);
            renderStep();
        });

        next.addEventListener('click', () => {
            clearMessages();

            if (!validateType()) return;

            if (step < 3) {
                step += 1;
                renderStep();
            } else if (aiAvailable) {
                generateDraft();
            } else {
                useRawAnswers();
            }
        });

        raw.addEventListener('click', useRawAnswers);

        get('review-back').addEventListener('click', () => {
            clearMessages();
            renderStep();
        });

        get('apply').addEventListener('click', applyDraft);

        get('answer-follow-up').addEventListener('click', () => {
            if (!followUp) return;

            clearMessages();

            step = answerNames.indexOf(followUp.field) + 1;

            renderStep();

            status.textContent = followUp.question;
            answerInputs[followUp.field].focus();
        });

        section.querySelectorAll(
            '[data-career-assist-step]'
        ).forEach(button => {
            button.addEventListener('click', () => {
                clearMessages();

                if (
                    !validateType() &&
                    Number(button.dataset.careerAssistStep) !== 0
                ) {
                    return;
                }

                step = Number(button.dataset.careerAssistStep);
                renderStep();
            });
        });

        section.querySelectorAll(
            '[data-career-assist-add]'
        ).forEach(button => {
            button.addEventListener('click', () => {
                const input =
                    answerInputs[button.dataset.careerAssistAdd];

                const word = button.dataset.careerAssistWord;
                const current = input.value.trim();

                if (!current.includes(word)) {
                    input.value = current
                        ? current + '／' + word
                        : word;

                    savedReview = null;
                }

                input.focus();
            });
        });

        type.addEventListener('change', () => {
            savedReview = null;
            showError('');
        });

        answerNames.forEach(name => {
            answerInputs[name].addEventListener('input', () => {
                savedReview = null;
            });
        });

        document.addEventListener(
            'career-decision-ready',
            enableWhenReady
        );

        enableWhenReady();
    }

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            initializeCareerAssist,
            { once: true }
        );
    } else {
        initializeCareerAssist();
    }
}());