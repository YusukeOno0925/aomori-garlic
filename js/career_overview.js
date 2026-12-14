document.addEventListener('DOMContentLoaded', () => {

    'use strict';

    /* ==========================================
       01. CONFIG
    ========================================== */

    const API_URL = '/career-overview/';
    const THEME_API_URL = '/career-stories-by-theme/';

    const ITEMS_PER_PAGE = 12;
    const OVERVIEW_LIMIT = 300;

    const ROUTE_ORDER = [
        'change',
        'stay',
        'internal'
    ];

    const DILEMMA_GROUP_LABELS = {
        growth: '成長機会',
        income: '年収・待遇',
        workstyle: '働き方・生活',
        role: '仕事内容・役割',
        relationship: '人間関係・組織',
        stability: '安定・将来不安'
    };


    /* ==========================================
       02. SEO TOPIC COPY
    ========================================== */

    const OVERVIEW_TOPIC_COPY = {

        income: {
            title:
                '年収・待遇で転職するか迷うときに｜経験者の迷いと判断軸 - Career GPS',

            heading:
                '年収を上げるために、<br>転職するか、今の会社に残るか。',

            lead:
                '収入を上げたい一方で、今の職場の人間関係や次の役割も大切にしたい。経験者が何に迷い、何を重視したかを読み比べられます。',

            indexable: true
        },

        relationship: {
            title:
                '人間関係で転職するか迷うときに｜経験者の迷いと判断軸 - Career GPS',

            heading:
                '職場の人間関係と転職。<br>何を大切にする？',

            lead:
                '仕事内容にはやりがいがあっても、上司やチームとの関係で環境を変えたいことがあります。経験者が迷った選択肢と、重視した職場のあり方を比べられます。',

            indexable: true
        },

        growth: {
            title:
                '成長のために転職するか迷うときに｜残留・異動と比べた判断軸 - Career GPS',

            heading:
                '成長のために、転職するか。<br>今の会社で挑戦を続けるか。',

            lead:
                '会社を変えて経験を広げるか、今の会社で専門性や役割を深めるか。経験者が得たいと思った経験と、選択で重視したことを読み比べられます。',

            indexable: true
        },

        workstyle: {
            title:
                '働き方で転職するか迷うときに｜経験者の迷いと判断軸 - Career GPS',

            heading:
                '好きな仕事を続けながら、<br>働き方を変えられるか。',

            lead:
                '仕事内容への満足と、時間・場所・生活との両立。転職や社内異動を考えた経験者の、迷いと判断軸を探せます。',

            indexable: false
        },

        role: {
            title:
                '仕事内容で転職するか迷うときに｜経験者の迷いと判断軸 - Career GPS',

            heading:
                'やりたい仕事に近づくには、<br>転職か、今の会社での挑戦か。',

            lead:
                '今の専門性を深めるか、役割を変えるか。転職と社内異動などを比べた経験者が、仕事内容について何を重視したかを探せます。',

            indexable: false
        },

        stability: {
            title:
                '会社の安定と将来性で迷うときに｜経験者のキャリア選択 - Career GPS',

            heading:
                '今の会社の安定と、<br>これからの経験をどう考える？',

            lead:
                '今の会社に残るか、新しい環境へ進むか。将来への不安を感じた経験者が、どんな経験やスキルを重視したかを探せます。',

            indexable: false
        }

    };


    /* ==========================================
       03. URL PARAMETERS
    ========================================== */

    function readOverviewDilemma(value) {
        return Object.prototype.hasOwnProperty.call(
            DILEMMA_GROUP_LABELS,
            value
        ) ? value : '';
    }

    function readOverviewChoice(value) {
        return ROUTE_ORDER.includes(value) ? value : '';
    }

    const urlParams = new URLSearchParams(window.location.search);

    const pageTheme = (
        urlParams.get('theme') || ''
    ).trim().toLowerCase();

    const isThemeMode = Boolean(pageTheme);
    const isChangeTheme = pageTheme === 'change';


    /* ==========================================
       04. STATE
    ========================================== */

    let allCareers = [];
    let filteredCareers = [];

    let currentPage = readOverviewPageNumber();

    let initialPagePending = true;

    let selectedTheme = '';

    let selectedDecisionPath = isChangeTheme
        ? readOverviewChoice(urlParams.get('choice'))
        : '';

    let selectedDilemmaGroup = isChangeTheme
        ? readOverviewDilemma(urlParams.get('dilemma'))
        : '';

    let overviewCareersLoaded = false;


    /* ==========================================
       05. DOM
    ========================================== */

    const overviewPage =
        document.getElementById('career-overview-page');

    const searchPanel =
        document.getElementById('career-search-panel');

    const decisionExplorer =
        document.getElementById('career-decision-path-panel');

    const searchInput =
        document.getElementById('search');

    const industryFilter =
        document.getElementById('filter-industry');

    const ageFilter =
        document.getElementById('filter-age');

    const incomeFilter =
        document.getElementById('filter-income');

    const resetButton =
        document.getElementById('reset-career-filter');

    const careerList =
        document.getElementById('career-list');

    const resultCount =
        document.getElementById('career-result-count');

    const emptyState =
        document.getElementById('career-empty-state');

    const paginationContainer =
        document.getElementById('pagination-container');

    const themeButtons =
        document.querySelectorAll('.career-theme-chip');

    const dilemmaButtons =
        document.querySelectorAll('.career-dilemma-button');

    const dilemmaCountElements =
        document.querySelectorAll('[data-dilemma-group-count]');

    const decisionPathButtons =
        document.querySelectorAll('.career-decision-path-button');

    const decisionPathCountElements =
        document.querySelectorAll('[data-decision-path-count]');

    const overviewEyebrow =
        document.getElementById('career-overview-eyebrow');

    const overviewTitle =
        document.getElementById('career-overview-title');

    const overviewLead =
        document.getElementById('career-overview-lead');

    const storySectionEyebrow =
        document.getElementById('career-story-section-eyebrow');

    const storySectionTitle =
        document.getElementById('career-story-section-title');

    const storySectionLead =
        document.getElementById('career-story-section-lead');

    const currentViewSection =
        document.getElementById('career-current-view');

    const currentViewTitle =
        document.getElementById('career-current-view-title');

    const currentViewCount =
        document.getElementById('career-current-view-count');

    const currentViewRouteCountElements =
        document.querySelectorAll('[data-current-view-route-count]');

    const currentViewRouteElements =
        document.querySelectorAll('[data-current-view-route]');


    /* ==========================================
       06. PAGE MODE
    ========================================== */

    overviewPage?.classList.toggle(
        'is-theme-mode',
        isThemeMode
    );

    overviewPage?.classList.toggle(
        'is-change-theme',
        isChangeTheme
    );

    if (searchPanel) {
        searchPanel.hidden = isChangeTheme;
    }

    if (decisionExplorer) {
        decisionExplorer.hidden = !isChangeTheme;
    }

    const activeView = isChangeTheme
        ? 'change'
        : isThemeMode
            ? ''
            : 'people';

    document.querySelectorAll('[data-career-view]').forEach(link => {

        if (link.dataset.careerView === activeView) {
            link.setAttribute('aria-current', 'page');
        } else {
            link.removeAttribute('aria-current');
        }

    });

    if (isChangeTheme) {
        updateThemeModeCopy({});
    }

    const baseTitle = document.title;

    const baseDescription = document.querySelector(
        'meta[name="description"]'
    ).content;

    const retryButton =
        document.getElementById('career-overview-retry');

    const emptyTitle = emptyState.querySelector(
        '.career-empty-state__title'
    );

    const emptyHelp = emptyState.querySelector(
        'p:not(.career-empty-state__title)'
    );

    const defaultEmpty = [
        emptyTitle.textContent.trim(),
        emptyHelp.textContent.trim()
    ];

    const isBackNavigation =
        performance.getEntriesByType('navigation')[0]?.type
        === 'back_forward';

    const relatedTopics =
        document.querySelector('.career-related-topics');

    if (relatedTopics) {
        relatedTopics.hidden = isChangeTheme;
    }

    updateOverviewSearchMetadata();


    /* ==========================================
       07. TOPIC VIEW
    ========================================== */

    function updateOverviewTopicView() {

        if (!isChangeTheme) return;

        const copy =
            OVERVIEW_TOPIC_COPY[selectedDilemmaGroup];

        if (overviewTitle) {

            overviewTitle.innerHTML = copy
                ? copy.heading
                : '転職するか、残るか。<br>同じ迷いにいた人は、何を選んだ？';

        }

        if (overviewLead) {

            overviewLead.textContent = copy
                ? copy.lead
                : '自分と近い迷いを選んで、違う選択と、その後を見てみましょう。';

        }

        dilemmaButtons.forEach(link => {

            const group = link.dataset.dilemmaGroup || '';

            const active =
                group === selectedDilemmaGroup;

            link.classList.toggle('active', active);

            if (active) {

                link.setAttribute(
                    'aria-current',
                    'page'
                );

            } else {

                link.removeAttribute('aria-current');

            }

            if (link.tagName === 'A') {

                link.href = createOverviewPageUrl(
                    1,
                    group,
                    selectedDecisionPath
                );

            }

        });

        decisionPathButtons.forEach(button => {

            const active =
                (button.dataset.decisionPath || '') ===
                selectedDecisionPath;

            button.classList.toggle('active', active);

            button.setAttribute(
                'aria-pressed',
                String(active)
            );

        });

    }


    /* ==========================================
       08. ACTIVE FILTER POSITION
    ========================================== */

    function revealSelectedFilters() {

        if (!isChangeTheme) return;

        const selectors = [
            '.career-dilemma-filter',
            '.career-decision-path-filter'
        ];

        for (const selector of selectors) {

            const row = document.querySelector(selector);

            const active = row?.querySelector('.active');

            if (!active || row.scrollWidth <= row.clientWidth) {
                continue;
            }

            const box = row.getBoundingClientRect();

            const item = active.getBoundingClientRect();

            if (item.right > box.right || item.left < box.left) {

                row.scrollLeft += (
                    item.left +
                    item.right -
                    box.left -
                    box.right
                ) / 2;

            }

        }

    }


    /* ==========================================
       09. SEO METADATA
    ========================================== */

    function updateOverviewSearchMetadata() {

        const local = hasLocalOverviewFilters();

        const page = local ? 1 : currentPage;

        const copy = isChangeTheme
            ? OVERVIEW_TOPIC_COPY[selectedDilemmaGroup]
            : null;

        let title = baseTitle;

        let description = baseDescription;

        if (isChangeTheme) {

            title = copy?.title ||
                '転職するか迷う・不安なときに｜経験者の選択と判断軸を比べる - Career GPS';

            description = copy?.lead ||
                '転職するか、今の会社に残るか、社内異動するか。経験者が何に迷い、何を重視したのかを読み比べられます。';

        } else if (isThemeMode && overviewCareersLoaded) {

            title =
                `${overviewTitle.textContent.trim()} - Career GPS`;

            description =
                overviewLead.textContent.trim();

        }

        // ページごとのタイトル
        if (page > 1) {

            title =
                title.replace(/ - Career GPS$/, '') +
                `（${page}ページ目） - Career GPS`;

            description =
                `体験談一覧の${page}ページ目。${description}`;

        }

        document.title = title;


        function setMeta(attribute, key, content) {

            let meta = document.querySelector(
                `meta[${attribute}="${key}"]`
            );

            if (!meta) {

                meta = document.createElement('meta');

                meta.setAttribute(attribute, key);

                document.head.appendChild(meta);

            }

            meta.content = content;

        }


        // 通信エラーと実際の0件を区別
        const empty =
            overviewCareersLoaded &&
            !filteredCareers.length;

        const noindex =
            selectedDecisionPath ||
            local ||
            (copy && !copy.indexable) ||
            empty;

        const canonicalUrl = new URL(
            createOverviewPageUrl(page),
            'https://www.imnormal.jp/'
        ).href;

        let canonical = document.querySelector(
            'link[rel="canonical"]'
        );

        if (!canonical) {

            canonical = document.createElement('link');

            canonical.rel = 'canonical';

            document.head.appendChild(canonical);

        }

        canonical.href = canonicalUrl;

        setMeta(
            'name',
            'description',
            description
        );

        setMeta(
            'name',
            'robots',
            noindex ? 'noindex,follow' : 'index,follow'
        );

        setMeta(
            'property',
            'og:title',
            title
        );

        setMeta(
            'property',
            'og:description',
            description
        );

        setMeta(
            'property',
            'og:url',
            canonicalUrl
        );

    }


    /* ==========================================
       10. API INITIAL LOAD
    ========================================== */

    retryButton?.addEventListener(
        'click',
        loadOverview
    );

    loadOverview();


    function hasCareerId(row) {

        const id = row?.id;

        return (
            typeof id === 'string' ||
            typeof id === 'number'
        ) && Boolean(normalizeDisplayText(id));

    }


    async function loadOverview() {

        overviewCareersLoaded = false;

        emptyState.hidden = true;

        emptyTitle.textContent = defaultEmpty[0];
        emptyHelp.textContent = defaultEmpty[1];

        if (retryButton) {
            retryButton.hidden = true;
        }

        careerList.setAttribute('aria-busy', 'true');

        resultCount.textContent = '読み込み中…';

        paginationContainer.replaceChildren();

        const params = new URLSearchParams({
            theme: pageTheme,
            view: 'overview',
            limit: String(OVERVIEW_LIMIT)
        });

        const url = isThemeMode
            ? `${THEME_API_URL}?${params}`
            : API_URL;

        try {

            const response = await fetch(url, {
                method: 'GET',
                headers: {
                    Accept: 'application/json'
                },
                credentials: 'include'
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const data = await response.json();

            const records = isThemeMode
                ? data?.stories
                : data?.careers;

            if (!Array.isArray(records)) {

                throw new Error(
                    '一覧データの形式が一致しません'
                );

            }

            if (isThemeMode) {
                updateThemeModeCopy(data);
            }

            allCareers = records
                .filter(hasCareerId)
                .map(
                    isThemeMode
                        ? normalizeThemeCareer
                        : normalizeCareer
                );

            if (records.length && !allCareers.length) {

                throw new Error(
                    'プロフィールIDを取得できません'
                );

            }

            populateIndustryOptions();

            overviewCareersLoaded = true;

            const previous = restoreListPosition();

            applyFilters({
                restoredPage: previous?.page
            });

            if (previous) {

                window.scrollTo(0, previous.scrollY);

            } else if (
                !isBackNavigation &&
                window.location.hash === '#career-story-section-title'
            ) {

                storySectionTitle?.scrollIntoView({
                    block: 'start'
                });

            }

        } catch (error) {

            console.error(
                'キャリア一覧の取得エラー',
                error
            );

            overviewCareersLoaded = false;

            careerList.replaceChildren();
            paginationContainer.replaceChildren();

            resultCount.textContent = '';

            if (currentViewSection) {
                currentViewSection.hidden = true;
            }

            emptyState.hidden = false;

            emptyTitle.textContent =
                '体験談を読み込めませんでした';

            emptyHelp.textContent =
                '時間をおいてもう一度お試しください。';

            if (retryButton) {
                retryButton.hidden = false;
            }

            updateOverviewSearchMetadata();

        } finally {

            careerList.setAttribute(
                'aria-busy',
                'false'
            );

        }

    }


    /* ==========================================
       11. THEME MODE COPY
    ========================================== */

    function updateThemeModeCopy(data) {

        if (overviewEyebrow) {

            overviewEyebrow.textContent =
                'CAREER DECISIONS';

        }

        if (isChangeTheme) {

            updateOverviewTopicView();
            updateStorySectionCopy();

            return;

        }

        if (overviewTitle) {

            overviewTitle.textContent =
                data.theme_title ||
                '今の悩みからCareer Storyを探す';

        }

        if (overviewLead) {

            overviewLead.textContent =
                data.theme_description ||
                '同じような分岐に立った人の選択を見てみましょう。';

        }

        if (storySectionEyebrow) {

            storySectionEyebrow.textContent =
                'STORIES FROM THE SAME DILEMMA';

        }

        if (storySectionTitle) {

            storySectionTitle.textContent =
                '同じ悩みを経験したCareer Story';

        }

        if (storySectionLead) {

            storySectionLead.textContent =
                '同じような分岐に立った人が、何を考え、何を選んだのか。';

        }

    }


    function updateStorySectionCopy() {

        if (!isChangeTheme) return;

        const dilemmaLabel = selectedDilemmaGroup
            ? DILEMMA_GROUP_LABELS[selectedDilemmaGroup] || ''
            : '';

        const routeLabel = selectedDecisionPath
            ? getFallbackRouteLabel(selectedDecisionPath)
            : '';

        if (storySectionEyebrow) {

            storySectionEyebrow.textContent =
                'DECISION STORIES';

        }

        if (storySectionTitle) {

            if (dilemmaLabel && routeLabel) {

                storySectionTitle.textContent =
                    `「${dilemmaLabel}」で迷い、「${routeLabel}」を選んだ人`;

            } else if (dilemmaLabel) {

                storySectionTitle.textContent =
                    `「${dilemmaLabel}」で迷った人の選択`;

            } else if (routeLabel) {

                storySectionTitle.textContent =
                    `「${routeLabel}」を選んだ人のCareer Story`;

            } else {

                storySectionTitle.textContent =
                    '転職するか迷った人の、選択とその後';

            }

        }

        if (storySectionLead) {

            storySectionLead.textContent =
                '何に迷い、何を大切にし、どんな道を選び、その後どうなったのかを比べられます。';

        }

    }


    /* ==========================================
       12. NORMALIZE DATA
    ========================================== */

    function normalizeThemeCareer(story) {

        const uniqueStages =
            normalizeStages(story?.careerStages);

        const decision =
            normalizeDecision(story?.decision);

        const age =
            normalizeNumericAge(story?.age);

        return {

            id: story?.id,

            name:
                normalizeDisplayText(story?.username) ||
                'Anonymous',

            profession:
                normalizeDisplayText(story?.profession) ||
                '職種未設定',

            age,

            birthYear: age
                ? new Date().getFullYear() - age
                : null,

            income: '未設定',

            careerStages: uniqueStages,

            companies:
                buildCompaniesFromStages(uniqueStages),

            career_type: '',

            decision,

            theme_match_score:
                Number(story?.theme_match_score) || 0,

            theme_match_reasons:
                Array.isArray(story?.theme_match_reasons)
                    ? story.theme_match_reasons
                    : [],

            isThemeStory: true

        };

    }


    function normalizeDecision(value) {

        if (!value || typeof value !== 'object') {
            return null;
        }

        return {

            ...value,

            decision_path:
                value.decision_path || null,

            dilemma_groups:
                Array.isArray(value.dilemma_groups)
                    ? value.dilemma_groups
                    : [],

            primary_dilemma_group:
                value.primary_dilemma_group &&
                typeof value.primary_dilemma_group === 'object'
                    ? value.primary_dilemma_group
                    : null

        };

    }


    function normalizeNumericAge(value) {

        if (
            value === null ||
            value === undefined ||
            value === ''
        ) {
            return null;
        }

        const number = Number(value);

        return Number.isFinite(number) && number > 0
            ? number
            : null;

    }


    function normalizeStages(stages) {

        const source = Array.isArray(stages)
            ? stages
            : [];

        const uniqueStages = [];

        const stageKeys = new Set();

        source.forEach(stage => {

            const year = stage?.year ?? '';

            const label =
                normalizeDisplayText(stage?.stage);

            const type =
                normalizeDisplayText(stage?.type);

            if (!label) return;

            const key = `${year}-${label}-${type}`;

            if (stageKeys.has(key)) return;

            stageKeys.add(key);

            uniqueStages.push({
                ...stage,
                year,
                stage: label,
                type
            });

        });

        uniqueStages.sort((a, b) => {

            const yearA = Number(a.year) || 9999;
            const yearB = Number(b.year) || 9999;

            return yearA - yearB;

        });

        return uniqueStages;

    }


    function buildCompaniesFromStages(stages) {

        return stages
            .filter(stage => stage.type === 'company')
            .map(stage => ({

                name: String(stage.stage || '')
                    .replace(/\s*入社$/, ''),

                industry: '不明',

                startYear: stage.year

            }));

    }


    function normalizeCareer(career) {

        const uniqueStages =
            normalizeStages(career?.careerStages);

        return {

            ...career,

            name:
                normalizeDisplayText(career?.name) ||
                'Anonymous',

            profession:
                normalizeDisplayText(career?.profession) ||
                '職種未設定',

            income:
                normalizeIncome(career?.income),

            careerStages:
                uniqueStages,

            companies:
                Array.isArray(career?.companies)
                    ? career.companies
                    : [],

            career_type:
                career?.career_type || '',

            age:
                calculateAge(career?.birthYear),

            decision:
                normalizeDecision(career?.decision),

            isThemeStory: false

        };

    }


    function normalizeIncome(income) {

        if (
            !Array.isArray(income) ||
            !income.length ||
            !income[0] ||
            !income[0].income
        ) {

            return '未設定';

        }

        return income[0].income;

    }


    function calculateAge(birthYear) {

        const year = Number(birthYear);

        if (!year) return null;

        return new Date().getFullYear() - year;

    }


    /* ==========================================
       13. INDUSTRY OPTIONS
    ========================================== */

    function populateIndustryOptions() {

        if (!industryFilter) return;

        while (industryFilter.options.length > 1) {
            industryFilter.remove(1);
        }

        const industries = new Set();

        allCareers.forEach(career => {

            (career.companies || []).forEach(company => {

                if (
                    company?.industry &&
                    company.industry !== '不明'
                ) {

                    industries.add(company.industry);

                }

            });

        });

        [...industries]
            .sort((a, b) => a.localeCompare(b, 'ja'))
            .forEach(industry => {

                const option =
                    document.createElement('option');

                option.value = industry;

                option.textContent = industry;

                industryFilter.appendChild(option);

            });

    }


    /* ==========================================
       14. FILTERS
       V2 表示優先順位を改善
    ========================================== */

    function applyFilters(options = {}) {

        if (!overviewCareersLoaded) {

            if (isChangeTheme) {

                if (options.pushHistory) {
                    currentPage = 1;
                }

                updateOverviewTopicView();
                updateStorySectionCopy();

                syncOverviewPageUrl(
                    options.pushHistory === true
                );

            }

            updateOverviewSearchMetadata();

            return;

        }

        const keyword = searchTerms();

        const selectedIndustry =
            industryFilter ? industryFilter.value : '';

        const selectedAge =
            ageFilter ? ageFilter.value : '';

        const selectedIncome =
            incomeFilter ? incomeFilter.value : '';


        filteredCareers = allCareers.filter(career =>

            matchesKeyword(career, keyword) &&

            matchesIndustry(
                career,
                selectedIndustry
            ) &&

            matchesAge(
                career,
                selectedAge
            ) &&

            matchesIncome(
                career,
                selectedIncome
            ) &&

            matchesTheme(
                career,
                selectedTheme
            ) &&

            matchesDilemmaGroup(
                career,
                selectedDilemmaGroup
            ) &&

            matchesDecisionPath(
                career,
                selectedDecisionPath
            )

        );


        /* ------------------------------------------
           V2追加
           体験談あり → 経歴あり → その他
        ------------------------------------------ */

        if (!isThemeMode && !hasActiveOverviewFilters()) {

            const rank = career => {

                const decision = career.decision;

                if (
                    getDilemmaText(decision) ||
                    normalizeDisplayText(
                        decision?.priority_text
                    )
                ) {
                    return 0;
                }

                if (career.careerStages.length) {
                    return 1;
                }

                return 2;

            };

            filteredCareers.sort(
                (a, b) => rank(a) - rank(b)
            );

        }


        const totalPages = Math.max(
            1,
            Math.ceil(
                filteredCareers.length / ITEMS_PER_PAGE
            )
        );

        const requestedPage =
            options.restoredPage ??
            (
                initialPagePending &&
                (
                    isChangeTheme ||
                    !hasActiveOverviewFilters()
                )
                    ? readOverviewPageNumber()
                    : 1
            );

        currentPage = Math.min(
            requestedPage,
            totalPages
        );

        initialPagePending = false;


        if (isChangeTheme) {

            if (selectedDilemmaGroup) {

                filteredCareers.sort((left, right) =>

                    Number(
                        right.decision
                            ?.primary_dilemma_group
                            ?.key === selectedDilemmaGroup
                    ) -

                    Number(
                        left.decision
                            ?.primary_dilemma_group
                            ?.key === selectedDilemmaGroup
                    )

                );

            }

            updateOverviewTopicView();

            renderExplorerCounts();

            updateCurrentView();

            updateStorySectionCopy();

            revealSelectedFilters();

        }

        render();

        syncOverviewPageUrl(
            options.pushHistory === true
        );

    }


    /* ==========================================
       15. KEYWORD SEARCH
       大学名・会社名の複数検索
    ========================================== */

    function normalizeKeyword(value) {

        return String(value ?? '')
            .normalize('NFKC')
            .toLowerCase();

    }


    function searchTerms() {

        return normalizeKeyword(searchInput?.value)
            .split(/\s+/)
            .filter(Boolean);

    }


    function matchesKeyword(career, terms) {

        if (!terms.length) return true;

        const decision = career.decision || {};

        const fields = [

            career.name,

            career.profession,

            career.career_type,

            ...career.companies.flatMap(company => [
                company?.name,
                company?.industry
            ]),

            ...career.careerStages.map(
                stage => stage.stage
            ),

            decision.decision_type,
            decision.title,
            decision.trigger_text,
            decision.dilemma_text,
            decision.priority_text,
            decision.result_text

        ];

        const text = normalizeKeyword(
            fields.join(' ')
        );

        return terms.every(
            term => text.includes(term)
        );

    }


    /* ==========================================
       16. OTHER SEARCH CONDITIONS
    ========================================== */

    function matchesIndustry(career, selectedIndustry) {

        if (!selectedIndustry) return true;

        return (career.companies || []).some(
            company =>
                company?.industry === selectedIndustry
        );

    }


    function matchesAge(career, selectedAge) {

        if (!selectedAge) return true;

        if (!career.age) return false;

        const age = career.age;

        switch (selectedAge) {

            case '20':
                return age >= 20 && age < 30;

            case '30':
                return age >= 30 && age < 40;

            case '40':
                return age >= 40 && age < 50;

            case '50':
                return age >= 50;

            default:
                return true;

        }

    }


    function matchesIncome(career, selectedIncome) {

        if (!selectedIncome) return true;

        return career.income === selectedIncome;

    }


    function matchesTheme(career, theme) {

        if (!theme) return true;

        const careerType =
            (career.career_type || '').toLowerCase();

        const profession =
            (career.profession || '').toLowerCase();

        if (theme === '転職') {

            return (
                (career.careerStages || []).length >= 3 ||
                (career.companies || []).length >= 2
            );

        }

        return (
            careerType.includes(theme.toLowerCase()) ||
            profession.includes(theme.toLowerCase())
        );

    }


    /* ==========================================
       17. DILEMMA GROUP
    ========================================== */

    function matchesDilemmaGroup(career, groupKey) {

        if (!isChangeTheme || !groupKey) {
            return true;
        }

        return careerHasDilemmaGroup(
            career,
            groupKey
        );

    }


    function careerHasDilemmaGroup(career, groupKey) {

        const decision = career?.decision || {};

        const groups = Array.isArray(
            decision.dilemma_groups
        )
            ? decision.dilemma_groups
            : [];

        const groupMatched = groups.some(
            group =>
                normalizeDisplayText(group?.key) === groupKey
        );

        if (groupMatched) return true;

        return normalizeDisplayText(
            decision?.primary_dilemma_group?.key
        ) === groupKey;

    }


    /* ==========================================
       18. DECISION PATH
    ========================================== */

    function getDecisionPath(decision) {

        const backendPath = decision?.decision_path;

        const backendObjectKey =
            normalizeDisplayText(backendPath?.key);

        if (
            backendObjectKey &&
            ROUTE_ORDER.includes(backendObjectKey)
        ) {

            return {

                key: backendObjectKey,

                label:
                    normalizeDisplayText(
                        backendPath?.label
                    ) ||
                    getFallbackRouteLabel(
                        backendObjectKey
                    )

            };

        }

        const backendStringKey =
            typeof backendPath === 'string'
                ? normalizeDisplayText(backendPath)
                : '';

        if (
            backendStringKey &&
            ROUTE_ORDER.includes(backendStringKey)
        ) {

            return {

                key: backendStringKey,

                label: getFallbackRouteLabel(
                    backendStringKey
                )

            };

        }

        return getDecisionPathFallback(
            decision?.decision_type
        );

    }


    function getDecisionPathFallback(decisionType) {

        const type =
            normalizeDisplayText(decisionType);

        if (type === '転職') {

            return {
                key: 'change',
                label: '転職した'
            };

        }

        if (
            [
                '現職継続',
                '継続',
                '残留',
                '現職に残る'
            ].includes(type)
        ) {

            return {
                key: 'stay',
                label: '残った'
            };

        }

        if (
            [
                '異動',
                '社内異動',
                '役割変更'
            ].includes(type)
        ) {

            return {
                key: 'internal',
                label: '社内異動した'
            };

        }

        return {
            key: 'other',
            label: type || 'その他の道を選んだ'
        };

    }


    function getFallbackRouteLabel(routeKey) {

        const labels = {

            change: '転職した',
            stay: '残った',
            internal: '社内異動した'

        };

        return labels[routeKey] || '選択';

    }


    function matchesDecisionPath(career, selectedPath) {

        if (!isChangeTheme || !selectedPath) {
            return true;
        }

        const path = getDecisionPath(
            career.decision || {}
        );

        return path.key === selectedPath;

    }


    /* ==========================================
       19. CURRENT VIEW
    ========================================== */

    function updateCurrentView() {

        if (!isChangeTheme || !currentViewSection) {
            return;
        }

        const dilemmaLabel = selectedDilemmaGroup
            ? DILEMMA_GROUP_LABELS[selectedDilemmaGroup] || ''
            : '';

        const routeLabel = selectedDecisionPath
            ? getFallbackRouteLabel(selectedDecisionPath)
            : '';

        if (currentViewTitle) {

            if (dilemmaLabel && routeLabel) {

                currentViewTitle.textContent =
                    `「${dilemmaLabel}」で迷い、「${routeLabel}」を選んだ人`;

            } else if (dilemmaLabel) {

                currentViewTitle.textContent =
                    `「${dilemmaLabel}」で迷った人の選択`;

            } else if (routeLabel) {

                currentViewTitle.textContent =
                    `転職するか迷い、「${routeLabel}」を選んだ人`;

            } else {

                currentViewTitle.textContent =
                    '転職するか迷った人の選択';

            }

        }

        if (currentViewCount) {

            currentViewCount.textContent =
                String(filteredCareers.length);

        }

        const baseCareers = allCareers.filter(career => {

            if (!selectedDilemmaGroup) return true;

            return careerHasDilemmaGroup(
                career,
                selectedDilemmaGroup
            );

        });

        const routeCounts = {
            change: 0,
            stay: 0,
            internal: 0
        };

        baseCareers.forEach(career => {

            const path = getDecisionPath(
                career.decision || {}
            );

            if (
                Object.prototype.hasOwnProperty.call(
                    routeCounts,
                    path.key
                )
            ) {

                routeCounts[path.key]++;

            }

        });

        currentViewRouteCountElements.forEach(element => {

            const routeKey =
                element.dataset.currentViewRouteCount;

            element.textContent =
                String(routeCounts[routeKey] ?? 0);

        });

        currentViewRouteElements.forEach(element => {

            const routeKey =
                element.dataset.currentViewRoute;

            element.classList.toggle(
                'is-selected',
                Boolean(selectedDecisionPath) &&
                routeKey === selectedDecisionPath
            );

        });

        currentViewSection.hidden = false;

    }


    /* ==========================================
       20. EXPLORER COUNTS
    ========================================== */

    function renderExplorerCounts() {

        if (!isChangeTheme) return;

        renderDilemmaCounts();
        renderDecisionPathCounts();

    }


    function renderDilemmaCounts() {

        const base = allCareers.filter(career => {

            if (!selectedDecisionPath) {
                return true;
            }

            return getDecisionPath(
                career.decision || {}
            ).key === selectedDecisionPath;

        });

        const counts = {

            all: base.length,
            growth: 0,
            income: 0,
            workstyle: 0,
            role: 0,
            relationship: 0,
            stability: 0

        };

        base.forEach(career => {

            Object.keys(
                DILEMMA_GROUP_LABELS
            ).forEach(groupKey => {

                if (
                    careerHasDilemmaGroup(
                        career,
                        groupKey
                    )
                ) {

                    counts[groupKey]++;

                }

            });

        });

        dilemmaCountElements.forEach(element => {

            const key =
                element.dataset.dilemmaGroupCount;

            element.textContent = counts[key] ?? 0;

        });

    }


    function renderDecisionPathCounts() {

        const base = allCareers.filter(career => {

            if (!selectedDilemmaGroup) {
                return true;
            }

            return careerHasDilemmaGroup(
                career,
                selectedDilemmaGroup
            );

        });

        const counts = {

            all: base.length,
            change: 0,
            stay: 0,
            internal: 0

        };

        base.forEach(career => {

            const path = getDecisionPath(
                career.decision || {}
            );

            if (
                Object.prototype.hasOwnProperty.call(
                    counts,
                    path.key
                )
            ) {

                counts[path.key]++;

            }

        });

        decisionPathCountElements.forEach(element => {

            const key =
                element.dataset.decisionPathCount;

            element.textContent = counts[key] ?? 0;

        });

    }


    /* ==========================================
       21. RENDER
    ========================================== */

    function render() {

        renderCareerCards();

        renderPagination();

        renderResultCount();

        updateOverviewSearchMetadata();

        themeButtons.forEach(button => {

            button.setAttribute(
                'aria-pressed',
                String(
                    button.dataset.theme === selectedTheme
                )
            );

        });

        emptyHelp.textContent =
            hasLocalOverviewFilters() ||
            selectedDecisionPath ||
            selectedDilemmaGroup

                ? defaultEmpty[1]

                : '別のテーマや探し方をお試しください。';

    }


    function renderCareerCards() {

        if (!careerList || !emptyState) return;

        careerList.innerHTML = '';

        if (!filteredCareers.length) {

            emptyState.hidden = false;

            return;

        }

        emptyState.hidden = true;

        const start =
            (currentPage - 1) * ITEMS_PER_PAGE;

        const end =
            start + ITEMS_PER_PAGE;

        const careers = filteredCareers.slice(
            start,
            end
        );

        careers.forEach(career => {

            careerList.appendChild(
                createCareerCard(career)
            );

        });

    }


    function createCareerCard(career) {

        if (isChangeTheme) {

            return createDecisionExplorerCard(
                career
            );

        }

        return createStandardCareerCard(career);

    }


    /* ==========================================
       22. DECISION EXPLORER CARD
    ========================================== */

    function createDecisionExplorerCard(career) {

        const decision = career.decision || {};

        const route = getDecisionPath(decision);

        const choiceText = {

            stay:
                '今の会社に残ることを選んだ',

            change:
                '転職することを選んだ',

            internal:
                '社内で環境を変えることを選んだ'

        }[route.key] ||
            normalizeDisplayText(decision.decision_type);

        const title = getCardTitle(career);

        const groupLabel = getDilemmaGroupLabel(
            decision,
            selectedDilemmaGroup
        );

        const age =
            getAgeGroup(career.age) ||
            '年齢非公開';

        const meta =
            career.profession !== '職種未設定'

                ? `${age}・${career.profession}`

                : age;

        const stages = career.careerStages.filter(
            stage =>
                ['education', 'company'].includes(stage.type)
        );

        return linkedStory(
            career,
            'decision',
            title,

            `
            <article class="career-decision-card">

                <div class="career-decision-card__person">

                    <div
                        class="career-decision-card__avatar"
                        aria-hidden="true">

                        ${escapeHTML(getInitial(career.name))}

                    </div>

                    <div class="career-decision-card__person-copy">

                        <p class="career-decision-card__person-meta">
                            ${escapeHTML(meta)}
                        </p>

                        <p class="career-decision-card__person-name">
                            ${escapeHTML(career.name)}
                        </p>

                    </div>

                </div>

                <div class="career-decision-card__heading">

                    <p class="career-decision-card__category">
                        ${escapeHTML(groupLabel || '転職の迷い')}
                    </p>

                    <h3 class="career-decision-card__title">
                        ${escapeHTML(title)}
                    </h3>

                </div>

                <div class="career-decision-card__decision">

                    ${
                        choiceText
                            ? `
                            <p class="career-decision-card__choice">
                                ${escapeHTML(choiceText)}
                            </p>
                            `
                            : ''
                    }

                    ${cardSummaries(decision, title)}

                </div>

                ${journeySection(
                    stages,
                    'career-decision-card__journey'
                )}

                <div class="career-decision-card__footer">

                    <span>この選択を詳しく見る</span>

                    <span aria-hidden="true">→</span>

                </div>

            </article>
            `

        );

    }


    /* ==========================================
       23. CARD DATA HELPERS
    ========================================== */

    function getDilemmaGroupLabel(
        decision,
        preferredGroupKey
    ) {

        const groups = Array.isArray(
            decision?.dilemma_groups
        )
            ? decision.dilemma_groups
            : [];

        if (preferredGroupKey) {

            const preferred = groups.find(group =>

                normalizeDisplayText(group?.key) ===
                preferredGroupKey

            );

            if (preferred) {

                return normalizeDisplayText(
                    preferred.label
                ) ||
                    DILEMMA_GROUP_LABELS[
                        preferredGroupKey
                    ] ||
                    '';

            }

        }

        const primaryKey = normalizeDisplayText(
            decision?.primary_dilemma_group?.key
        );

        return (
            normalizeDisplayText(
                decision?.primary_dilemma_group?.label
            ) ||
            DILEMMA_GROUP_LABELS[primaryKey] ||
            ''
        );

    }


    function getDilemmaText(decision) {

        return (

            normalizeDisplayText(
                decision?.dilemma_text
            ) ||

            normalizeDisplayText(
                decision?.trigger_text
            ) ||

            normalizeDisplayText(
                decision?.title
            )

        );

    }


    function getCardTitle(career) {

        const title =

            normalizeDisplayText(
                career.decision?.title
            ) ||

            createExcerpt(
                getDilemmaText(career.decision),
                64
            );

        if (title) return title;

        return (
            career.profession &&
            career.profession !== '職種未設定'
        )

            ? `${career.profession}のキャリア`

            : `${career.name}のプロフィール`;

    }


    function cardSummaries(decision, title) {

        const dilemma = normalizeDisplayText(
            decision.dilemma_text
        );

        const trigger = normalizeDisplayText(
            decision.trigger_text
        );

        const priority = normalizeDisplayText(
            decision.priority_text
        );

        const summaries = [];

        const used = new Set([title]);


        function add(label, text) {

            if (
                !text ||
                used.has(text) ||
                used.has(createExcerpt(text, 64))
            ) {
                return false;
            }

            used.add(text);

            summaries.push(
                `
                <p class="career-decision-card__summary-text">
                    <span class="career-decision-card__summary-label">${label}</span>${escapeHTML(createExcerpt(text, 80))}
                </p>
                `
            );

            return true;

        }


        if (!add('迷い', dilemma)) {

            add('きっかけ', trigger);

        }

        add('判断軸', priority);

        return summaries.join('');

    }


    /* ==========================================
       24. STANDARD CAREER CARD
       V2 今回の主要修正箇所
    ========================================== */

    function createStandardCareerCard(career) {

        const decision = career.decision || {};

        const type = normalizeDisplayText(
            decision.decision_type
        );

        const title = getCardTitle(career);

        const meta = [
            getAgeGroup(career.age) || '年齢非公開'
        ];

        // 未設定の職種は表示しない
        if (
            !['職種未設定', '不明'].includes(
                career.profession
            )
        ) {

            meta.push(career.profession);

        }

        const summaries = cardSummaries(
            decision,
            title
        );

        const hasStory = Boolean(

            decision.id ||

            type ||

            summaries ||

            getDilemmaText(decision)

        );


        return linkedStory(
            career,
            'gps',
            title,

            `
            <article class="career-gps-story-card${hasStory ? '' : ' is-profile'}">

                <div class="career-gps-story-profile">

                    <div
                        class="career-gps-story-avatar"
                        aria-hidden="true">

                        ${escapeHTML(getInitial(career.name))}

                    </div>

                    <div class="career-gps-story-person">

                        ${
                            !hasStory
                                ? `
                                <h3 class="career-gps-story-name">
                                    ${escapeHTML(career.name)}
                                </h3>
                                `
                                : ''
                        }

                        <p class="career-gps-story-meta">
                            ${escapeHTML(meta.join('・'))}
                        </p>

                        ${
                            hasStory
                                ? `
                                <p class="career-gps-story-name">
                                    ${escapeHTML(career.name)}
                                </p>
                                `
                                : ''
                        }

                    </div>

                    ${
                        type && type !== title
                            ? `
                            <span class="career-gps-decision-badge">
                                ${escapeHTML(type)}
                            </span>
                            `
                            : ''
                    }

                </div>

                ${
                    hasStory
                        ? `
                        <h3 class="career-gps-story-title">
                            ${escapeHTML(title)}
                        </h3>
                        `
                        : ''
                }

                ${
                    summaries
                        ? `
                        <div class="career-gps-summaries">
                            ${summaries}
                        </div>
                        `
                        : ''
                }

                ${journeySection(
                    career.careerStages,
                    'career-gps-story-section'
                )}

                <div class="career-gps-story-footer">

                    <span>
                        ${
                            hasStory
                                ? '体験談とプロフィールを見る'
                                : 'プロフィールを見る'
                        }
                    </span>

                    <span aria-hidden="true">→</span>

                </div>

            </article>
            `

        );

    }


    /* ==========================================
       25. DETAIL LINK
       SEO対策・カード全体のリンク化
    ========================================== */

    function linkedStory(career, variant, title, html) {

        const li = document.createElement('li');

        li.className =
            `career-story-card career-story-card--${variant}`;

        const link = document.createElement('a');

        link.className = 'career-story-link';

        link.dataset.careerDetailLink = 'true';

        link.href = createCareerDetailUrl(career);

        link.setAttribute(
            'aria-label',
            `${title}（${career.name}）`
        );

        link.innerHTML = html;

        link.addEventListener('click', event => {

            if (
                !event.defaultPrevented &&
                event.button === 0 &&
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey
            ) {

                saveListPosition();

            }

            trackStoryClick(career);

        });

        li.append(link);

        return li;

    }


    /* ==========================================
       26. SAVE LIST POSITION
       詳細画面から戻った際に検索状態を維持
    ========================================== */

    function saveListPosition() {

        if (isChangeTheme) return;

        try {

            const saved = {

                page: currentPage,

                scrollY: window.scrollY,

                keyword: searchInput.value,

                industry: industryFilter.value,

                age: ageFilter.value,

                income: incomeFilter.value,

                chip: selectedTheme,

                source: pageTheme

            };

            window.history.replaceState(
                {
                    ...window.history.state,
                    careerOverview: saved
                },
                ''
            );

        } catch {

            // 履歴を保存できなくても詳細画面には遷移する

        }

    }


    function restoreListPosition() {

        if (!isBackNavigation || isChangeTheme) {
            return null;
        }

        const saved =
            window.history.state?.careerOverview;

        if (
            !saved ||
            saved.source !== pageTheme ||
            !Number.isSafeInteger(saved.page) ||
            saved.page < 1
        ) {
            return null;
        }

        searchInput.value =
            saved.keyword || '';

        for (const [field, value] of [

            [industryFilter, saved.industry],
            [ageFilter, saved.age],
            [incomeFilter, saved.income]

        ]) {

            field.value = value || '';

            if (field.selectedIndex < 0) {
                field.value = '';
            }

        }

        selectedTheme = [...themeButtons].some(
            chip => chip.dataset.theme === saved.chip
        )
            ? saved.chip
            : '';

        themeButtons.forEach(chip => {

            chip.classList.toggle(
                'active',
                chip.dataset.theme === selectedTheme
            );

        });

        return saved;

    }


    /* ==========================================
       27. CAREER JOURNEY
       大学名・会社名の経歴表示
    ========================================== */

    function journeySection(stages, className) {

        if (!stages.length) return '';

        return `

            <section class="${className}" aria-label="経歴">

                <p class="career-decision-card__label">

                    ${
                        stages.length > 4
                            ? '経歴（一部抜粋）'
                            : '経歴'
                    }

                </p>

                <div class="career-gps-journey">

                    <div class="career-gps-journey__track">

                        ${
                            reduceTimelineStages(stages)
                                .map((stage, index, shown) => {

                                    const label =
                                        stage.stage.replace(
                                            /\\s*(入学|入社)$/,
                                            ''
                                        ) || stage.stage;

                                    return `

                                        <div class="career-gps-journey__item">

                                            <span class="career-gps-journey__year">
                                                ${escapeHTML(stage.year || '')}
                                            </span>

                                            <span class="career-gps-journey__dot ${
                                                index === shown.length - 1
                                                    ? 'is-current'
                                                    : ''
                                            }"></span>

                                            <span
                                                class="career-gps-journey__stage"
                                                title="${escapeHTML(stage.stage)}">

                                                ${escapeHTML(label)}

                                            </span>

                                        </div>

                                    `;

                                })
                                .join('')
                        }

                    </div>

                </div>

            </section>

        `;

    }


    function reduceTimelineStages(stages) {

        if (stages.length <= 4) {
            return stages;
        }

        const chosen = new Set();

        // 検索キーワードに一致する経歴を優先
        for (const term of searchTerms()) {

            const index = stages.findIndex(stage =>

                normalizeKeyword(
                    stage.stage
                ).includes(term)

            );

            if (index >= 0) {
                chosen.add(index);
            }

            if (chosen.size === 4) break;

        }

        const n = stages.length;

        const indexes = [

            0,

            n - 1,

            Math.floor(n / 3),

            Math.floor((n * 2) / 3)

        ];

        for (const index of indexes) {

            if (chosen.size === 4) break;

            chosen.add(index);

        }

        return [...chosen]
            .sort((a, b) => a - b)
            .map(index => stages[index]);

    }


    /* ==========================================
       28. CARD HELPERS
    ========================================== */

    function getInitial(name) {

        const text = normalizeDisplayText(name);

        if (!text) return '?';

        return text.charAt(0).toUpperCase();

    }


    function getAgeGroup(age) {

        const number = Number(age);

        if (
            !Number.isFinite(number) ||
            number <= 0
        ) {
            return '';
        }

        if (number < 20) return '10代';

        if (number >= 60) return '60代以上';

        return `${Math.floor(number / 10) * 10}代`;

    }


    function createExcerpt(value, maxLength) {

        const text = normalizeDisplayText(value)
            .replace(/\s+/g, ' ')
            .trim();

        if (!text) return '';

        const characters = Array.from(text);

        if (characters.length <= maxLength) {
            return text;
        }

        const sliced = characters
            .slice(0, maxLength)
            .join('');

        let bestIndex = -1;

        ['。', '！', '？', '!', '?'].forEach(mark => {

            bestIndex = Math.max(
                bestIndex,
                sliced.lastIndexOf(mark)
            );

        });

        if (
            bestIndex >= Math.floor(maxLength * 0.58)
        ) {

            return sliced
                .slice(0, bestIndex + 1)
                .trim();

        }

        return sliced.trim() + '…';

    }


    /* ==========================================
       29. DETAIL URL
    ========================================== */

    function createCareerDetailUrl(career) {

        const params = new URLSearchParams({
            id: String(career.id)
        });

        const decisionId = normalizeDisplayText(
            career.decision?.id
        );

        if (decisionId) {

            params.set(
                'decision_id',
                decisionId
            );

        }

        if (pageTheme) {

            params.set(
                'theme',
                pageTheme
            );

        }

        return 'Career_detail.html?' +
            params.toString();

    }


    /* ==========================================
       30. PAGE URL
    ========================================== */

    function readOverviewPageNumber() {

        const value =
            new URLSearchParams(
                window.location.search
            ).get('page') || '';

        const page = Number(value);

        return (
            /^[1-9]\d*$/.test(value) &&
            Number.isSafeInteger(page)
        )
            ? page
            : 1;

    }


    function hasActiveOverviewFilters() {

        return Boolean(

            searchInput?.value.trim() ||

            industryFilter?.value ||

            ageFilter?.value ||

            incomeFilter?.value ||

            selectedTheme ||

            selectedDilemmaGroup ||

            selectedDecisionPath

        );

    }


    function hasLocalOverviewFilters() {

        return Boolean(

            searchInput?.value.trim() ||

            industryFilter?.value ||

            ageFilter?.value ||

            incomeFilter?.value ||

            selectedTheme

        );

    }


    function createOverviewPageUrl(
        page,
        dilemma = selectedDilemmaGroup,
        choice = selectedDecisionPath
    ) {

        const params = new URLSearchParams();

        if (pageTheme) {
            params.set('theme', pageTheme);
        }

        if (isChangeTheme) {

            if (dilemma) {
                params.set('dilemma', dilemma);
            }

            if (choice) {
                params.set('choice', choice);
            }

        }

        if (page > 1) {
            params.set('page', String(page));
        }

        const query = params.toString();

        return 'Career_overview.html' +
            (query ? '?' + query : '');

    }


    function syncOverviewPageUrl(pushHistory = false) {

        const url = new URL(window.location.href);

        if (isChangeTheme) {

            url.searchParams.set(
                'theme',
                'change'
            );

            if (selectedDilemmaGroup) {

                url.searchParams.set(
                    'dilemma',
                    selectedDilemmaGroup
                );

            } else {

                url.searchParams.delete('dilemma');

            }

            if (selectedDecisionPath) {

                url.searchParams.set(
                    'choice',
                    selectedDecisionPath
                );

            } else {

                url.searchParams.delete('choice');

            }

        }

        if (
            currentPage > 1 &&
            !hasLocalOverviewFilters()
        ) {

            url.searchParams.set(
                'page',
                String(currentPage)
            );

        } else {

            url.searchParams.delete('page');

        }

        if (url.href !== window.location.href) {

            window.history[
                pushHistory
                    ? 'pushState'
                    : 'replaceState'
            ](
                window.history.state,
                '',
                url.href
            );

        }

    }


    /* ==========================================
       31. PAGINATION
       V2 ページ番号の自動調整
    ========================================== */

    function renderPagination() {

        const total = Math.ceil(
            filteredCareers.length / ITEMS_PER_PAGE
        );

        paginationContainer.replaceChildren();

        if (total <= 1) return;


        const useLinks =
            !hasLocalOverviewFilters();


        function control(
            label,
            target,
            direction = ''
        ) {

            const disabled =
                target < 1 || target > total;

            const current =
                target === currentPage;

            const tag = current

                ? 'span'

                : useLinks && !disabled

                    ? 'a'

                    : 'button';

            const item =
                document.createElement(tag);

            item.textContent = label;

            item.className = direction

                ? 'pagination__direction'

                : 'pagination__number';

            item.setAttribute(
                'aria-label',
                direction
                    ? label
                    : `${target}ページ目`
            );

            if (current) {

                item.setAttribute(
                    'aria-current',
                    'page'
                );

            } else if (tag === 'a') {

                item.href =
                    `${createOverviewPageUrl(target)}#career-story-section-title`;

                if (direction) {
                    item.rel = direction;
                }

            } else {

                item.type = 'button';

                item.disabled = disabled;

                item.addEventListener('click', () => {

                    if (disabled) return;

                    currentPage = target;

                    render();

                    scrollToStorySection();

                });

            }

            return item;

        }


        // 前へ・現在ページ・次へ
        const directions =
            document.createElement('div');

        directions.className =
            'pagination__directions';

        const position =
            document.createElement('span');

        position.className =
            'pagination__page';

        position.textContent =
            `${currentPage} / ${total} ページ`;

        directions.append(

            control(
                '前へ',
                currentPage - 1,
                'prev'
            ),

            position,

            control(
                '次へ',
                currentPage + 1,
                'next'
            )

        );

        paginationContainer.append(directions);


        // ページ番号
        const numbers =
            document.createElement('div');

        numbers.className =
            'pagination__numbers';


        /* ------------------------------------------
           V2追加

           7ページ  → 7個
           8ページ  → 4個 × 2行
           12ページ → 6個 × 2行
           18ページ → 6個 × 3行

           最終行に1個だけ残ることを抑制
        ------------------------------------------ */

        function columnsFor(limit) {

            let count = Math.ceil(
                total / Math.ceil(total / limit)
            );

            while (
                count > 3 &&
                total % count === 1
            ) {

                count--;

            }

            return String(count);

        }

        numbers.style.setProperty(
            '--mobile-columns',
            columnsFor(7)
        );

        numbers.style.setProperty(
            '--wide-columns',
            columnsFor(12)
        );


        for (let n = 1; n <= total; n++) {

            numbers.append(
                control(String(n), n)
            );

        }


        // 将来的に件数が増えた場合
        if (total > 30) {

            const pages =
                document.createElement('details');

            const summary =
                document.createElement('summary');

            summary.textContent =
                'ページ番号を選ぶ';

            pages.append(
                summary,
                numbers
            );

            paginationContainer.append(pages);

        } else {

            paginationContainer.append(numbers);

        }

    }


    function scrollToStorySection() {

        storySectionTitle?.focus({
            preventScroll: true
        });

        storySectionTitle?.scrollIntoView({

            behavior: window.matchMedia(
                '(prefers-reduced-motion: reduce)'
            ).matches

                ? 'auto'

                : 'smooth',

            block: 'start'

        });

    }


    function renderResultCount() {

        const total = filteredCareers.length;

        const first =
            (currentPage - 1) * ITEMS_PER_PAGE + 1;

        const last = Math.min(
            first + ITEMS_PER_PAGE - 1,
            total
        );

        resultCount.textContent =
            total > ITEMS_PER_PAGE

                ? `全${total}件中 ${first}〜${last}件`

                : `全${total}件`;

    }


    /* ==========================================
       32. DILEMMA EVENTS
    ========================================== */

    dilemmaButtons.forEach(link => {

        link.addEventListener('click', event => {

            if (
                link.tagName === 'A' &&
                (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                )
            ) {
                return;
            }

            event.preventDefault();

            selectedDilemmaGroup =
                readOverviewDilemma(
                    link.dataset.dilemmaGroup || ''
                );

            trackFilterEvent(
                'career_overview_dilemma_filter',
                {
                    dilemma_group:
                        selectedDilemmaGroup || 'all'
                }
            );

            applyFilters({
                pushHistory: true
            });

        });

    });


    /* ==========================================
       33. DECISION PATH EVENTS
    ========================================== */

    decisionPathButtons.forEach(button => {

        button.addEventListener('click', () => {

            selectedDecisionPath =
                readOverviewChoice(
                    button.dataset.decisionPath || ''
                );

            trackFilterEvent(
                'career_overview_choice_filter',
                {
                    decision_path:
                        selectedDecisionPath || 'all'
                }
            );

            applyFilters({
                pushHistory: true
            });

        });

    });


    /* ==========================================
       34. BROWSER HISTORY
    ========================================== */

    window.addEventListener('popstate', () => {

        if (!isChangeTheme) return;

        const params = new URLSearchParams(
            window.location.search
        );

        selectedDilemmaGroup =
            readOverviewDilemma(
                params.get('dilemma')
            );

        selectedDecisionPath =
            readOverviewChoice(
                params.get('choice')
            );

        initialPagePending = true;

        currentPage = readOverviewPageNumber();

        if (overviewCareersLoaded) {

            applyFilters();

        } else {

            updateOverviewTopicView();

            updateOverviewSearchMetadata();

        }

    });


    /* ==========================================
       35. NORMAL SEARCH EVENTS
    ========================================== */

    searchInput?.addEventListener(
        'input',
        applyFilters
    );


    searchInput?.addEventListener(
        'keydown',
        event => {

            if (
                event.key !== 'Enter' ||
                event.isComposing ||
                event.keyCode === 229
            ) {
                return;
            }

            if (overviewCareersLoaded) {
                scrollToStorySection();
            }

        }
    );


    [
        industryFilter,
        ageFilter,
        incomeFilter
    ].forEach(filter => {

        filter?.addEventListener(
            'change',
            applyFilters
        );

    });


    themeButtons.forEach(button => {

        button.addEventListener('click', () => {

            selectedTheme =
                button.dataset.theme || '';

            themeButtons.forEach(chip => {

                chip.classList.toggle(
                    'active',
                    chip === button
                );

            });

            applyFilters();

        });

    });


    /* ==========================================
       36. RESET SEARCH
    ========================================== */

    resetButton?.addEventListener('click', () => {

        [
            searchInput,
            industryFilter,
            ageFilter,
            incomeFilter
        ].forEach(field => {

            if (field) {
                field.value = '';
            }

        });

        selectedTheme = '';

        themeButtons.forEach(button => {

            button.classList.toggle(
                'active',
                !button.dataset.theme
            );

        });

        applyFilters();

    });


    /* ==========================================
       37. REGISTER CLICK TRACKING
    ========================================== */

    document.querySelectorAll(
        '.header-register-btn, .career-overview-cta__button'
    ).forEach(link => {

        link.addEventListener('click', () => {

            trackFilterEvent(
                'career_overview_register_click',
                {

                    placement: link.closest('header')
                        ? 'header'
                        : 'after_list',

                    list_page: currentPage

                }
            );

        });

    });


    /* ==========================================
       38. GA4 TRACKING
    ========================================== */

    function trackFilterEvent(
        eventName,
        parameters
    ) {

        if (typeof gtag !== 'function') return;

        gtag('event', eventName, {

            page_type: 'career_overview',

            theme: pageTheme || 'all',

            ...parameters

        });

    }


    function trackStoryClick(career) {

        if (typeof gtag !== 'function') return;

        const path = getDecisionPath(
            career?.decision || {}
        );

        gtag('event', 'career_story_click', {

            page_type: 'career_overview',

            theme: pageTheme || 'all',

            dilemma_group: selectedDilemmaGroup || '',

            decision_path: path.key || '',

            list_page: currentPage,

            career_id: career?.id || '',

            decision_id: career?.decision?.id || ''

        });

    }


    /* ==========================================
       39. TEXT HELPERS
    ========================================== */

    function normalizeText(value) {

        if (
            value === null ||
            value === undefined
        ) {
            return '';
        }

        return String(value).trim();

    }


    function normalizeDisplayText(value) {

        const text = normalizeText(value);

        if (!text) return '';

        if (
            [
                'null',
                'undefined',
                'none',
                'n/a'
            ].includes(text.toLowerCase())
        ) {

            return '';

        }

        return text;

    }


    /* ==========================================
       40. ESCAPE HTML
    ========================================== */

    function escapeHTML(value) {

        return String(value ?? '').replace(

            /[&'`"<>]/g,

            character => ({

                '&': '&amp;',

                "'": '&#x27;',

                '`': '&#x60;',

                '"': '&quot;',

                '<': '&lt;',

                '>': '&gt;'

            })[character]

        );

    }

});