(() => {
    'use strict';


    /* =========================================================
       CONFIG
       ========================================================= */

    const SIMILAR_API =
       '/similar-career-stories/?prefer_consulting=true';

   const GUEST_PREVIEW_API =
       '/career-story-previews/?prefer_consulting=true';

    const LOGIN_STATUS_API =
        '/check-login-status/';


    /*
     * Homeでは大量に並べない。
     *
     * People Like Youは第2主役だが、
     * Career Overviewの代わりにはしない。
     */
    const SIMILAR_LIMIT =
        6;

    const GUEST_LIMIT =
        6;


    /*
     * Home表示専用の文字数。
     *
     * DB / 詳細画面の元データは変更しない。
     */
    const EXCERPT_LIMITS = {

        dilemma:
            66,

        priority:
            52,

        result:
            60

    };


    /* =========================================================
       INITIALIZE
       ========================================================= */

    document.addEventListener(
        'DOMContentLoaded',
        initializeSimilarStories
    );


    async function initializeSimilarStories() {
        // 紹介の案内を開いたことだけを記録。相談や応募の件数には含めない。
        const guide = document.getElementById('home-referral-guide');
        if (guide) {
            const opened = () => {
                if (!guide.open) return;
                guide.removeEventListener('toggle', opened);
                try {
                    window.gtag?.('event', 'career_referral_info_open', { page_type: 'career_home' });
                } catch {}
            };
            guide.addEventListener('toggle', opened);
        }

        // 見出し・冒頭のボタン・関連記事はAPIの成否に関係なく利用できる。
        for (const link of document.querySelectorAll('[data-story-entry]')) {
            link.addEventListener('click', () => {
                const params = new URL(link.href, location.href).searchParams;
                trackCareerStoryClick(params.get('id'), link.dataset.storyEntry,
                    params.get('decision_id'));
            });
        }


        const section =
            document.getElementById(
                'similar-stories'
            );

        const list =
            document.getElementById(
                'similar-stories-list'
            );

        const eyebrow =
            document.getElementById(
                'similar-stories-eyebrow'
            );

        const title =
            document.getElementById(
                'similar-stories-title'
            );

        const description =
            document.getElementById(
                'similar-stories-description'
            );

        const previewArea =
            document.getElementById(
                'career-story-preview-area'
            );

        const previewList =
            document.getElementById(
                'career-story-preview-list'
            );

        const indicators =
            document.getElementById(
                'similar-stories-indicators'
            );

        const previewIndicators =
            document.getElementById(
                'career-story-preview-indicators'
            );


        if (
            !section
            ||
            !list
            ||
            !description
        ) {
            return;
        }


        // 件数と画面幅が分かるまで、カードの切り替えボタンは表示しない。
        if (indicators) {

            indicators.innerHTML =
                '';

            indicators.style.display =
                'none';

        }


        const isLoggedIn =
            await checkLoginStatus();


        if (!isLoggedIn) {

            await initializeGuestView({
                list,
                eyebrow,
                title,
                description,
                previewArea,
                previewList,
                previewIndicators
            });

            return;

        }


        await initializeLoggedInView({
            list,
            eyebrow,
            title,
            description,
            previewArea,
            indicators
        });

    }


    /* =========================================================
       GUEST
       ========================================================= */

    async function initializeGuestView({
        list,
        eyebrow,
        title,
        description,
        previewArea,
        previewList,
        previewIndicators
    }) {

        list.innerHTML =
            '';

        list.style.display =
            'none';


        if (eyebrow) {

            eyebrow.textContent =
                'CAREER STORIES';

        }


        if (title) {

            title.textContent =
                'こんな迷いを経験した人がいます。';

        }


        description.textContent =
            'どんな人が、何に迷い、何を大切にしたか。';


        if (
            !previewArea
            ||
            !previewList
        ) {
            return;
        }


        await loadGuestPreviews(
            previewArea,
            previewList,
            description,
            previewIndicators
        );

    }


    /* =========================================================
       LOGGED IN
       ========================================================= */

    async function initializeLoggedInView({
        list,
        eyebrow,
        title,
        description,
        previewArea,
        indicators
    }) {

        if (previewArea) {

            previewArea.style.display =
                'none';

        }


        if (eyebrow) {

            eyebrow.textContent =
                'PEOPLE LIKE YOU';

        }


        if (title) {

            title.textContent =
                'あなたと近い人の経験を見る。';

        }


        description.textContent =
            'あなたの経歴や、仕事選びで大切にしていることに近い人の体験談です。';


        try {

            const response =
                await fetch(
                    SIMILAR_API,
                    {
                        method:
                            'GET',

                        credentials:
                            'include',

                        headers: {
                            Accept:
                                'application/json'
                        }
                    }
                );


            if (!response.ok) {

                throw new Error(
                    `HTTP ${response.status}`
                );

            }


            const data =
                await response.json();


            const rawCareers =
                Array.isArray(
                    data.careers
                )
                    ? data.careers
                    : [];


            const careers =
                rawCareers

                    .map(
                        normalizeStory
                    )

                    .filter(
                        story =>
                            story.id !== null
                            &&
                            story.id !== undefined
                    );


            if (!careers.length) {

                list.innerHTML =
                    '';

                list.style.display =
                    'none';


                const completeness =
                    Number(
                        data.baseProfileCompleteness
                    );


                if (
                    Number.isFinite(
                        completeness
                    )
                    &&
                    completeness < 70
                ) {

                    const edit = document.createElement('a');
                    edit.href = '/Mypage.html?start=similar';
                    edit.textContent = 'マイページで経歴を追加する';
                    description.replaceChildren(
                        '今の経歴では共通点のある人が見つかりませんでした。', edit
                    );

                } else {

                    description.textContent =
                        'あなたに近いCareer Storyはまだ見つかりませんでした。Storyが増えると、より近い経験を持つ人をご紹介できるようになります。';

                }


                return;

            }


            renderSimilarStories(
                list,
                careers.slice(
                    0,
                    SIMILAR_LIMIT
                )
            );

            setupStoryCarouselIndicators(
                list,
                indicators
            );


        } catch (error) {

            console.error(
                'Similar Career Stories error:',
                error
            );


            list.innerHTML =
                '';

            list.style.display =
                'none';


            description.textContent =
                'おすすめ体験談を読み込めませんでした。';

        }

    }


    /* =========================================================
       RENDER SIMILAR
       ========================================================= */

    function renderSimilarStories(
        list,
        stories
    ) {

        list.innerHTML =
            '';


        /*
         * CSS側に
         * PC grid / Mobile horizontal scroll
         * を任せる。
         */
        list.style.removeProperty(
            'display'
        );


        stories.forEach(
            story => {

                list.appendChild(
                    createStoryCard(story, false)
                );

            }
        );

    }


    /* =========================================================
       GUEST PREVIEW LOAD
       ========================================================= */

    async function loadGuestPreviews(
        previewArea,
        previewList,
        description,
        previewIndicators
    ) {

        try {

            const response =
                await fetch(
                    GUEST_PREVIEW_API,
                    {
                        method:
                            'GET',

                        credentials:
                            'include',

                        headers: {
                            Accept:
                                'application/json'
                        }
                    }
                );


            if (!response.ok) {

                throw new Error(
                    `HTTP ${response.status}`
                );

            }


            const data =
                await response.json();


            const rawCareers =
                Array.isArray(
                    data.careers
                )
                    ? data.careers
                    : [];


            const careers =
                rawCareers

                    .map(
                        normalizeGuestPreview
                    )

                    .filter(
                        story =>
                            story.id !== null
                            &&
                            story.id !== undefined
                    )

                    .slice(
                        0,
                        GUEST_LIMIT
                    );


            // 冒頭で紹介済みの同じ体験談は後ろへ。別の転機と会員向けの推薦順は維持。
            const lead = document.querySelector('[data-story-entry="hero_primary"]');
            if (lead && careers.length > 1) {
                const params = new URL(lead.href, location.href).searchParams;
                const index = careers.findIndex(story =>
                    String(story.id) === params.get('id') &&
                    String(story.decision.id) === params.get('decision_id'));
                if (index >= 0) careers.push(...careers.splice(index, 1));
            }

            if (!careers.length) {

                previewList.innerHTML =
                    '';

                previewArea.style.display =
                    'none';


                if (description) {

                    description.textContent =
                        '公開されているCareer Storyは、現在準備中です。';

                }


                return;

            }


            previewList.innerHTML =
                '';


            careers.forEach(
                story => {

                    previewList.appendChild(
                        createStoryCard(story, true)
                    );

                }
            );


            previewArea.style.display =
                'block';

            setupStoryCarouselIndicators(
                previewList,
                previewIndicators
            );


        } catch (error) {

            console.error(
                'Career Story Preview error:',
                error
            );


            previewList.innerHTML =
                '';

            previewArea.style.display =
                'none';


            if (description) {

                description.textContent =
                    '体験談を読み込めませんでした。';

            }

        }

    }


    /* =========================================================
       GUEST NORMALIZE
       ========================================================= */

    function normalizeGuestPreview(
        story
    ) {

        const decision =
            story?.decision
            ||
            {};


        return {

            id:
                story?.id
                ??
                null,


            name:
                normalizeDisplayText(
                    story?.name
                    ??
                    story?.username
                )
                ||
                '匿名',


            ageText:
                normalizeAgeText(
                    story?.age_group
                    ??
                    story?.age
                ),


            profession:
                normalizeDisplayText(
                    story?.profession
                ),


            industry:
                normalizeDisplayText(
                    story?.industry
                ),


            careerStages: story?.careerStages ?? story?.career_stages ?? [],


            decision: {

                /*
                 * 現行Guest normalizeでは
                 * 落ちていたIDを保持する。
                 */
                id:
                    decision?.id
                    ??
                    null,


                type:
                    normalizeDisplayText(
                        decision?.decision_type
                        ??
                        decision?.type
                    ),


                title:
                    normalizeDisplayText(
                        decision?.title
                    ),


                trigger:
                    normalizeDisplayText(
                        decision?.trigger_text
                    ),


                dilemma:
                    normalizeDisplayText(
                        decision?.dilemma_text
                    ),


                priority:
                    normalizeDisplayText(
                        decision?.priority_text
                    )
            }

        };

    }


    /* =========================================================
       LOGGED-IN NORMALIZE
       ========================================================= */

    function normalizeStory(
        story
    ) {

        const decision =
            story?.decision
            ||
            {};


        const similarityReasons =
            normalizeSimilarityReasons(
                story?.similarity_reasons
            );


        const similarityHeadline =
            normalizeDisplayText(
                story?.similarity_headline
            );


        /*
         * reasonsが無くHeadlineだけある場合、
         * HomeではHeadlineを1つの共通理由として使用する。
         */
        const reasons =
            similarityReasons.length

                ? similarityReasons

                : (
                    similarityHeadline
                        ? [
                            similarityHeadline
                        ]
                        : []
                );


        return {

            id:
                story?.id
                ??
                null,


            name:
                normalizeDisplayText(
                    story?.name
                    ??
                    story?.username
                )
                ||
                '匿名',


            ageText:
                normalizeAgeText(
                    story?.age_group
                    ??
                    story?.age
                    ??
                    calculateAge(
                        story?.birthYear
                        ??
                        story?.birth_year
                    )
                ),


            profession:
                normalizeDisplayText(
                    story?.profession
                ),


            similarityReasons:
                reasons,


            careerStages: story?.careerStages ?? story?.career_stages ?? [],


            decision: {

                id:
                    decision?.id
                    ??
                    null,


                type:
                    normalizeDisplayText(
                        decision?.decision_type
                        ??
                        decision?.type
                    ),


                title:
                    normalizeDisplayText(
                        decision?.title
                    ),


                trigger:
                    normalizeDisplayText(
                        decision?.trigger_text
                    ),


                dilemma:
                    normalizeDisplayText(
                        decision?.dilemma_text
                    ),


                priority:
                    normalizeDisplayText(
                        decision?.priority_text
                    ),


                result:
                    normalizeDisplayText(
                        decision?.result_text
                    )

            }

        };

    }


    /* 公開・会員とも同じ経歴とレイアウトで表示する。 */
    function createStoryCard(story, guest) {
        const { id, name, decision, careerStages, similarityReasons = [] } = story;
        const card = document.createElement('a');
        card.className = 'home-career-card' + (guest ? ' home-career-card--preview' : '');
        const hasStory = /^[1-9]\d*$/.test(decision.id);
        const origin = window.CareerStory?.source?.(id, decision.id, name);
        const source = window.CareerStory?.attribution?.(origin);
        const action = origin === 'example' ? '参考例を読む' : hasStory ? '掲載内容を読む' : 'プロフィールを見る';
        card.href = createCareerDetailUrl(id, hasStory ? decision.id : null);
        const theme = decision.title || decision.dilemma || decision.trigger;
        card.setAttribute('aria-label', (source ? source + '、' : '') + name + 'さんの' + action +
            (theme ? '、' + createExcerpt(theme, 42) : ''));

        const type = decision.type && !['なし', 'その他'].includes(decision.type)
            ? decision.type : '';
        const reasons = similarityReasons.slice(0, 3);
        card.innerHTML = `
            <div class="home-career-card__top">
                <div class="home-career-avatar" aria-hidden="true">${escapeHTML(getInitial(name))}</div>
                <div class="home-career-person">
                    <h3>${escapeHTML(name)}</h3>
                    ${createPersonMetaHTML(story)}
                </div>
                ${type ? `<span class="journey-type">${escapeHTML(type)}</span>` : ''}
            </div>`;

        if (source) {
            const caption = document.createElement('p');
            caption.className = 'im-source-note';
            caption.textContent = source;
            card.prepend(caption);
        }
        const journey = window.CareerJourney?.render(careerStages);
        if (journey) card.append(journey);

        if (reasons.length) {
            const shared = document.createElement('p');
            shared.className = 'journey-reasons';
            shared.textContent = '共通点　' + reasons.map(x => createExcerpt(x, 28)).join('・');
            card.append(shared);
        }

        const notes = document.createElement('dl');
        notes.className = 'journey-notes';
        for (const [label, value, limit] of [
            [decision.dilemma ? '迷い' : '背景', decision.dilemma || decision.trigger || decision.title, EXCERPT_LIMITS.dilemma],
            ['判断軸', decision.priority, EXCERPT_LIMITS.priority],
            ['その後', guest ? '' : decision.result, EXCERPT_LIMITS.result]
        ]) {
            if (!value) continue;
            const dt = document.createElement('dt');
            dt.textContent = label;
            const dd = document.createElement('dd');
            const sentence = value.match(/^[^。！？]+[。！？]/u)?.[0];
            dd.textContent = createExcerpt(sentence && sentence.length >= 16 ? sentence : value, limit);
            notes.append(dt, dd);
        }
        if (notes.childElementCount) card.append(notes);

        const footer = document.createElement('div');
        footer.className = 'home-career-card__footer';
        // 更新前のHTMLでは、濃色の背景に白文字を指定した要素が必要。
        const label = document.body?.hasAttribute?.('data-imnormal-journal')
            ? footer : document.createElement('span');
        if (label !== footer) {
            label.className = 'home-career-card__link';
            footer.append(label);
        }
        label.textContent = action;
        const arrow = document.createElement('span');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '→';
        label.append(arrow);
        card.append(footer);
        card.addEventListener('click', () => {
            trackCareerStoryClick(id, guest ? 'guest_preview' : 'similar', decision.id);
        });
        return card;
    }


    /* =========================================================
       PERSON META
       ========================================================= */

    function createPersonMetaHTML(
        story
    ) {

        const values =
            [];


        if (
            normalizeDisplayText(
                story.ageText
            )
        ) {

            values.push(
                story.ageText
            );

        }


        if (
            normalizeDisplayText(
                story.profession
            )
            &&
            ![
                '職種未設定',
                '職種非公開'
            ].includes(
                story.profession
            )
        ) {

            values.push(
                story.profession
            );

        }


        if (!values.length) {

            return '';

        }


        return `

            <p class="home-career-person__meta">

                ${
                    values

                        .map(
                            value => `

                                <span>

                                    ${escapeHTML(
                                        value
                                    )}

                                </span>

                            `
                        )

                        .join('')
                }

            </p>

        `;

    }


    /* =========================================================
       SIMILARITY REASONS
       ========================================================= */

    function normalizeSimilarityReasons(
        values
    ) {

        if (
            !Array.isArray(
                values
            )
        ) {

            return [];

        }


        const result =
            [];

        const used =
            new Set();


        values.forEach(
            value => {

                const text =
                    normalizeDisplayText(
                        value
                    );


                if (
                    !text
                    ||
                    used.has(
                        text
                    )
                ) {

                    return;

                }


                used.add(
                    text
                );


                result.push(
                    text
                );

            }
        );


        return result;

    }


    /* =========================================================
       HOME EXCERPT

       詳細画面の本文は変更しない。
       ========================================================= */

    function createExcerpt(
        value,
        maxLength
    ) {

        const text =
            normalizeDisplayText(
                value
            )

                .replace(
                    /\s+/g,
                    ' '
                )

                .trim();


        if (!text) {
            return '';
        }


        const characters =
            Array.from(
                text
            );


        if (
            characters.length
            <=
            maxLength
        ) {

            return text;

        }


        const sliced =
            characters

                .slice(
                    0,
                    maxLength
                )

                .join('');


        /*
         * 可能なら句点などで自然に切る。
         */
        let bestIndex =
            -1;


        [
            '。',
            '！',
            '？',
            '!',
            '?'
        ]
            .forEach(
                mark => {

                    bestIndex =
                        Math.max(
                            bestIndex,
                            sliced.lastIndexOf(
                                mark
                            )
                        );

                }
            );


        if (
            bestIndex
            >=
            Math.floor(
                maxLength
                *
                0.58
            )
        ) {

            return sliced

                .slice(
                    0,
                    bestIndex + 1
                )

                .trim();

        }


        return (
            sliced.trim()
            +
            '…'
        );

    }


    /* =========================================================
       DETAIL URL
       ========================================================= */

    function createCareerDetailUrl(
        careerId,
        decisionId
    ) {

        const params =
            new URLSearchParams();


        params.set(
            'id',
            String(
                careerId
            )
        );


        if (
            decisionId !== null
            &&
            decisionId !== undefined
            &&
            String(
                decisionId
            ).trim()
        ) {

            params.set(
                'decision_id',
                String(
                    decisionId
                )
            );

        }


        return (
            'Career_detail.html?'
            +
            params.toString()
        );

    }


    /* =========================================================
       LOGIN
       ========================================================= */

    async function checkLoginStatus() {

        try {

            const response =
                await fetch(
                    LOGIN_STATUS_API,
                    {
                        method:
                            'GET',

                        credentials:
                            'include',

                        headers: {
                            Accept:
                                'application/json'
                        }
                    }
                );


            /*
             * 現行仕様：
             * 未ログインは401、
             * ログイン済みは2xx。
             */
            return response.ok;


        } catch (error) {

            return false;

        }

    }


    /* =========================================================
       AGE
       ========================================================= */

    function normalizeAgeText(
        value
    ) {

        if (
            value === null
            ||
            value === undefined
            ||
            value === ''
        ) {

            return '';

        }


        const text =
            String(
                value
            ).trim();


        if (!text) {
            return '';
        }


        /*
         * APIが既に
         * 30代
         * のように返している。
         */
        if (
            text.includes(
                '代'
            )
        ) {

            return text;

        }


        const numeric =
            Number(
                text
            );


        if (
            !Number.isFinite(
                numeric
            )
            ||
            numeric <= 0
        ) {

            return '';

        }


        if (
            numeric < 20
        ) {

            return '10代';

        }


        if (
            numeric >= 60
        ) {

            return '60代以上';

        }


        const decade =
            Math.floor(
                numeric / 10
            )
            *
            10;


        return `${decade}代`;

    }


    /* =========================================================
       CALCULATE AGE
       ========================================================= */

    function calculateAge(
        birthYear
    ) {

        const year =
            Number(
                birthYear
            );


        if (
            !Number.isFinite(
                year
            )
            ||
            year <= 1900
        ) {

            return null;

        }


        const currentYear =
            new Date()
                .getFullYear();


        const age =
            currentYear
            -
            year;


        return (
            age > 0
                ? age
                : null
        );

    }


    /* =========================================================
       ANALYTICS
       ========================================================= */

    function trackCareerStoryClick(storyId, sectionName, decisionId) {
        if (typeof gtag !== 'function' || !/^[1-9]\d*$/.test(storyId)) return;
        const decision = /^[1-9]\d*$/.test(decisionId) ? String(decisionId) : '';
        try {
            gtag('event', decision ? 'career_story_click' : 'career_profile_click', {
                career_id: String(storyId),
                decision_id: decision,
                section_name: sectionName,
                page_type: 'career_home'
            });
        } catch {} // 計測の成否に関係なく体験談に進める。
    }


    /* =========================================================
       INITIAL
       ========================================================= */

    function getInitial(
        name
    ) {

        const value =
            normalizeDisplayText(
                name
            );


        if (!value) {
            return '人';
        }


        const first =
            Array.from(
                value
            )[0];


        if (
            /^[a-zA-Z]$/.test(
                first
            )
        ) {

            return first.toUpperCase();

        }


        return first;

    }


    /* =========================================================
       TEXT
       ========================================================= */

    function normalizeDisplayText(
        value
    ) {

        if (
            value === null
            ||
            value === undefined
        ) {

            return '';

        }


        const text =
            String(
                value
            ).trim();


        if (!text) {
            return '';
        }


        if (
            [
                'null',
                'undefined',
                'none',
                'n/a'
            ].includes(
                text.toLowerCase()
            )
        ) {

            return '';

        }


        return text;

    }


    /* =========================================================
       ESCAPE HTML
       ========================================================= */

    function escapeHTML(
        value
    ) {

        return String(
            value
            ??
            ''
        )

            .replace(
                /&/g,
                '&amp;'
            )

            .replace(
                /</g,
                '&lt;'
            )

            .replace(
                />/g,
                '&gt;'
            )

            .replace(
                /"/g,
                '&quot;'
            )

            .replace(
                /'/g,
                '&#039;'
            );

    }


    /* =========================================================
   MOBILE STORY CAROUSEL INDICATORS
   ========================================================= */

function setupStoryCarouselIndicators(
    list,
    indicators
) {

    if (
        !list
        ||
        !indicators
    ) {

        return;

    }


    const mobileMedia =
        window.matchMedia(
            '(max-width: 768px)'
        );


    const compact = window.matchMedia('(max-width: 450px)');

    function getCards() {

        return Array.from(
            list.querySelectorAll(
                '.home-career-card'
            )
        );

    }


    function updateActiveIndicator() {

        if (
            !mobileMedia.matches
        ) {

            return;

        }


        const cards =
            getCards();


        const buttons =
            Array.from(
                indicators.querySelectorAll(
                    'button'
                )
            );


        if (
            !cards.length
            ||
            !buttons.length
        ) {

            return;

        }


        const listRect =
            list.getBoundingClientRect();


        let activeIndex =
            0;


        let smallestDistance =
            Number.POSITIVE_INFINITY;


        cards.forEach(
            (
                card,
                index
            ) => {

                const cardRect =
                    card.getBoundingClientRect();


                const distance =
                    Math.abs(
                        cardRect.left
                        -
                        listRect.left
                    );


                if (
                    distance
                    <
                    smallestDistance
                ) {

                    smallestDistance =
                        distance;


                    activeIndex =
                        index;

                }

            }
        );


        buttons.forEach(
            (
                button,
                index
            ) => {

                // 6枚目にも移動できるよう、選択中の前後で5つの点を切り替える。
                const first = Math.min(Math.max(0, activeIndex - 2), Math.max(0, cards.length - 5));
                button.hidden = compact.matches && (index < first || index >= first + 5);
                button.classList.toggle(
                    'active',
                    index ===
                    activeIndex
                );


                button.setAttribute(
                    'aria-current',
                    index === activeIndex
                        ? 'true'
                        : 'false'
                );

            }
        );

    }


    function renderIndicators() {

        const cards =
            getCards();


        indicators.innerHTML =
            '';


        /*
         * PCでは非表示。
         * 1件しかない場合も不要。
         */
        if (
            !mobileMedia.matches
            ||
            cards.length <= 1
        ) {

            indicators.style.display =
                'none';


            return;

        }


        indicators.style.display =
            'flex';


        cards.forEach(
            (
                card,
                index
            ) => {

                const button =
                    document.createElement(
                        'button'
                    );


                button.type =
                    'button';


                button.setAttribute(
                    'aria-label',
                    `${index + 1}件目のCareer Storyへ`
                );


                if (
                    index === 0
                ) {

                    button.classList.add(
                        'active'
                    );


                    button.setAttribute(
                        'aria-current',
                        'true'
                    );

                }


                button.addEventListener(
                    'click',
                    () => {

                        const listRect =
                            list.getBoundingClientRect();


                        const cardRect =
                            card.getBoundingClientRect();


                        const targetLeft =
                            list.scrollLeft
                            +
                            (
                                cardRect.left
                                -
                                listRect.left
                            );


                        list.scrollTo({

                            left:
                                targetLeft,

                            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                                ? 'instant' : 'smooth'

                        });

                    }
                );


                indicators.appendChild(
                    button
                );

            }
        );


        updateActiveIndicator();

    }


    let ticking =
        false;


    list.addEventListener(
        'scroll',
        () => {

            if (
                ticking
            ) {

                return;

            }


            ticking =
                true;


            window.requestAnimationFrame(
                () => {

                    updateActiveIndicator();


                    ticking =
                        false;

                }
            );

        },
        {
            passive:
                true
        }
    );


    if (
        typeof mobileMedia.addEventListener ===
        'function'
    ) {

        compact.addEventListener('change', updateActiveIndicator);
        mobileMedia.addEventListener(
            'change',
            renderIndicators
        );

    }


    renderIndicators();

}


})();
