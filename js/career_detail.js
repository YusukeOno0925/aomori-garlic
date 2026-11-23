// ============================================================
// Career Detail / Career GPS
// career_detail.js
// ============================================================

let careerDetailIsLoggedIn = false;
let careerOutcomeChart = null;
let careerDetailCareerId = '';
let careerDetailDecisionId = '';
let careerDetailTheme = '';
let careerDetailPrimaryDecision = null;
let careerValueWallImpressionTracked = false;
let careerTalkDialogInitialHtml = '';


document.addEventListener(
    'DOMContentLoaded',
    initializeCareerDetail
);


// ============================================================
// 1. Initialize
// ============================================================

async function initializeCareerDetail() {

    const params =
        new URLSearchParams(
            window.location.search
        );


    careerDetailCareerId =
        normalizeText(
            params.get('id')
        );


    careerDetailDecisionId =
        normalizeText(
            params.get('decision_id')
        );


    careerDetailTheme =
        normalizeText(
            params.get('theme')
        )
        .toLowerCase();


    if (!careerDetailCareerId) {

        showPageError(
            '表示するキャリアが指定されていません。'
        );

        return;
    }


    try {

        careerDetailIsLoggedIn =
            await checkCareerDetailLoginStatus();


        const response =
            await fetch(
                `/career-detail/${encodeURIComponent(careerDetailCareerId)}`,
                {
                    method: 'GET',

                    headers: {
                        Accept: 'application/json'
                    },

                    credentials: 'include'
                }
            );


        if (!response.ok) {

            throw new Error(
                'キャリア情報を取得できませんでした。'
            );
        }


        const data =
            await response.json();


        const companies =
            Array.isArray(
                data.companies
            )
                ? sortCompaniesChronologically(
                    data.companies
                )
                : [];


        const decisions =
            Array.isArray(
                data.career_decisions
            )
                ? sortDecisionsNewestFirst(
                    data.career_decisions
                )
                : [];


        careerDetailPrimaryDecision =
            selectPrimaryDecision(
                decisions,
                careerDetailDecisionId
            );
        
        updateCareerDetailSeo(
                data,
                careerDetailPrimaryDecision
            );


        // ====================================================
        // Career Story View
        // ====================================================

        const hasCareerStory =
            companies.length > 0
            ||
            decisions.length > 0;


        if (hasCareerStory) {

            incrementCareerStoryView(
                careerDetailCareerId
            );


            if (
                typeof gtag
                ===
                'function'
            ) {

                gtag(
                    'event',
                    'career_story_view',
                    {
                        career_id:
                            careerDetailCareerId,

                        decision_id:
                            careerDetailPrimaryDecision?.id
                            || '',

                        theme:
                            careerDetailTheme
                            || '',

                        login_status:
                            careerDetailIsLoggedIn
                                ? 'logged_in'
                                : 'guest'
                    }
                );
            }
        }


        // ====================================================
        // Render
        // ====================================================

        configureCareerDetailNavigation();


        renderPersonSnapshot(data, companies);


        renderCareerEntryProfile(data, companies);


        renderDecisionHero(
            careerDetailPrimaryDecision
        );


        renderDecisionProcess(
            careerDetailPrimaryDecision
        );


        renderAfterChoice(
            careerDetailPrimaryDecision,
            companies
        );


        renderLookingBack(
            careerDetailPrimaryDecision
        );
        
        
        renderCareerTalk(
            data.career_talk
        );
        
        
        renderCareerJourney(
            companies
        );


        const authorDetails = document.querySelector('.career-reading-author');

        if (authorDetails) {
            const hasSnapshot = !getElement('career-current-snapshot').hidden;
            const hasJourney = !getElement('career-journey-section').hidden;

            authorDetails.hidden = !(hasSnapshot || hasJourney);
        }


        renderOtherDecisions(
            decisions,
            careerDetailPrimaryDecision
        );


        updateCareerAccessUI();


    } catch (error) {

        console.error(
            'Career Detail initialization error:',
            error
        );


        showPageError(
            'キャリア情報の読み込みに失敗しました。'
        );
    }
}


// ============================================================
// 2. Login
// ============================================================

async function checkCareerDetailLoginStatus() {

    try {

        const response =
            await fetch(
                '/check-login-status/',
                {
                    method:
                        'GET',

                    headers: {
                        Accept:
                            'application/json'
                    },

                    credentials:
                        'include'
                }
            );


        return response.ok;


    } catch (error) {

        return false;
    }
}


// ============================================================
// 3. Decision Selection
// ============================================================

function selectPrimaryDecision(
    decisions,
    requestedDecisionId
) {

    if (
        !Array.isArray(
            decisions
        )
        ||
        decisions.length === 0
    ) {

        return null;
    }


    if (requestedDecisionId) {

        const requested =
            decisions.find(
                decision =>
                    String(
                        decision.id
                    )
                    ===
                    String(
                        requestedDecisionId
                    )
            );


        if (requested) {
            return requested;
        }
    }


    // decision_id がない既存URLとの互換
    return decisions[0];
}


// ============================================================
// 3-A. Career Detail SEO
// ============================================================

function updateCareerDetailSeo(
    data,
    decision
) {

    if (
        !careerDetailCareerId
        ||
        !decision
    ) {

        return;

    }


    const canonicalUrl =
        createCareerDetailCanonicalUrl(
            decision
        );


    const pageTitle =
        createCareerDetailSeoTitle(
            decision
        );


    const description =
        createCareerDetailSeoDescription(
            data,
            decision
        );


    // --------------------------------------------------------
    // Title
    // --------------------------------------------------------

    document.title =
        pageTitle;


    const titleElement =
        document.getElementById(
            'career-detail-page-title'
        );


    if (titleElement) {

        titleElement.textContent =
            pageTitle;

    }


    // --------------------------------------------------------
    // Meta Description
    // --------------------------------------------------------

    setMetaContent(
        'career-detail-meta-description',
        description
    );


    // --------------------------------------------------------
    // OGP
    // --------------------------------------------------------

    setMetaContent(
        'career-detail-og-title',
        pageTitle
    );


    setMetaContent(
        'career-detail-og-description',
        description
    );


    setMetaContent(
        'career-detail-og-url',
        canonicalUrl
    );


    // --------------------------------------------------------
    // Index / Noindex
    // --------------------------------------------------------

    const robots =
        document.getElementById(
            'career-detail-robots'
        );


    if (robots) {

        robots.setAttribute(
            'content',
            'index,follow,max-image-preview:large'
        );

    }


    const canonical =
        document.getElementById(
            'career-detail-canonical'
        );


    if (canonical) {

        canonical.setAttribute(
            'href',
            canonicalUrl
        );

    }


    // --------------------------------------------------------
    // Structured Data
    // --------------------------------------------------------

    updateCareerDetailStructuredData(
        decision,
        canonicalUrl
    );

}



// ============================================================
// SEO Title / Description
// 公開された意思決定の文章だけを使い、選択の種類は推測しません。
// ============================================================

// 短いタイトルに迷いを補足する編集ルール。Googleの基準ではありません。
const CAREER_SEO_SHORT_TITLE_LENGTH = 20;
const CAREER_SEO_TITLE_LENGTH = 48;

// 抜粋の編集上限。検索結果での表示文字数を保証するものではありません。
const CAREER_SEO_DESCRIPTION_LENGTH = 220;

function careerSeoText(value) {
    return normalizeDisplayText(value).replace(/\s+/gu, ' ').trim();
}

function careerSeoFirstSentence(value, count = 1) {
    return careerSeoText(value)
        .split(/[。！？!?]|\.(?=\s|$)/u)
        .map(sentence => sentence.trim())
        .filter(Boolean)
        .slice(0, count)
        .join('。');
}

function careerSeoLimit(value, limit) {
    const text = careerSeoText(value);
    const characters = Array.from(text);

    return characters.length > limit
        ? `${characters.slice(0, limit - 1).join('').trimEnd()}…`
        : text;
}

function createCareerDetailSeoTitle(decision) {
    const enteredTitle = careerSeoText(decision?.title);
    const dilemma = careerSeoFirstSentence(decision?.dilemma_text);
    const trigger = careerSeoFirstSentence(decision?.trigger_text);

    let sourceTitle = enteredTitle || dilemma || trigger
        || createDecisionHeroTitle(decision);

    if (
        enteredTitle
        && Array.from(enteredTitle).length < CAREER_SEO_SHORT_TITLE_LENGTH
        && dilemma
        && !enteredTitle.includes(dilemma)
    ) {
        sourceTitle = `${enteredTitle}｜${dilemma}`;
    }

    const path = getDecisionPath(decision?.decision_type);
    const suffixes = {
        change: '転職を選んだ理由',
        stay: '今の会社に残った理由',
        internal: '社内異動を選んだ理由'
    };

    const suffix = suffixes[path.key] || 'キャリアの意思決定';

    return `${careerSeoLimit(sourceTitle, CAREER_SEO_TITLE_LENGTH)}`
        + `｜${suffix} - Career GPS`;
}

function createCareerDetailSeoDescription(data, decision) {
    // dataは呼び出し互換用。職種・会社・非公開情報はここでは使いません。
    const parts = [];
    const seen = new Set();
    const title = careerSeoText(decision?.title);

    if (title) {
        parts.push(title.replace(/[。！？!?]+$/u, ''));
        seen.add(careerSeoFirstSentence(title));
    }

    const publicExcerpts = [
        ['迷い：', decision?.dilemma_text, 1],
        ['重視したこと：', decision?.priority_text, 2],
        ['きっかけ：', decision?.trigger_text, 1]
    ];

    for (const [label, value, count] of publicExcerpts) {
        const sentence = careerSeoFirstSentence(value, count);

        if (!sentence || seen.has(sentence) || title.includes(sentence)) {
            continue;
        }

        // ごく短い断片だけが末尾に残る場合は、新たな項目を追加しません。
        const used = Array.from(`${parts.join('。')}。`).length;

        if (parts.length && CAREER_SEO_DESCRIPTION_LENGTH - used < 20) {
            break;
        }

        parts.push(`${label}${sentence}`);
        seen.add(sentence);

        if (
            Array.from(`${parts.join('。')}。`).length
            >= CAREER_SEO_DESCRIPTION_LENGTH
        ) {
            break;
        }
    }

    const description = parts.length
        ? `${parts.join('。')}。`
        : 'キャリアのきっかけ・迷い・判断軸を、公開された経験から紹介します。';

    return careerSeoLimit(description, CAREER_SEO_DESCRIPTION_LENGTH);
}


// ============================================================
// SEO Canonical URL
// ============================================================

function createCareerDetailCanonicalUrl(
    decision
) {

    const url =
        new URL(
            '/Career_detail.html',
            window.location.origin
        );


    url.searchParams.set(
        'id',
        careerDetailCareerId
    );


    if (
        decision?.id !== null
        &&
        decision?.id !== undefined
        &&
        String(
            decision.id
        ).trim()
    ) {

        url.searchParams.set(
            'decision_id',
            String(
                decision.id
            )
        );

    }


    /*
     * themeは付けない。
     *
     * ?theme=change
     * ?theme=income
     *
     * など入口が違っても、
     * 同じDecisionならcanonicalは同一。
     */

    return url.toString();

}


// ============================================================
// SEO Meta Helper
// ============================================================

function setMetaContent(
    id,
    value
) {

    const element =
        document.getElementById(
            id
        );


    if (
        !element
        ||
        !value
    ) {

        return;

    }


    element.setAttribute(
        'content',
        value
    );

}


// ============================================================
// Structured Data
// ============================================================

function updateCareerDetailStructuredData(
    decision,
    canonicalUrl
) {

    const script =
        document.getElementById(
            'career-detail-structured-data'
        );


    if (!script) {

        return;

    }


    const decisionName =
        createDecisionHeroTitle(
            decision
        );


    const structuredData = {

        '@context':
            'https://schema.org',

        '@type':
            'BreadcrumbList',

        itemListElement: [

            {
                '@type':
                    'ListItem',

                position:
                    1,

                name:
                    'ホーム',

                item:
                    `${window.location.origin}/Home.html`
            },

            {
                '@type':
                    'ListItem',

                position:
                    2,

                name:
                    'Career GPS',

                item:
                    `${window.location.origin}/Career_overview.html`
            },

            {
                '@type':
                    'ListItem',

                position:
                    3,

                name:
                    decisionName,

                item:
                    canonicalUrl
            }

        ]

    };


    script.textContent =
        JSON.stringify(
            structuredData
        );

}


// ============================================================
// 4. Decision Path
// ============================================================

function getDecisionPath(
    decisionType
) {

    const type =
        normalizeDisplayText(
            decisionType
        );


    if (
        type
        ===
        '転職'
    ) {

        return {
            key:
                'change',

            label:
                '転職した'
        };
    }


    if (
        type === '現職継続'
        ||
        type === '継続'
        ||
        type === '残留'
        ||
        type === '現職に残る'
    ) {

        return {
            key:
                'stay',

            label:
                '残った'
        };
    }


    if (
        type
        ===
        '異動'
    ) {

        return {
            key:
                'internal',

            label:
                '社内異動した'
        };
    }


    return {
        key:
            'other',

        label:
            type
            ||
            'その他'
    };
}


// ============================================================
// 5. Hero Title
// ============================================================

function createDecisionHeroTitle(
    decision
) {

    if (!decision) {

        return (
            'キャリアの意思決定'
        );
    }


    // --------------------------------------------------------
    // まずユーザーが入力したタイトル
    // --------------------------------------------------------

    const title =
        normalizeDisplayText(
            decision.title
        );


    if (title) {

        return truncateText(
            title,
            54
        );
    }


    // --------------------------------------------------------
    // タイトル未入力の場合
    // --------------------------------------------------------

    const type =
        normalizeDisplayText(
            decision.decision_type
        );


    const path =
        getDecisionPath(
            type
        );


    if (
        path.key
        ===
        'change'
    ) {

        return (
            '転職という選択'
        );
    }


    if (
        path.key
        ===
        'stay'
    ) {

        return (
            '今の会社に残るという選択'
        );
    }


    if (
        path.key
        ===
        'internal'
    ) {

        return (
            '社内で新しい道を選んだ'
        );
    }


    // 「その他という選択」は表示しない
    const genericTypes = [
        'その他',
        'other',
        'others'
    ];


    if (
        type
        &&
        !genericTypes.includes(
            type.toLowerCase()
        )
    ) {

        return truncateText(
            `${type}という選択`,
            54
        );
    }


    return (
        'キャリアの意思決定'
    );
}


// ============================================================
// 6. Navigation
// ============================================================

function configureCareerDetailNavigation() {
    const url = careerDetailTheme
        ? `Career_overview.html?theme=${encodeURIComponent(careerDetailTheme)}`
        : 'Career_overview.html';

    const back = getElement('career-detail-back-link');

    if (back) {
        back.href = url;
    }

    const label = getElement('career-detail-back-label');

    if (label) {
        label.textContent = 'ほかの体験談を探す';
    }

    const next = getElement('career-next-story-link');

    if (next) {
        next.href = url;
        next.textContent = 'ほかの人の体験談を探す →';
    }
}


// ============================================================
// 7. Person / Current Snapshot
// ============================================================

function renderPersonSnapshot(data, companies) {
    const snapshot = getElement('career-current-snapshot');
    if (!snapshot) return;

    const latestCompany = getLatestCompany(companies);
    const latestPoint = getLatestCareerPoint(companies);
    const careerYears = calculateCareerYears(companies);

    const items = [
        {
            label: '現在の勤務先',
            value: normalizeDisplayText(latestCompany?.name)
        },
        {
            label: '現在の職種',
            value: normalizeDisplayText(data.profession)
        },
        {
            label: 'キャリア歴',
            value: careerYears === null
                ? ''
                : careerYears === 0 ? '1年未満' : `約${careerYears}年`
        },
        {
            label: '年収レンジ',
            value: isAvailableValue(latestPoint?.salary)
                ? normalizeDisplayText(latestPoint.salary)
                : ''
        },
        {
            label: '仕事満足度',
            value: isAvailableValue(latestPoint?.satisfaction_level)
                ? formatSatisfaction(latestPoint.satisfaction_level)
                : ''
        }
    ].filter(item => isAvailableValue(item.value));

    snapshot.innerHTML = items.map(item => `
        <div class="snapshot-item">
            <span class="snapshot-item__label">
                ${escapeHTML(item.label)}
            </span>
            <strong class="snapshot-item__value">
                ${escapeHTML(String(item.value))}
            </strong>
        </div>
    `).join('');

    snapshot.hidden = !items.length;

    const label = document.querySelector('.career-entry__detail-label');
    if (label) label.hidden = !items.length;
}


// ============================================================
// 8. Person Helpers
// ============================================================

function getCareerDisplayName(
    rawName,
    ageDecade,
    profession
) {

    if (
        rawName
        &&
        !looksLikeEmail(
            rawName
        )
    ) {

        return rawName;
    }


    const parts = [];


    if (ageDecade) {

        parts.push(
            ageDecade
        );
    }


    if (profession) {

        parts.push(
            profession
        );
    }


    return (
        parts.join('｜')
        ||
        rawName
        ||
        'Career Story'
    );
}


// ============================================================
// 9. Decision Hero
// ============================================================

// ============================================================
// 人物カード用アイコン
// ============================================================

function renderCareerEntryProfile(data, companies) {
    const age = getAgeDecade(data.age);
    const profession = normalizeDisplayText(data.profession);

    const facts = [
        isAvailableValue(age) ? `現在${age}` : '',
        isAvailableValue(profession)
            ? `現在の職種：${profession}`
            : '',
        companies.length ? `経験${companies.length}社` : ''
    ].filter(Boolean);

    const container = getElement('career-entry-facts');

    if (container) {
        container.innerHTML = facts.map(value =>
            `<span class="career-entry__fact">${escapeHTML(value)}</span>`
        ).join('');

        container.hidden = !facts.length;
    }

    const name = getCareerDisplayName(
        looksLikeEmail(data.name)
            ? ''
            : normalizeDisplayText(data.name),
        age,
        profession
    );

    getElement('career-person-title').textContent = name;
    getElement('career-avatar').textContent =
        Array.from(name)[0] || '?';
}

function renderDecisionHero(decision) {
    getElement('career-decision-hero-title').textContent =
        normalizeDisplayText(decision?.title)
        || createDecisionHeroTitle(decision);

    const context = [
        formatDecisionDate(decision?.occurred_at),
        ...[
            decision?.company_name,
            decision?.department,
            decision?.position
        ]
            .map(normalizeDisplayText)
            .filter(isAvailableValue)
    ].filter(Boolean);

    const element = getElement('career-decision-context');

    element.textContent = context.length
        ? `選択当時：${context.join(' / ')}`
        : '';

    element.hidden = !context.length;

    getElement('career-entry-heading').dataset.readingExpanded =
        'false';

    queueCareerReadingLayout();
}


// ============================================================
// 比較：原文から確認できる二択だけを表示
// ============================================================

function getCareerReadingComparison(decision) {
    const dilemma = normalizeDisplayText(decision.dilemma_text);
    const path = getDecisionPath(decision.decision_type);

    const pair = dilemma.match(
        /^([^、，,。！？\n]{2,48}?)か[、，,／/]\s*([^、，,。！？\n]{2,48}?)か(?=迷|悩|考|検討|決|という|[、。！？\s]|$)/u
    );

    const classify = text => {
        if (/^転職(?:する)?$/u.test(text)) {
            return 'change';
        }

        if (
            /^(?:(?:今|現在)の(?:会社|職場)|現職)に(?:残る|留まる)$/u.test(text)
        ) {
            return 'stay';
        }

        if (
            /^(?:社内で|社内|他部署へ|別の部署へ)?異動(?:する)?$/u.test(text)
        ) {
            return 'internal';
        }

        return '';
    };

    if (pair) {
        const labels = pair.slice(1).map(text => text.trim());
        const keys = labels.map(classify);

        if (
            keys.every(Boolean)
            && keys[0] !== keys[1]
            && keys.includes(path.key)
        ) {
            return labels.map((label, index) => ({
                label,
                description: '',
                selected: keys[index] === path.key
            }));
        }
    }

    // 二択が確認できない記事では、選択肢を補作しない。
    if (isAvailableValue(dilemma) && path.key !== 'other') {
        return [
            {
                label: '当時の迷い',
                description: dilemma,
                selected: false
            },
            {
                label: '実際の選択',
                description: path.label,
                selected: true
            }
        ];
    }

    return [];
}


// ============================================================
// 本文：迷い → 判断軸 → きっかけ → 登録後の決め手
// ============================================================

function renderDecisionProcess(decision) {
    const section = getElement('career-turning-section');
    const container = getElement('career-turning-list');
    const comparison = getElement('career-reading-options');

    container.innerHTML = '';
    comparison.innerHTML = '';
    comparison.hidden = true;
    comparison.parentElement.hidden = true;

    if (!decision) {
        section.hidden = true;
        return;
    }

    const options = getCareerReadingComparison(decision);

    if (options.length) {
        comparison.innerHTML = `
            <h2 class="career-reading-options__title">
                このときの選択
            </h2>
    
            <div class="career-reading-options__columns">
                ${options.map(option => `
                    <div class="career-reading-option${
                        option.selected ? ' is-selected' : ''
                    }">
                        ${option.selected
                            ? '<span class="career-reading-option__badge">選んだ道</span>'
                            : ''}
    
                        <h3>${escapeHTML(option.label)}</h3>
    
                        ${option.description
                            ? `<p>${escapeHTML(option.description)}</p>`
                            : ''}
                    </div>
                `).join('')}
            </div>
        `;
    
        comparison.hidden = false;
        comparison.parentElement.hidden = false;
    }

    const steps = [
        {
            key: 'dilemma',
            question: '何に迷った？',
            value: decision.dilemma_text
        },
        {
            key: 'priority',
            question: '何を大切にした？',
            value: decision.priority_text
        },
        {
            key: 'trigger',
            question: 'なぜ、この選択を考えた？',
            value: decision.trigger_text
        }
    ].filter(step => isAvailableValue(step.value));

    const hasMainText = steps.some(step => step.key !== 'trigger');
    let number = 0;

    const card = (step, id = '') => {
        number++;
    
        const moreLabel = {
            dilemma: '迷いを詳しく読む',
            priority: '判断軸を詳しく読む',
            trigger: 'きっかけを詳しく読む',
            final: '決め手を詳しく読む'
        }[step.key] || '詳しく読む';
    
        return `
            <section
                class="career-reading-block"
                ${id ? `id="${id}"` : ''}
                data-reading-disclosure
                data-reading-more="${moreLabel}"
            >
                <span class="career-reading-number" aria-hidden="true">
                    ${String(number).padStart(2, '0')}
                </span>
    
                <div class="career-reading-block__content">
                    <h2 class="career-reading-question">
                        ${step.question}
                    </h2>
    
                    <p
                        class="career-reading-copy is-collapsed"
                        id="career-reading-${step.key}"
                        data-reading-text
                    >${escapeHTML(normalizeDisplayText(step.value))}</p>
                </div>
    
                <button
                    type="button"
                    class="career-reading-toggle"
                    data-reading-toggle
                    aria-controls="career-reading-${step.key}"
                    aria-expanded="false"
                    hidden
                >${moreLabel}</button>
            </section>
        `;
    };

    container.innerHTML = steps.map(step => {
        if (
            step.key === 'trigger'
            && hasMainText
            && !careerDetailIsLoggedIn
        ) {
            return `
                <details class="career-reading-background">
                    <summary>きっかけを読む</summary>

                    <p class="career-reading-copy">${
                        escapeHTML(normalizeDisplayText(step.value))
                    }</p>
                </details>
            `;
        }

        return card(step);
    }).join('');

    if (
        careerDetailIsLoggedIn
        && isAvailableValue(decision.final_reason)
    ) {
        container.insertAdjacentHTML(
            'beforeend',
            card(
                {
                    key: 'final',
                    question: '最後の決め手は？',
                    value: decision.final_reason
                },
                'career-reading-continuation'
            )
        );
    }

    section.hidden = !container.innerHTML;

    queueCareerReadingLayout();
}


// ============================================================
// 長文の開閉：原文を保持して、表示する行数を切り替える
// ============================================================

let careerReadingFrame = 0;

function queueCareerReadingLayout() {
    if (careerReadingFrame) return;

    careerReadingFrame = window.requestAnimationFrame(() => {
        careerReadingFrame = 0;

        document
            .querySelectorAll('[data-reading-disclosure]')
            .forEach(wrapper => {
                const text =
                    wrapper.querySelector('[data-reading-text]');

                const button =
                    wrapper.querySelector('[data-reading-toggle]');

                if (
                    !text
                    || !button
                    || !text.getClientRects().length
                ) {
                    return;
                }

                const expanded =
                    wrapper.dataset.readingExpanded === 'true';

                text.classList.toggle('is-collapsed', !expanded);

                const overflows =
                    text.scrollHeight > text.clientHeight + 1;

                button.hidden = !expanded && !overflows;

                if (!expanded && !overflows) {
                    text.classList.remove('is-collapsed');
                }

                button.setAttribute('aria-expanded', String(expanded));

                button.textContent = expanded
                    ? '短く表示'
                    : wrapper.dataset.readingMore || '詳しく読む';

                button.onclick = () => {
                    wrapper.dataset.readingExpanded =
                        String(!expanded);

                    queueCareerReadingLayout();
                };
            });
    });
}

window.addEventListener(
    'resize',
    queueCareerReadingLayout,
    {passive: true}
);

if (document.fonts) {
    document.fonts.ready.then(queueCareerReadingLayout);
}


// ============================================================
// 11. After the Choice
// ============================================================

function renderAfterChoice(decision, companies) {
    const section = getElement('career-outcome-section');

    if (!section) {
        return;
    }

    // 未ログインの場合は、結果欄を表示しない
    if (!careerDetailIsLoggedIn) {
        section.hidden = true;
        return;
    }

    const hasStory = renderAfterChoiceStory(decision);

    const hasOutcome = renderCareerOutcomeData(
        companies,
        decision
    );

    section.hidden = !(hasStory || hasOutcome);
}


// ============================================================
// 12. After the Choice - Story
// ============================================================

function renderAfterChoiceStory(
    decision
) {

    const story =
        getElement(
            'career-after-choice-story'
        );


    const resultWrapper =
        getElement(
            'career-after-choice-result-wrapper'
        );


    const result =
        getElement(
            'career-after-choice-result'
        );


    const unexpectedWrapper =
        getElement(
            'career-after-choice-unexpected-wrapper'
        );


    const unexpected =
        getElement(
            'career-after-choice-unexpected'
        );


    const learningWrapper =
        getElement(
            'career-after-choice-learning-wrapper'
        );


    const learning =
        getElement(
            'career-after-choice-learning'
        );


    if (!story) {

        return false;
    }


    // Result / Unexpected / Learning は
    // 登録後の価値として扱う。

    if (
        !decision
        ||
        !careerDetailIsLoggedIn
    ) {

        story.hidden =
            true;


        return false;
    }


    const resultText =
        normalizeDisplayText(
            decision.result_text
        );


    const unexpectedText =
        normalizeDisplayText(
            decision.unexpected_result
        );


    const learningText =
        normalizeDisplayText(
            decision.learning_text
        );


    const hasResult =
        Boolean(
            resultText
        );


    const hasUnexpected =
        Boolean(
            unexpectedText
        );


    const hasLearning =
        Boolean(
            learningText
        );


    setTextBlock(
        resultWrapper,
        result,
        resultText
    );


    setTextBlock(
        unexpectedWrapper,
        unexpected,
        unexpectedText
    );


    setTextBlock(
        learningWrapper,
        learning,
        learningText
    );


    const hasStory =
        hasResult
        ||
        hasUnexpected
        ||
        hasLearning;


    story.hidden =
        !hasStory;


    return hasStory;
}


// ============================================================
// 13. Career Outcome Data
// ============================================================

function renderCareerOutcomeData(
    companies,
    decision
) {

    const kpis =
        getElement(
            'career-outcome-kpis'
        );


    const comparison =
        getElement(
            'career-outcome-comparison'
        );


    const chartWrapper =
        getElement(
            'career-outcome-chart-wrapper'
        );


    const lock =
        getElement(
            'career-outcome-lock'
        );


    if (!kpis) {

        return false;
    }


    const points =
        createCareerOutcomePoints(
            companies
        );


    if (
        points.length
        ===
        0
    ) {

        kpis.innerHTML =
            '';


        if (comparison) {

            comparison.hidden =
                true;


            comparison.innerHTML =
                '';
        }


        if (chartWrapper) {

            chartWrapper.hidden =
                true;
        }


        if (lock) {

            lock.hidden =
                true;
        }


        destroyCareerOutcomeChart();


        return false;
    }


    const latestPoint =
        getLatestCareerPointFromPoints(
            points
        );


    const kpiItems = [];


    if (
        latestPoint
        &&
        isAvailableValue(
            latestPoint.salary
        )
    ) {

        kpiItems.push({
            label:
                '現在の年収レンジ',

            value:
                normalizeDisplayText(
                    latestPoint.salary
                )
        });
    }


    if (
        latestPoint
        &&
        isAvailableValue(
            latestPoint.satisfaction_level
        )
    ) {

        kpiItems.push({
            label:
                '現在の仕事満足度',

            value:
                formatSatisfaction(
                    latestPoint.satisfaction_level
                )
        });
    }


    kpis.innerHTML =
        kpiItems
            .map(
                item => `

                    <div class="outcome-kpi">

                        <span class="outcome-kpi__label">
                            ${escapeHTML(item.label)}
                        </span>

                        <strong class="outcome-kpi__value">
                            ${
                                escapeHTML(
                                    String(item.value)
                                )
                            }
                        </strong>

                    </div>

                `
            )
            .join('');


    renderOutcomeComparison(
        comparison,
        points,
        decision
    );


    renderOutcomeTrend(
        chartWrapper,
        points
    );


    if (lock) {

        lock.hidden =
            true;
    }


    return true;
}


// ============================================================
// 14. Before / After
// ============================================================

function renderOutcomeComparison(
    container,
    points,
    decision
) {

    if (!container) {

        return;
    }


    const pair =
        getBeforeAfterPoints(
            points,
            decision
        );


    if (
        !pair.before
        ||
        !pair.after
    ) {

        container.hidden =
            true;


        container.innerHTML =
            '';


        return;
    }


    container.innerHTML = `

        <div class="career-outcome-comparison__column">

            <p class="career-outcome-comparison__eyebrow">
                BEFORE
            </p>

            <h3 class="career-outcome-comparison__title">
                選択前
            </h3>

            ${
                createOutcomeComparisonValue(
                    '年収',
                    pair.before.salary
                )
            }

            ${
                createOutcomeComparisonValue(
                    '仕事満足度',

                    isAvailableValue(
                        pair.before.satisfaction_level
                    )
                        ? formatSatisfaction(
                            pair.before.satisfaction_level
                        )
                        : ''
                )
            }

        </div>


        <div class="career-outcome-comparison__arrow">
            →
        </div>


        <div
            class="
                career-outcome-comparison__column
                career-outcome-comparison__column--after
            "
        >

            <p class="career-outcome-comparison__eyebrow">
                AFTER
            </p>

            <h3 class="career-outcome-comparison__title">
                選択後
            </h3>

            ${
                createOutcomeComparisonValue(
                    '年収',
                    pair.after.salary
                )
            }

            ${
                createOutcomeComparisonValue(
                    '仕事満足度',

                    isAvailableValue(
                        pair.after.satisfaction_level
                    )
                        ? formatSatisfaction(
                            pair.after.satisfaction_level
                        )
                        : ''
                )
            }

        </div>

    `;


    container.hidden =
        false;
}


function createOutcomeComparisonValue(
    label,
    value
) {

    if (
        !isAvailableValue(
            value
        )
    ) {

        return '';
    }


    return `

        <div class="career-outcome-comparison__value">

            <span>
                ${escapeHTML(label)}
            </span>

            <strong>
                ${
                    escapeHTML(
                        normalizeDisplayText(
                            value
                        )
                    )
                }
            </strong>

        </div>

    `;
}


// ============================================================
// 15. Before / After Point Selection
// ============================================================

function getBeforeAfterPoints(
    points,
    decision
) {

    if (
        !Array.isArray(
            points
        )
        ||
        points.length < 2
    ) {

        return {
            before:
                null,

            after:
                null
        };
    }


    const decisionDate =
        getSortableDate(
            decision?.occurred_at
        );


    if (
        decisionDate
        >
        0
    ) {

        const beforeCandidates =
            points.filter(
                point => {

                    const pointDate =
                        getPointSortableDate(
                            point
                        );


                    return (
                        pointDate > 0
                        &&
                        pointDate <= decisionDate
                    );
                }
            );


        const afterCandidates =
            points.filter(
                point =>
                    getPointSortableDate(
                        point
                    )
                    >
                    decisionDate
            );


        const before =
            beforeCandidates.length > 0
                ? beforeCandidates[
                    beforeCandidates.length - 1
                ]
                : null;


        const after =
            afterCandidates.length > 0
                ? afterCandidates[0]
                : null;


        if (
            before
            &&
            after
        ) {

            return {
                before,
                after
            };
        }
    }


    // Decision日時との紐付けが取れない場合のFallback

    return {
        before:
            points[0],

        after:
            points[
                points.length - 1
            ]
    };
}


// ============================================================
// 16. Outcome Trend
// ============================================================

function renderOutcomeTrend(
    chartWrapper,
    points
) {

    if (!chartWrapper) {

        return;
    }


    const satisfactionPoints =
        points.filter(
            point =>
                parseSatisfaction(
                    point.satisfaction_level
                )
                !==
                null
        );


    // ========================================================
    // 比較できる履歴が不足
    // ========================================================

    if (
        satisfactionPoints.length
        <
        2
    ) {

        destroyCareerOutcomeChart();


        setOutcomeWrapperCompact(
            chartWrapper
        );


        chartWrapper.innerHTML = `

            <div class="career-outcome-empty">

                <p class="career-outcome-empty__label">
                    CURRENT STATUS
                </p>

                <p class="career-outcome-empty__text">
                    現在は比較できる仕事満足度の履歴が十分ではありません。
                </p>

                <p class="career-outcome-empty__sub">
                    過去の役割履歴が増えると、
                    変化を時系列で確認できます。
                </p>

            </div>

        `;


        chartWrapper.hidden =
            false;


        return;
    }


    // ========================================================
    // Guest
    // ========================================================

    if (
        !careerDetailIsLoggedIn
    ) {

        destroyCareerOutcomeChart();


        setOutcomeWrapperCompact(
            chartWrapper
        );


        chartWrapper.innerHTML = `

            <div class="career-outcome-guest">

                <div class="career-outcome-guest__icon">
                    🔒
                </div>

                <p class="career-outcome-guest__title">
                    選択後の変化を詳しく見る
                </p>

                <p class="career-outcome-guest__text">
                    仕事満足度がキャリアの変化とともに
                    どう動いたのかを確認できます。
                </p>

                <a
                    href="/Register.html"
                    class="career-outcome-guest__cta"
                >
                    無料で続きを見る
                </a>

            </div>

        `;


        chartWrapper.hidden =
            false;


        return;
    }


    // ========================================================
    // Logged in
    // ========================================================

    restoreCareerOutcomeCanvas();


    resetOutcomeWrapperForChart(
        chartWrapper
    );


    renderCareerOutcomeChart(
        satisfactionPoints
    );
}


// ============================================================
// 17. Outcome Wrapper
// ============================================================

function setOutcomeWrapperCompact(
    wrapper
) {

    wrapper.classList.add(
        'is-compact'
    );


    wrapper.style.height =
        'auto';


    wrapper.style.minHeight =
        '0';
}


function resetOutcomeWrapperForChart(
    wrapper
) {

    wrapper.classList.remove(
        'is-compact'
    );


    wrapper.style.height =
        '';


    wrapper.style.minHeight =
        '';
}


// ============================================================
// 18. Career Outcome Points
// ============================================================

function createCareerOutcomePoints(
    companies
) {

    if (
        !Array.isArray(
            companies
        )
    ) {

        return [];
    }


    const points = [];


    companies.forEach(
        company => {

            const roles =
                Array.isArray(
                    company.roles
                )
                    ? company.roles
                    : [];


            const validRoles =
                roles.filter(
                    role =>
                        isAvailableValue(
                            role.salary
                        )
                        ||
                        isAvailableValue(
                            role.satisfaction_level
                        )
                );


            // ------------------------------------------------
            // Role履歴がある場合
            // ------------------------------------------------

            if (
                validRoles.length
                >
                0
            ) {

                validRoles.forEach(
                    (
                        role,
                        roleIndex
                    ) => {

                        points.push({

                            type:
                                'role',

                            companyId:
                                company.id,

                            company:
                                normalizeDisplayText(
                                    company.name
                                )
                                ||
                                '勤務先',

                            roleId:
                                role.id,

                            role:
                                normalizeDisplayText(
                                    role.position
                                )
                                ||
                                normalizeDisplayText(
                                    role.job_category
                                )
                                ||
                                `役割${roleIndex + 1}`,

                            department:
                                normalizeDisplayText(
                                    role.department
                                ),

                            start:
                                normalizeDateValue(
                                    role.start_period
                                ),

                            end:
                                normalizeDateValue(
                                    role.end_period
                                ),

                            startYear:
                                getYearFromDate(
                                    role.start_period
                                )
                                ||
                                normalizeYearValue(
                                    company.startYear
                                ),

                            endYear:
                                getYearFromDate(
                                    role.end_period
                                )
                                ||
                                normalizeYearValue(
                                    company.endYear
                                ),

                            salary:
                                role.salary,

                            satisfaction_level:
                                role.satisfaction_level,

                            displayOrder:
                                Number(
                                    role.display_order
                                )

                        });
                    }
                );


                return;
            }


            // ------------------------------------------------
            // Role履歴がない場合はCompany値
            // ------------------------------------------------

            if (
                isAvailableValue(
                    company.salary
                )
                ||
                isAvailableValue(
                    company.satisfaction_level
                )
            ) {

                points.push({

                    type:
                        'company',

                    companyId:
                        company.id,

                    company:
                        normalizeDisplayText(
                            company.name
                        )
                        ||
                        '勤務先',

                    roleId:
                        null,

                    role:
                        normalizeDisplayText(
                            company.position
                        )
                        ||
                        normalizeDisplayText(
                            company.job_category
                        ),

                    department:
                        normalizeDisplayText(
                            company.department
                        ),

                    start:
                        normalizeDateValue(
                            company.work_start_period
                        ),

                    end:
                        normalizeDateValue(
                            company.work_end_period
                        ),

                    startYear:
                        normalizeYearValue(
                            company.startYear
                        ),

                    endYear:
                        normalizeYearValue(
                            company.endYear
                        ),

                    salary:
                        company.salary,

                    satisfaction_level:
                        company.satisfaction_level,

                    displayOrder:
                        0

                });
            }
        }
    );


    points.sort(
        compareCareerOutcomePoints
    );


    return points;
}


// ============================================================
// 19. Outcome Point Sorting
// ============================================================

function compareCareerOutcomePoints(
    a,
    b
) {

    const aDate =
        getPointSortableDate(
            a
        );


    const bDate =
        getPointSortableDate(
            b
        );


    if (
        aDate > 0
        &&
        bDate > 0
        &&
        aDate !== bDate
    ) {

        return (
            aDate
            -
            bDate
        );
    }


    return (
        Number(
            a.companyId
            ||
            0
        )
        -
        Number(
            b.companyId
            ||
            0
        )
    );
}


function getPointSortableDate(
    point
) {

    const date =
        getSortableDate(
            point?.start
        );


    if (
        date
        >
        0
    ) {

        return date;
    }


    const year =
        Number(
            point?.startYear
        );


    if (
        Number.isFinite(
            year
        )
    ) {

        return (
            new Date(
                year,
                0,
                1
            )
            .getTime()
        );
    }


    return 0;
}


// ============================================================
// 20. Latest Career Point
// ============================================================

function getLatestCareerPoint(
    companies
) {

    return (
        getLatestCareerPointFromPoints(
            createCareerOutcomePoints(
                companies
            )
        )
    );
}


function getLatestCareerPointFromPoints(
    points
) {

    if (
        !Array.isArray(
            points
        )
        ||
        points.length === 0
    ) {

        return null;
    }


    const currentPoints =
        points.filter(
            isCurrentCareerPoint
        );


    if (
        currentPoints.length
        >
        0
    ) {

        return (
            currentPoints[
                currentPoints.length - 1
            ]
        );
    }


    return (
        points[
            points.length - 1
        ]
    );
}


function isCurrentCareerPoint(
    point
) {

    const end =
        normalizeDisplayText(
            point?.end
        )
        .toLowerCase();


    const endYear =
        normalizeDisplayText(
            point?.endYear
        )
        .toLowerCase();


    if (
        [
            '現時点',
            '現在',
            'present'
        ]
        .includes(
            endYear
        )
    ) {

        return true;
    }


    if (
        end
        ||
        /^\d{4}$/.test(
            endYear
        )
    ) {

        return false;
    }


    return true;
}


// ============================================================
// 21. Satisfaction Chart
// ============================================================

function renderCareerOutcomeChart(
    points
) {

    const canvas =
        getElement(
            'career-outcome-chart'
        );


    const wrapper =
        getElement(
            'career-outcome-chart-wrapper'
        );


    if (
        !canvas
        ||
        typeof Chart === 'undefined'
    ) {

        if (wrapper) {

            wrapper.hidden =
                true;
        }


        return;
    }


    const validPoints =
        points.filter(
            point =>
                parseSatisfaction(
                    point.satisfaction_level
                )
                !==
                null
        );


    if (
        validPoints.length
        <
        2
    ) {

        destroyCareerOutcomeChart();

        return;
    }


    const labels =
        validPoints.map(
            createOutcomePointLabel
        );


    const satisfactionValues =
        validPoints.map(
            point =>
                parseSatisfaction(
                    point.satisfaction_level
                )
        );


    destroyCareerOutcomeChart();


    careerOutcomeChart =
        new Chart(
            canvas,
            {

                type:
                    'line',


                data: {

                    labels,


                    datasets: [

                        {
                            label:
                                '仕事満足度',

                            data:
                                satisfactionValues,

                            borderColor:
                                '#1d5f9e',

                            backgroundColor:
                                '#1d5f9e',

                            borderWidth:
                                2.4,

                            pointRadius:
                                5,

                            pointHoverRadius:
                                6,

                            pointBorderWidth:
                                2,

                            pointBackgroundColor:
                                '#ffffff',

                            pointBorderColor:
                                '#1d5f9e',

                            spanGaps:
                                true,

                            tension:
                                0
                        }

                    ]
                },


                options: {

                    responsive:
                        true,

                    maintainAspectRatio:
                        false,


                    interaction: {

                        mode:
                            'index',

                        intersect:
                            false
                    },


                    plugins: {

                        legend: {

                            position:
                                'top',

                            align:
                                'start',


                            labels: {

                                usePointStyle:
                                    true,

                                pointStyle:
                                    'circle',

                                boxWidth:
                                    8,

                                boxHeight:
                                    8,

                                padding:
                                    20,

                                color:
                                    '#637386',

                                font: {

                                    size:
                                        11,

                                    weight:
                                        '600'
                                }
                            }
                        },


                        tooltip: {

                            enabled:
                                true,


                            callbacks: {

                                title(context) {

                                    const index =
                                        context[0]
                                            ?.dataIndex;


                                    const point =
                                        validPoints[
                                            index
                                        ];


                                    if (!point) {

                                        return '';
                                    }


                                    return [
                                        point.company,
                                        point.role
                                    ]
                                    .filter(Boolean)
                                    .join(' / ');
                                },


                                label(context) {

                                    return (
                                        `満足度：`
                                        +
                                        `${context.parsed.y} / 5`
                                    );
                                }
                            }
                        }
                    },


                    scales: {

                        x: {

                            grid: {

                                display:
                                    false
                            },


                            border: {

                                display:
                                    false
                            },


                            ticks: {

                                color:
                                    '#637386',

                                font: {

                                    size:
                                        10
                                },

                                maxRotation:
                                    0,

                                minRotation:
                                    0,

                                autoSkip:
                                    false
                            }
                        },


                        y: {

                            min:
                                0,

                            max:
                                5.5,


                            grid: {

                                color:
                                    'rgba(13,39,68,0.07)'
                            },


                            border: {

                                display:
                                    false
                            },


                            ticks: {

                                stepSize:
                                    1,

                                color:
                                    '#8997a6',

                                font: {

                                    size:
                                        10
                                }
                            }
                        }
                    }
                }
            }
        );


    if (wrapper) {

        wrapper.hidden =
            false;
    }
}


function destroyCareerOutcomeChart() {

    if (careerOutcomeChart) {

        careerOutcomeChart.destroy();

        careerOutcomeChart =
            null;
    }
}


function restoreCareerOutcomeCanvas() {

    const wrapper =
        getElement(
            'career-outcome-chart-wrapper'
        );


    if (!wrapper) {

        return;
    }


    const existingCanvas =
        document.getElementById(
            'career-outcome-chart'
        );


    if (existingCanvas) {

        wrapper.hidden =
            false;


        return;
    }


    wrapper.innerHTML = `
        <canvas id="career-outcome-chart"></canvas>
    `;


    wrapper.hidden =
        false;
}


function createOutcomePointLabel(
    point
) {

    const start =
        point.start
            ? formatYearMonth(
                point.start
            )
            : (
                point.startYear
                    ? String(
                        point.startYear
                    )
                    : ''
            );


    const role =
        normalizeDisplayText(
            point.role
        );


    if (
        start
        &&
        role
    ) {

        return [
            start,
            role
        ];
    }


    return (
        start
        ||
        role
        ||
        normalizeDisplayText(
            point.company
        )
        ||
        'Career'
    );
}


// ============================================================
// 22. Looking Back
// ============================================================

function renderLookingBack(
    decision
) {

    const section =
        getElement(
            'career-looking-back-section'
        );


    const answerWrapper =
        getElement(
            'career-looking-back-answer-wrapper'
        );


    const answer =
        getElement(
            'career-looking-back-answer'
        );


    const reasonWrapper =
        getElement(
            'career-looking-back-reason-wrapper'
        );


    const reason =
        getElement(
            'career-looking-back-reason'
        );


    const messageSection =
        getElement(
            'career-message-section'
        );


    const message =
        getElement(
            'career-message'
        );


    const messageLock =
        getElement(
            'career-message-lock'
        );


    if (!section) {

        return;
    }


    // Looking Back自体を登録後の価値にする

    if (
        !decision
        ||
        !careerDetailIsLoggedIn
    ) {

        section.hidden =
            true;


        return;
    }


    const answerText =
        normalizeDisplayText(
            decision.same_choice_answer
        );


    const reasonText =
        normalizeDisplayText(
            decision.same_choice_reason
        );


    const adviceText =
        normalizeDisplayText(
            decision.advice_text
        );


    // --------------------------------------------------------
    // Same choice?
    // --------------------------------------------------------

    setTextBlock(
        answerWrapper,
        answer,
        answerText
    );


    // --------------------------------------------------------
    // Reason
    // --------------------------------------------------------

    setTextBlock(
        reasonWrapper,
        reason,
        reasonText
    );


    // --------------------------------------------------------
    // Advice to past self
    // --------------------------------------------------------

    if (
        messageSection
        &&
        message
    ) {

        if (adviceText) {

            message.innerHTML = `

                <p>
                    ${escapeHTML(adviceText)}
                </p>

            `;


            messageSection.hidden =
                false;

        } else {

            message.innerHTML =
                '';


            messageSection.hidden =
                true;
        }
    }


    if (messageLock) {

        messageLock.hidden =
            true;
    }


    const hasContent =
        Boolean(
            answerText
            ||
            reasonText
            ||
            adviceText
        );


    section.hidden =
        !hasContent;
}


// ============================================================
// Career Talk
// ============================================================

function renderCareerTalk(
    careerTalk
) {

    const section =
        getElement(
            'career-talk-section'
        );


    if (!section) {

        return;
    }

    section.classList.toggle('is-secondary', !careerDetailIsLoggedIn);


    if (
        !careerTalk
        ||
        careerTalk.enabled
        !==
        true
    ) {

        section.hidden =
            true;

        return;
    }


    const price =
        getElement(
            'career-talk-price'
        );


    const duration =
        getElement(
            'career-talk-duration'
        );


    const message =
        getElement(
            'career-talk-message'
        );


    const cta =
        getElement(
            'career-talk-cta'
        );


    const priceYen =
        Number(
            careerTalk.price_yen
        );


    const durationMinutes =
        Number(
            careerTalk.duration_minutes
        );


    if (price) {

        price.textContent =
            Number.isFinite(priceYen)
                ? `${priceYen.toLocaleString('ja-JP')}円`
                : '';
    }


    if (duration) {

        duration.textContent =
            Number.isFinite(
                durationMinutes
            )
                ? `${durationMinutes}分`
                : '';
    }


    const hostMessage =
        normalizeDisplayText(
            careerTalk.host_message
        );


    if (message) {

        if (hostMessage) {

            message.textContent =
                hostMessage;

            message.hidden =
                false;

        } else {

            message.textContent =
                '';

            message.hidden =
                true;
        }
    }


    if (cta) {

        cta.dataset.hostUserId =
            careerDetailCareerId;
    
        cta.dataset.decisionId =
            careerDetailPrimaryDecision?.id
            ||
            '';
    
        cta.dataset.priceYen =
            Number.isFinite(priceYen)
                ? String(priceYen)
                : '';
    
        cta.dataset.durationMinutes =
            Number.isFinite(
                durationMinutes
            )
                ? String(durationMinutes)
                : '';
    }


    section.hidden =
        false;
}


// ============================================================
// Career Talk Modal
// ============================================================

document.addEventListener(
    'click',
    function (
        event
    ) {

        const talkButton =
            event.target.closest(
                '#career-talk-cta'
            );


        if (!talkButton) {

            return;
        }


        openCareerTalkModal(
            talkButton
        );
    }
);


function openCareerTalkModal(
    talkButton
) {

    const modal =
        getElement(
            'career-talk-modal'
        );


    if (!modal) {

        return;
    }


    const dialog =
        modal.querySelector(
            '.career-talk-modal__dialog'
        );


    if (dialog) {

        if (
            !careerTalkDialogInitialHtml
        ) {

            careerTalkDialogInitialHtml =
                dialog.innerHTML;

        } else if (
            !getElement(
                'career-talk-form'
            )
        ) {

            dialog.innerHTML =
                careerTalkDialogInitialHtml;
        }

    }


    const hostUserId =
        normalizeText(
            talkButton.dataset.hostUserId
        );


    const decisionId =
        normalizeText(
            talkButton.dataset.decisionId
        );


    const priceYen =
        Number(
            talkButton.dataset.priceYen
        );


    const durationMinutes =
        Number(
            talkButton.dataset.durationMinutes
        );


    const hostInput =
        getElement(
            'career-talk-host-user-id'
        );


    const decisionInput =
        getElement(
            'career-talk-decision-id'
        );


    const price =
        getElement(
            'career-talk-modal-price'
        );


    const duration =
        getElement(
            'career-talk-modal-duration'
        );


    if (hostInput) {

        hostInput.value =
            hostUserId;
    }


    if (decisionInput) {

        decisionInput.value =
            decisionId;
    }


    if (price) {

        price.textContent =
            Number.isFinite(priceYen)
                ? `${priceYen.toLocaleString('ja-JP')}円`
                : '';
    }


    if (duration) {

        duration.textContent =
            Number.isFinite(
                durationMinutes
            )
                ? `${durationMinutes}分`
                : '';
    }


    modal.hidden =
        false;


    document.body.classList.add(
        'career-talk-modal-open'
    );


    const nameInput =
        getElement(
            'career-talk-requester-name'
        );


    if (nameInput) {

        setTimeout(
            () => {
                nameInput.focus();
            },
            0
        );
    }


    if (
        typeof gtag
        ===
        'function'
    ) {

        gtag(
            'event',
            'career_talk_cta_click',
            {

                page_type:
                    'career_detail',

                career_id:
                    careerDetailCareerId,

                decision_id:
                    careerDetailPrimaryDecision?.id
                    ||
                    '',

                login_status:
                    careerDetailIsLoggedIn
                        ? 'logged_in'
                        : 'guest',

                price_yen:
                    Number.isFinite(priceYen)
                        ? priceYen
                        : 0,

                duration_minutes:
                    Number.isFinite(
                        durationMinutes
                    )
                        ? durationMinutes
                        : 0

            }
        );

    }

}


function closeCareerTalkModal() {

    const modal =
        getElement(
            'career-talk-modal'
        );


    if (!modal) {

        return;
    }


    modal.hidden =
        true;


    const dialog =
        modal.querySelector(
            '.career-talk-modal__dialog'
        );


    if (
        dialog
        &&
        careerTalkDialogInitialHtml
    ) {

        dialog.innerHTML =
            careerTalkDialogInitialHtml;
    }


    document.body.classList.remove(
        'career-talk-modal-open'
    );

}


document.addEventListener(
    'click',
    function (
        event
    ) {

        if (
            event.target.closest(
                '#career-talk-modal-close'
            )
            ||
            event.target.closest(
                '#career-talk-modal-backdrop'
            )
        ) {

            closeCareerTalkModal();

        }

    }
);


document.addEventListener(
    'keydown',
    function (
        event
    ) {

        if (
            event.key
            !==
            'Escape'
        ) {

            return;
        }


        const modal =
            getElement(
                'career-talk-modal'
            );


        if (
            modal
            &&
            !modal.hidden
        ) {

            closeCareerTalkModal();

        }

    }
);


// ============================================================
// Career Talk Request Submit
// ============================================================

document.addEventListener(
    'submit',
    async function (
        event
    ) {

        const form =
            event.target.closest(
                '#career-talk-form'
            );


        if (!form) {

            return;
        }


        event.preventDefault();


        const submitButton =
            getElement(
                'career-talk-submit'
            );


        const hostUserId =
            normalizeText(
                getElement(
                    'career-talk-host-user-id'
                )?.value
            );


        const decisionId =
            normalizeText(
                getElement(
                    'career-talk-decision-id'
                )?.value
            );


        const requesterName =
            normalizeText(
                getElement(
                    'career-talk-requester-name'
                )?.value
            );


        const requesterEmail =
            normalizeText(
                getElement(
                    'career-talk-requester-email'
                )?.value
            );


        const questionText =
            normalizeText(
                getElement(
                    'career-talk-question'
                )?.value
            );


        const preferredScheduleText =
            normalizeText(
                getElement(
                    'career-talk-preferred-schedule'
                )?.value
            );


        if (
            !hostUserId
            ||
            !requesterName
            ||
            !requesterEmail
            ||
            !questionText
        ) {

            return;
        }


        if (submitButton) {

            submitButton.disabled =
                true;

            submitButton.textContent =
                '送信中...';
        }


        try {

            const response =
                await fetch(
                    '/career-talk/request',
                    {
                        method:
                            'POST',

                        headers: {
                            'Content-Type':
                                'application/json',

                            Accept:
                                'application/json'
                        },

                        credentials:
                            'include',

                        body:
                            JSON.stringify({
                                host_user_id:
                                    Number(
                                        hostUserId
                                    ),

                                decision_id:
                                    decisionId
                                        ? Number(
                                            decisionId
                                        )
                                        : null,

                                requester_name:
                                    requesterName,

                                requester_email:
                                    requesterEmail,

                                question_text:
                                    questionText,

                                preferred_schedule_text:
                                    preferredScheduleText
                                    ||
                                    null
                            })
                    }
                );


            const result =
                await response.json();


            if (!response.ok) {

                throw new Error(
                    result?.detail
                    ||
                    'Career Talkを申し込めませんでした。'
                );
            }


            if (
                typeof gtag
                ===
                'function'
            ) {

                gtag(
                    'event',
                    'career_talk_request',
                    {

                        page_type:
                            'career_detail',

                        career_id:
                            careerDetailCareerId,

                        decision_id:
                            careerDetailPrimaryDecision?.id
                            ||
                            '',

                        login_status:
                            careerDetailIsLoggedIn
                                ? 'logged_in'
                                : 'guest',

                        request_id:
                            result.request_id
                            ||
                            ''

                    }
                );

            }


            showCareerTalkSuccess();


        } catch (error) {

            window.alert(
                error.message
                ||
                'Career Talkの申込に失敗しました。'
            );


            if (submitButton) {

                submitButton.disabled =
                    false;

                submitButton.textContent =
                    'Career Talkを申し込む';
            }

        }

    }
);


// ============================================================
// Career Talk Success
// ============================================================

function showCareerTalkSuccess() {

    const dialog =
        document.querySelector(
            '.career-talk-modal__dialog'
        );


    if (!dialog) {

        return;
    }


    dialog.innerHTML = `

        <div class="career-talk-success">

            <p class="career-section-label">
                REQUEST SENT
            </p>

            <h2 class="career-talk-success__title">
                申込を受け付けました
            </h2>

            <p class="career-talk-success__description">
                本人へ受付可否を確認したあと、
                ご登録いただいたメールアドレスへ
                日程をご連絡します。
            </p>

            <button
                type="button"
                class="career-talk-success__close"
                id="career-talk-success-close"
            >
                閉じる
            </button>

        </div>

    `;


    const closeButton =
        getElement(
            'career-talk-success-close'
        );


    if (closeButton) {

        closeButton.addEventListener(
            'click',
            closeCareerTalkModal
        );
    }

}


// ============================================================
// 23. Career Context / Journey
// ============================================================

function renderCareerJourney(
    companies,
    decision = careerDetailPrimaryDecision
) {
    const section = getElement('career-journey-section');
    const container = getElement('career-journey-timeline');

    if (!section || !container) return;

    const nodes = createJourneyNodes(companies);

    container.innerHTML = '';
    section.hidden = !nodes.length;

    if (!nodes.length) return;

    // 会社・開始日・終了日が明確で、一意に一致する場合だけ強調。
    const decisionDate =
        careerJourneyCalendarDate(decision?.occurred_at);

    const companyName =
        normalizeComparable(decision?.company_name);

    const fullDate = /^\d{4}-\d{1,2}-\d{1,2}/;

    const matches =
        decisionDate && fullDate.test(decisionDate) && companyName
            ? nodes.filter(node =>
                normalizeComparable(node.company) === companyName
                && fullDate.test(node.start)
                && fullDate.test(node.end)
                && getSortableDate(node.start)
                    <= getSortableDate(decisionDate)
                && getSortableDate(decisionDate)
                    <= getSortableDate(node.end)
            )
            : [];

    const highlighted = matches.length === 1 ? matches[0] : null;
    const single = nodes.length === 1;

    container.innerHTML = `
        <div class="journey-track${
            single ? ' journey-track--single' : ''
        }">
            ${nodes.map(node => {
                const active = node === highlighted;
                const title =
                    node.company || node.role || node.department;

                const period = careerJourneyPeriod(node);
                const dateLabel = careerJourneyStartLabel(node);

                return `
                    <article class="journey-node${
                        active ? ' is-current-decision' : ''
                    }">
                        ${dateLabel ? `
                            <span class="journey-node__year">
                                ${escapeHTML(dateLabel)}
                            </span>
                        ` : ''}

                        <div
                            class="journey-node__marker"
                            aria-hidden="true"
                        ></div>

                        <h3 class="journey-node__company">
                            ${escapeHTML(title)}
                        </h3>

                        ${node.role && node.role !== title ? `
                            <p class="journey-node__role">
                                ${escapeHTML(node.role)}
                            </p>
                        ` : ''}

                        ${node.department
                            && node.department !== title ? `
                            <p class="journey-node__department">
                                ${escapeHTML(node.department)}
                            </p>
                        ` : ''}

                        ${period ? `
                            <span class="journey-node__period">
                                ${escapeHTML(period)}
                            </span>
                        ` : single ? '' : `
                            <span class="journey-node__period">
                                時期未記載
                            </span>
                        `}

                        ${active ? `
                            <span class="journey-node__decision-badge">
                                この体験談の選択
                            </span>
                        ` : ''}
                    </article>
                `;
            }).join('')}
        </div>
    `;
}

function createJourneyNodes(companies) {
    const nodes = [];
    const list = Array.isArray(companies) ? companies : [];

    const text = value =>
        isAvailableValue(value)
            ? normalizeDisplayText(value)
            : '';

    const year = value => {
        const normalized = normalizeYearValue(value);
        return /^\d{4}$/.test(normalized) ? normalized : '';
    };

    list.filter(company =>
        company && typeof company === 'object'
    ).forEach(company => {
        const roles = Array.isArray(company.roles)
            ? company.roles.filter(role =>
                role && typeof role === 'object'
            )
            : [];

        const entries = roles.length ? roles : [null];

        entries.forEach(role => {
            const record = role || company;

            const rawStart = role
                ? role.start_period
                : company.work_start_period;

            const rawEnd = role
                ? role.end_period
                : company.work_end_period;

            const start = careerJourneyCalendarDate(rawStart);
            const end = careerJourneyCalendarDate(rawEnd);

            const startYear = start
                ? start.slice(0, 4)
                : year(record.startYear) || year(rawStart);

            const endYear = end
                ? end.slice(0, 4)
                : year(record.endYear) || year(rawEnd);

            const explicitCurrent = [
                rawEnd,
                record.endYear
            ].some(value =>
                /^(現在|現時点|present)$/i.test(text(value))
            );

            const endField = role
                ? 'end_period'
                : 'work_end_period';

            const explicitNullEnd =
                Object.prototype.hasOwnProperty.call(record, endField)
                && rawEnd === null;

            const knownStart =
                Boolean(start || year(record.startYear))
                || /^\d{4}$/.test(text(rawStart));

            const current = explicitCurrent
                || (explicitNullEnd && knownStart && !endYear);

            const node = {
                companyId: text(company.id),
                roleId: role ? text(role.id) : '',
                roleRecord: Boolean(role),
                company: text(company.name),
                role:
                    text(record.position)
                    || text(record.job_category),
                department: text(record.department),
                start,
                end,
                startYear,
                endYear,
                current,
                sourceOrder: nodes.length
            };

            if (node.company || node.role || node.department) {
                nodes.push(node);
            }
        });
    });

    const seen = new Set();

    const unique = nodes.filter(node => {
        const key = node.roleId
            ? JSON.stringify([
                'role',
                node.companyId || node.company,
                node.roleId
            ])
            : node.companyId && !node.roleRecord
                ? JSON.stringify(['company', node.companyId])
                : JSON.stringify([
                    'values',
                    node.company,
                    node.role,
                    node.department,
                    node.start,
                    node.end,
                    node.startYear,
                    node.endYear,
                    node.current
                ]);

        if (seen.has(key)) return false;

        seen.add(key);
        return true;
    });

    const startOrder = value =>
        getSortableDate(
            value.length === 7 ? `${value}-01` : value
        );

    return unique.sort((a, b) => {
        const leftYear = a.startYear ? Number(a.startYear) : null;
        const rightYear = b.startYear ? Number(b.startYear) : null;

        if (leftYear === null && rightYear === null) {
            return a.sourceOrder - b.sourceOrder;
        }

        if (leftYear === null) return 1;
        if (rightYear === null) return -1;
        if (leftYear !== rightYear) return leftYear - rightYear;

        if (Boolean(a.start) !== Boolean(b.start)) {
            return a.start ? -1 : 1;
        }

        return (
            a.start ? startOrder(a.start) - startOrder(b.start) : 0
        ) || a.sourceOrder - b.sourceOrder;
    });
}

function careerJourneyCalendarDate(value) {
    if (!isAvailableValue(value)) return '';

    const raw = String(value).trim();

    const match = raw.match(
        /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:T.*)?$/
    );

    if (!match) return '';

    const date = parseDateOnly(
        `${match[1]}-${match[2]}-${match[3] || '1'}`
    );

    if (
        !date
        || date.getFullYear() !== Number(match[1])
        || date.getMonth() + 1 !== Number(match[2])
        || (
            match[3]
            && date.getDate() !== Number(match[3])
        )
    ) {
        return '';
    }

    return `${match[1]}-${match[2].padStart(2, '0')}`
        + (
            match[3]
                ? `-${match[3].padStart(2, '0')}`
                : ''
        );
}

function careerJourneyStartLabel(node) {
    const match = String(node.start).match(
        /^(\d{4})-(\d{1,2})(?:-|$)/
    );

    if (match) {
        return `${match[1]}年${Number(match[2])}月`;
    }

    return node.startYear ? `${node.startYear}年` : '';
}

function careerJourneyPeriod(node) {
    const month = value => {
        const match = String(value).match(
            /^(\d{4})-(\d{1,2})(?:-|$)/
        );

        return match
            ? `${match[1]}年${Number(match[2])}月`
            : '';
    };

    const start =
        month(node.start)
        || (node.startYear ? `${node.startYear}年` : '');

    const end =
        month(node.end)
        || (
            node.endYear
                ? `${node.endYear}年`
                : node.current ? '現在' : ''
        );

    if (start && end) return `${start} – ${end}`;
    if (start) return `${start}開始`;
    if (node.current) return '現在';

    return end ? `${end}終了` : '';
}


// ============================================================
// 25. Other Decisions
// ============================================================

function renderOtherDecisions(decisions, primaryDecision) {
    const section = getElement('career-other-decisions-section');
    const container = getElement('career-other-decisions-list');

    if (!section || !container) return;

    const others = (
        Array.isArray(decisions) ? decisions : []
    ).filter(decision =>
        decision
        && String(decision.id) !== String(primaryDecision?.id || '')
    );

    section.hidden = !others.length;

    container.innerHTML = others.slice(0, 4).map(decision => {
        const title =
            normalizeDisplayText(decision.title)
            || normalizeDisplayText(decision.dilemma_text)
            || createDecisionHeroTitle(decision);

        const url = createCareerDetailUrl(
            careerDetailCareerId,
            decision.id,
            careerDetailTheme
        );

        return `
            <a
                class="career-other-decision-card"
                href="${escapeHTML(url)}"
            >
                <h3 class="career-other-decision-card__title">
                    ${escapeHTML(truncateText(title, 40))}
                </h3>

                <span class="career-other-decision-card__link">
                    この選択を見る →
                </span>
            </a>
        `;
    }).join('');
}


// ============================================================
// 26. Career Detail URL
// ============================================================

function createCareerDetailUrl(
    careerId,
    decisionId,
    theme
) {

    const params =
        new URLSearchParams();


    params.set(
        'id',
        String(
            careerId
        )
    );


    if (decisionId) {

        params.set(
            'decision_id',
            String(
                decisionId
            )
        );
    }


    if (theme) {

        params.set(
            'theme',
            theme
        );
    }


    return (
        `Career_detail.html?`
        +
        params.toString()
    );
}


// ============================================================
// 27. Access UI
// ============================================================

function updateCareerAccessUI() {

    updateCareerValueWall();
}


function updateCareerValueWall() {
    const wall = getElement('career-value-wall');
    const decision = careerDetailPrimaryDecision;

    if (!wall) {
        return;
    }

    // 実際にデータがある項目だけを登録案内に使う
    const items = decision ? [
        ['最後の決め手', decision.final_reason],
        ['選択後の結果', decision.result_text],
        ['想定外だったこと', decision.unexpected_result],
        ['得られた学び', decision.learning_text],
        [
            '今の振り返り',
            normalizeDisplayText(decision.same_choice_answer)
            || normalizeDisplayText(decision.same_choice_reason)
        ],
        ['当時の自分への言葉', decision.advice_text]
    ].filter(([, value]) => isAvailableValue(value)) : [];

    wall.hidden = careerDetailIsLoggedIn || !items.length;

    if (wall.hidden) {
        return;
    }

    const hasReason = isAvailableValue(decision.final_reason);
    const hasResult = isAvailableValue(decision.result_text);

    getElement('career-reading-gate-title').textContent = hasReason
        ? '最後に、この道を選んだ決め手は？'
        : `${items[0][0]}は、どうだった？`;

    getElement('career-reading-gate-description').textContent =
        hasReason && hasResult
            ? '無料登録すると、この人の決め手と選択後の結果を読めます。'
            : `無料登録すると、この人の「${items[0][0]}」を読めます。`;

    getElement('career-reading-benefits').innerHTML = items
        .slice(0, 3)
        .map(([label]) => `<li>${escapeHTML(label)}</li>`)
        .join('');

    getElement('career-reading-gate-cta').textContent =
        hasReason && hasResult
            ? '無料登録して決め手と結果を読む'
            : `無料登録して${items[0][0]}を読む`;

    // 公開本文がない記事でも、登録案内は表示する
    getElement('career-turning-section').hidden = false;

    observeCareerValueWall(wall);
}


// ============================================================
// Career Value Wall Impression
//
// Value Wallが「存在した」ではなく、
// 実際にユーザーの画面内へ入った時だけ計測する。
// ============================================================

function observeCareerValueWall(
    wall
) {

    if (
        !wall
        ||
        careerValueWallImpressionTracked
        ||
        typeof IntersectionObserver
        ===
        'undefined'
    ) {

        return;
    }


    const observer =
        new IntersectionObserver(
            entries => {

                const entry =
                    entries[0];


                if (
                    !entry
                    ||
                    !entry.isIntersecting
                    ||
                    entry.intersectionRatio < 0.25
                    ||
                    careerValueWallImpressionTracked
                ) {

                    return;
                }


                careerValueWallImpressionTracked =
                    true;


                if (
                    typeof gtag
                    ===
                    'function'
                ) {

                    gtag(
                        'event',
                        'career_value_wall_view',
                        {

                            page_type:
                                'career_detail',

                            career_id:
                                careerDetailCareerId,

                            decision_id:
                                careerDetailPrimaryDecision?.id
                                ||
                                '',

                            theme:
                                careerDetailTheme
                                ||
                                '',

                            login_status:
                                careerDetailIsLoggedIn
                                    ? 'logged_in'
                                    : 'guest'

                        }
                    );

                }


                observer.unobserve(
                    wall
                );


                observer.disconnect();

            },
            {
                threshold:
                    0.25
            }
        );


    observer.observe(
        wall
    );

}


// ============================================================
// 28. Decision Sorting
// ============================================================

function sortDecisionsNewestFirst(
    decisions
) {

    return [
        ...decisions
    ]
    .sort(
        (
            a,
            b
        ) => {

            const aDate =
                getSortableDate(
                    a.occurred_at
                );


            const bDate =
                getSortableDate(
                    b.occurred_at
                );


            if (
                aDate
                !==
                bDate
            ) {

                return (
                    bDate
                    -
                    aDate
                );
            }


            return (
                Number(
                    b.id
                    ||
                    0
                )
                -
                Number(
                    a.id
                    ||
                    0
                )
            );
        }
    );
}


// ============================================================
// 29. Company Sorting
// ============================================================

function sortCompaniesChronologically(
    companies
) {

    return [
        ...companies
    ]
    .sort(
        (
            a,
            b
        ) => {

            const aDate =
                getSortableDate(
                    a.work_start_period
                );


            const bDate =
                getSortableDate(
                    b.work_start_period
                );


            if (
                aDate > 0
                &&
                bDate > 0
                &&
                aDate !== bDate
            ) {

                return (
                    aDate
                    -
                    bDate
                );
            }


            const aYear =
                getSortableYear(
                    a.startYear
                );


            const bYear =
                getSortableYear(
                    b.startYear
                );


            if (
                aYear
                !==
                bYear
            ) {

                return (
                    aYear
                    -
                    bYear
                );
            }


            return (
                Number(
                    a.id
                    ||
                    0
                )
                -
                Number(
                    b.id
                    ||
                    0
                )
            );
        }
    );
}


// ============================================================
// 30. Latest Company
// ============================================================

function getLatestCompany(
    companies
) {

    if (
        !Array.isArray(
            companies
        )
        ||
        companies.length === 0
    ) {

        return null;
    }


    const sorted =
        sortCompaniesChronologically(
            companies
        );


    // 現職扱いの会社が複数ある場合は、
    // その中で最も新しい会社を採用する
    const currentCompanies =
        sorted.filter(
            isCurrentCareer
        );


    if (
        currentCompanies.length
        >
        0
    ) {

        return (
            currentCompanies[
                currentCompanies.length - 1
            ]
        );
    }


    // 現職がない場合は
    // 最も新しい職歴を返す
    return (
        sorted[
            sorted.length - 1
        ]
        ||
        null
    );
}


function isCurrentCareer(
    company
) {

    const rawEnd =
        normalizeDisplayText(
            company?.work_end_period
        );


    const endYear =
        normalizeDisplayText(
            company?.endYear
        )
        .toLowerCase();


    if (
        [
            '現時点',
            '現在',
            'present'
        ]
        .includes(
            endYear
        )
    ) {

        return true;
    }


    if (
        rawEnd
        ||
        /^\d{4}$/.test(
            endYear
        )
    ) {

        return false;
    }


    return true;
}


// ============================================================
// 31. Career Years
// ============================================================

function calculateCareerYears(
    companies
) {

    if (
        !Array.isArray(
            companies
        )
        ||
        companies.length === 0
    ) {

        return null;
    }


    const dates = [];


    companies.forEach(
        company => {

            const companyDate =
                parseDateOnly(
                    company.work_start_period
                );


            if (companyDate) {

                dates.push(
                    companyDate
                );
            }


            const roles =
                Array.isArray(
                    company.roles
                )
                    ? company.roles
                    : [];


            roles.forEach(
                role => {

                    const roleDate =
                        parseDateOnly(
                            role.start_period
                        );


                    if (roleDate) {

                        dates.push(
                            roleDate
                        );
                    }
                }
            );
        }
    );


    let firstDate =
        null;


    if (
        dates.length
        >
        0
    ) {

        firstDate =
            new Date(
                Math.min(
                    ...dates.map(
                        date =>
                            date.getTime()
                    )
                )
            );

    } else {

        const years =
            companies
                .map(
                    company =>
                        Number(
                            normalizeYearValue(
                                company.startYear
                            )
                        )
                )
                .filter(
                    year =>
                        Number.isFinite(
                            year
                        )
                        &&
                        year > 0
                );


        if (
            years.length
            ===
            0
        ) {

            return null;
        }


        firstDate =
            new Date(
                Math.min(
                    ...years
                ),
                0,
                1
            );
    }


    const today =
        new Date();


    let years =
        today.getFullYear()
        -
        firstDate.getFullYear();


    const anniversaryPassed =
        (
            today.getMonth()
            >
            firstDate.getMonth()
        )
        ||
        (
            today.getMonth()
            ===
            firstDate.getMonth()
            &&
            today.getDate()
            >=
            firstDate.getDate()
        );


    if (
        !anniversaryPassed
    ) {

        years -= 1;
    }


    return Math.max(
        0,
        years
    );
}


// ============================================================
// 32. Date Helpers
// ============================================================

function formatDecisionDate(
    value
) {

    const date =
        parseDateOnly(
            value
        );


    if (!date) {

        return '';
    }


    return (
        new Intl.DateTimeFormat(
            'ja-JP',
            {
                year:
                    'numeric',

                month:
                    'long'
            }
        )
        .format(
            date
        )
    );
}


function formatYearMonth(
    value
) {

    const date =
        parseDateOnly(
            value
        );


    if (!date) {

        return '';
    }


    return (
        `${date.getFullYear()}年`
        +
        `${date.getMonth() + 1}月`
    );
}


function getYearFromDate(
    value
) {

    const date =
        parseDateOnly(
            value
        );


    return (
        date
            ? date.getFullYear()
            : null
    );
}


function getSortableYear(
    value
) {

    const normalized =
        normalizeYearValue(
            value
        );


    const number =
        Number(
            normalized
        );


    return (
        Number.isFinite(
            number
        )
            ? number
            : 9999
    );
}


function getSortableDate(
    value
) {

    const date =
        parseDateOnly(
            value
        );


    return (
        date
            ? date.getTime()
            : 0
    );
}


function parseDateOnly(
    value
) {

    if (
        !isAvailableValue(
            value
        )
    ) {

        return null;
    }


    const raw =
        String(
            value
        )
        .trim();


    const match =
        raw.match(
            /^(\d{4})-(\d{1,2})-(\d{1,2})/
        );


    if (match) {

        const year =
            Number(
                match[1]
            );


        const month =
            Number(
                match[2]
            );


        const day =
            Number(
                match[3]
            );


        const date =
            new Date(
                year,
                month - 1,
                day
            );


        return (
            Number.isNaN(
                date.getTime()
            )
                ? null
                : date
        );
    }


    const date =
        new Date(
            raw
        );


    return (
        Number.isNaN(
            date.getTime()
        )
            ? null
            : date
    );
}


function normalizeDateValue(
    value
) {

    return (
        isAvailableValue(
            value
        )
            ? String(value)
            : null
    );
}


function normalizeYearValue(
    value
) {

    if (
        !isAvailableValue(
            value
        )
    ) {

        return '';
    }


    const text =
        normalizeDisplayText(
            value
        );


    if (
        text === '現在'
        ||
        text === '現時点'
        ||
        text.toLowerCase()
        ===
        'present'
    ) {

        return text;
    }


    const match =
        text.match(
            /\d{4}/
        );


    return (
        match
            ? match[0]
            : ''
    );
}


// ============================================================
// 33. Satisfaction Helpers
// ============================================================

function parseSatisfaction(
    value
) {

    if (
        !isAvailableValue(
            value
        )
    ) {

        return null;
    }


    const match =
        String(
            value
        )
        .match(
            /\d+(?:\.\d+)?/
        );


    if (!match) {

        return null;
    }


    const number =
        Number(
            match[0]
        );


    if (
        !Number.isFinite(
            number
        )
        ||
        number < 0
        ||
        number > 5
    ) {

        return null;
    }


    return number;
}


function formatSatisfaction(
    value
) {

    const number =
        parseSatisfaction(
            value
        );


    if (
        number
        ===
        null
    ) {

        return (
            normalizeDisplayText(
                value
            )
        );
    }


    return (
        `${number} / 5`
    );
}


// ============================================================
// 34. Generic DOM Helpers
// ============================================================

function getElement(
    ...ids
) {

    for (
        const id
        of
        ids
    ) {

        const element =
            document.getElementById(
                id
            );


        if (element) {

            return element;
        }
    }


    return null;
}


function setTextBlock(
    wrapper,
    textElement,
    value
) {

    if (
        !wrapper
        ||
        !textElement
    ) {

        return;
    }


    const text =
        normalizeDisplayText(
            value
        );


    if (text) {

        textElement.textContent =
            text;


        wrapper.hidden =
            false;

    } else {

        textElement.textContent =
            '';


        wrapper.hidden =
            true;
    }
}


// ============================================================
// 35. Generic Data Helpers
// ============================================================

function getAgeDecade(
    age
) {

    const number =
        Number(
            age
        );


    if (
        !Number.isFinite(
            number
        )
        ||
        number <= 0
    ) {

        return '';
    }


    return (
        `${Math.floor(
            number / 10
        ) * 10}代`
    );
}


function looksLikeEmail(
    value
) {

    return (
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    )
    .test(
        normalizeDisplayText(
            value
        )
    );
}


function normalizeComparable(
    value
) {

    return (
        normalizeDisplayText(
            value
        )
        .toLowerCase()
        .replace(
            /\s+/g,
            ''
        )
    );
}


function normalizeText(
    value
) {

    if (
        value === null
        ||
        value === undefined
    ) {

        return '';
    }


    return (
        String(
            value
        )
        .trim()
    );
}


// ============================================================
// 36. Display Text
//
// DB/APIから
// null / "null" / "undefined" / "N/A"
// が来ても画面には表示しない。
// ============================================================

function normalizeDisplayText(
    value
) {

    const text =
        normalizeText(
            value
        );


    if (
        !text
        ||
        [
            'n/a',
            'null',
            'undefined',
            'none'
        ]
        .includes(
            text.toLowerCase()
        )
    ) {

        return '';
    }


    return text;
}


function isAvailableValue(
    value
) {

    return Boolean(
        normalizeDisplayText(
            value
        )
    );
}


function truncateText(
    value,
    maxLength
) {

    const text =
        normalizeDisplayText(
            value
        );


    if (!text) {

        return '';
    }


    if (
        text.length
        <=
        maxLength
    ) {

        return text;
    }


    return (
        `${text
            .slice(
                0,
                maxLength
            )
            .trim()}…`
    );
}


// ============================================================
// 37. Escape HTML
// ============================================================

function escapeHTML(
    value
) {

    if (
        value === null
        ||
        value === undefined
    ) {

        return '';
    }


    return (
        String(
            value
        )
        .replace(
            /[&'`"<>]/g,

            match => ({

                '&':
                    '&amp;',

                "'":
                    '&#x27;',

                '`':
                    '&#x60;',

                '"':
                    '&quot;',

                '<':
                    '&lt;',

                '>':
                    '&gt;'

            })[match]
        )
    );
}


// ============================================================
// 38. GA4 CTA Tracking
// ============================================================

document.addEventListener(
    'click',

    function (
        event
    ) {

        const registerLink =
            event.target.closest(
                'a[href*="Register.html"]'
            );


        if (
            !registerLink
            ||
            typeof gtag
            !==
            'function'
        ) {

            return;
        }


        let ctaLocation =
            'career_detail_unknown';


        if (
            registerLink.classList.contains(
                'header-register-btn'
            )
        ) {

            ctaLocation =
                'career_detail_header';

        } else if (
            registerLink.classList.contains(
                'career-value-wall__cta'
            )
        ) {

            ctaLocation =
                'career_detail_value_wall';

        } else if (
            registerLink.classList.contains(
                'career-outcome-guest__cta'
            )
        ) {

            ctaLocation =
                'career_detail_outcome';

        } else if (
            registerLink.closest(
                '.career-message-lock'
            )
        ) {

            ctaLocation =
                'career_detail_message';
        }


        gtag(
            'event',
            'signup_cta_click',
            {
                page_type:
                    'career_detail',

                cta_location:
                    ctaLocation,

                career_id:
                    careerDetailCareerId,

                decision_id:
                    careerDetailPrimaryDecision?.id
                    ||
                    ''
            }
        );
    }
);


// ============================================================
// 39. Career Story View Count
// ============================================================

function incrementCareerStoryView(
    careerId
) {

    if (!careerId) {

        return;
    }


    fetch(
        `/increment-profile-view/${encodeURIComponent(careerId)}`,
        {
            method:
                'POST',

            headers: {
                Accept:
                    'application/json'
            },

            keepalive:
                true
        }
    )
    .then(
        response => {

            if (
                !response.ok
            ) {

                throw new Error(
                    'Career Story view count update failed.'
                );
            }
        }
    )
    .catch(
        error => {

            console.error(
                'Career Story view count error:',
                error
            );
        }
    );
}


// ============================================================
// 40. Error
// ============================================================

function showPageError(
    message
) {

    const main =
        document.querySelector(
            '.career-detail-page'
        );


    if (!main) {

        return;
    }


    main.innerHTML = `

        <section class="career-gps-section">

            <p class="career-empty-message">
                ${escapeHTML(message)}
            </p>

        </section>

    `;
}