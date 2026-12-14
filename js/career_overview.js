document.addEventListener('DOMContentLoaded', function initOverview() {

    'use strict';

    /* ==========================================
       01. COMMON
    ========================================== */

    const id = key => document.getElementById(key);

    const all = selector => [
        ...document.querySelectorAll(selector)
    ];

    const el = (tag, cls) => {
        const node = document.createElement(tag);

        if (cls) {
            node.className = cls;
        }

        return node;
    };

    const root = id('career-overview-page');

    if (!root) return;

    const size = 12;


    /* ==========================================
       02. DOM
    ========================================== */

    const list = id('career-list');
    const pager = id('pagination-container');

    const count = id('career-result-count');

    const heading = id('career-story-section-title');

    const title = id('career-overview-title');
    const lead = id('career-overview-lead');

    const search = id('search');

    const industry = id('filter-industry');
    const age = id('filter-age');
    const income = id('filter-income');

    const chips = all('.career-theme-chip');

    const dilemmas = all('.career-dilemma-button');

    const paths = all('.career-decision-path-button');

    const empty = id('career-empty-state');

    const retry = id('career-overview-retry');

    const emptyTitle = empty.querySelector(
        '.career-empty-state__title'
    );

    const help = empty.querySelector(
        'p:not(.career-empty-state__title)'
    );

    const defaultTitle = emptyTitle.textContent.trim();

    const defaultHelp = help.textContent.trim();

    const baseTitle = document.title;

    const description =
        document.querySelector(
            'meta[name="description"]'
        )?.content || '';


    /* ==========================================
       03. DILEMMA GROUPS
    ========================================== */

    const groups = {
        growth: '成長機会',
        income: '年収・待遇',
        workstyle: '働き方・生活',
        role: '仕事内容・役割',
        relationship: '人間関係・組織',
        stability: '安定・将来不安'
    };

    const routes = {
        change: '転職した',
        stay: '残った',
        internal: '社内異動した'
    };

    const choices = {
        change: '転職することを選んだ',
        stay: '今の会社に残ることを選んだ',
        internal: '社内で環境を変えることを選んだ'
    };


    /* ==========================================
       04. TOPIC COPY
    ========================================== */

    const topics = {

        income: [
            '年収・待遇で転職するか迷うときに｜経験者の迷いと判断軸 - Career GPS',

            '年収を上げるために、<br>転職するか、今の会社に残るか。',

            '収入を上げたい一方で、今の職場の人間関係や次の役割も大切にしたい。経験者が何に迷い、何を重視したかを読み比べられます。'
        ],

        relationship: [
            '人間関係で転職するか迷うときに｜経験者の迷いと判断軸 - Career GPS',

            '職場の人間関係と転職。<br>何を大切にする？',

            '仕事内容にはやりがいがあっても、上司やチームとの関係で環境を変えたいことがあります。経験者が迷った選択肢と、重視した職場のあり方を比べられます。'
        ],

        growth: [
            '成長のために転職するか迷うときに｜残留・異動と比べた判断軸 - Career GPS',

            '成長のために、転職するか。<br>今の会社で挑戦を続けるか。',

            '会社を変えて経験を広げるか、今の会社で専門性や役割を深めるか。経験者が得たいと思った経験と、選択で重視したことを読み比べられます。'
        ],

        workstyle: [
            '働き方で転職するか迷うときに｜経験者の迷いと判断軸 - Career GPS',

            '好きな仕事を続けながら、<br>働き方を変えられるか。',

            '仕事内容への満足と、時間・場所・生活との両立。転職や社内異動を考えた経験者の、迷いと判断軸を探せます。'
        ],

        role: [
            '仕事内容で転職するか迷うときに｜経験者の迷いと判断軸 - Career GPS',

            'やりたい仕事に近づくには、<br>転職か、今の会社での挑戦か。',

            '今の専門性を深めるか、役割を変えるか。転職と社内異動などを比べた経験者が、仕事内容について何を重視したかを探せます。'
        ],

        stability: [
            '会社の安定と将来性で迷うときに｜経験者のキャリア選択 - Career GPS',

            '今の会社の安定と、<br>これからの経験をどう考える？',

            '今の会社に残るか、新しい環境へ進むか。将来への不安を感じた経験者が、どんな経験やスキルを重視したかを探せます。'
        ]

    };


    /* ==========================================
       05. URL PARAMETERS
    ========================================== */

    const params = () =>
        new URLSearchParams(location.search);

    const theme = (
        params().get('theme') || ''
    ).trim().toLowerCase();

    const change = theme === 'change';

    const valid = (map, key) =>
        Object.prototype.hasOwnProperty.call(map, key)
            ? key
            : '';

    const readPage = () => {

        const n = params().get('page');

        return /^[1-9]\d*$/.test(n) &&
            Number.isSafeInteger(+n)
                ? +n
                : 1;

    };


    /* ==========================================
       06. STATE
    ========================================== */

    let group = change
        ? valid(groups, params().get('dilemma'))
        : '';

    let path = change
        ? valid(routes, params().get('choice'))
        : '';

    let rows = [];

    let results = [];

    let page = readPage();

    let chip = '';

    let loaded = false;

    const local = () => Boolean(
        search.value.trim() ||
        industry.value ||
        age.value ||
        income.value ||
        chip
    );

    const back =
        performance.getEntriesByType('navigation')[0]
            ?.type === 'back_forward';

    const plain = event =>
        event.button === 0 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !event.altKey;


    /* ==========================================
       07. TEXT UTILITIES
    ========================================== */

    const clean = value => {

        const text = String(value ?? '').trim();

        return /^(null|undefined|none|n\/a)$/i.test(text)
            ? ''
            : text;

    };

    const norm = value =>
        String(value ?? '')
            .normalize('NFKC')
            .toLowerCase();

    const words = () =>
        norm(search.value)
            .split(/\s+/)
            .filter(Boolean);

    const esc = value =>
        String(value ?? '').replace(
            /[&<>"'`]/g,
            character => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
                '`': '&#96;'
            })[character]
        );

    const array = value =>
        Array.isArray(value) ? value : [];

    function excerpt(value, max) {

        const text = clean(value)
            .replace(/\s+/g, ' ');

        if (Array.from(text).length <= max) {
            return text;
        }

        const cut = Array.from(text)
            .slice(0, max)
            .join('');

        const end = Math.max(
            ...[...'。！？!?'].map(
                mark => cut.lastIndexOf(mark)
            )
        );

        return end >= Math.floor(max * 0.58)
            ? cut.slice(0, end + 1).trim()
            : cut.trim() + '…';

    }


    /* ==========================================
       08. DECISION PATH
    ========================================== */

    function route(decision) {

        const key = valid(
            routes,
            clean(
                decision.decision_path?.key ||
                decision.decision_path
            )
        );

        if (key) return key;

        const type = clean(
            decision.decision_type
        );

        if (type === '転職') {
            return 'change';
        }

        if (
            [
                '現職継続',
                '継続',
                '残留',
                '現職に残る'
            ].includes(type)
        ) {
            return 'stay';
        }

        if (
            [
                '異動',
                '社内異動',
                '役割変更'
            ].includes(type)
        ) {
            return 'internal';
        }

        return 'other';

    }


    /* ==========================================
       09. NORMALIZE CAREER DATA
    ========================================== */

    function normalize(r) {

        const seen = new Set();

        const stages = [];

        for (const item of array(r.careerStages)) {

            const year = item?.year ?? '';

            const stage = clean(item?.stage);

            const type = clean(item?.type);

            const key = JSON.stringify([
                String(year),
                stage,
                type
            ]);

            if (!stage || seen.has(key)) {
                continue;
            }

            seen.add(key);

            stages.push({
                year,
                stage,
                type
            });

        }

        stages.sort(
            (a, b) =>
                (+a.year || 9999) -
                (+b.year || 9999)
        );

        const companies = theme

            ? stages
                .filter(s => s.type === 'company')
                .map(s => ({
                    name: s.stage.replace(
                        /\s*入社$/,
                        ''
                    ),
                    industry: '不明'
                }))

            : array(r.companies);

        const d =
            r.decision &&
            typeof r.decision === 'object'
                ? r.decision
                : {};

        const years = theme

            ? Number(r.age)

            : (
                +r.birthYear
                    ? new Date().getFullYear() -
                      Number(r.birthYear)
                    : 0
            );

        const name =
            clean(
                theme ? r.username : r.name
            ) || 'Anonymous';

        const job =
            clean(r.profession) ||
            '職種未設定';

        const kind = theme
            ? ''
            : String(r.career_type || '');

        const salary = theme
            ? '未設定'
            : array(r.income)[0]?.income ||
              '未設定';

        const primary = clean(
            d.primary_dilemma_group?.key
        );

        const tags = new Set([
            primary,

            ...array(d.dilemma_groups)
                .map(g => clean(g?.key))
        ]);

        /*
         * 大学名・会社名・職種・体験談などを
         * キーワード検索の対象とする
         */

        const text = norm([

            name,

            job,

            kind,

            ...companies.flatMap(
                company => [
                    company?.name,
                    company?.industry
                ]
            ),

            ...stages.map(
                stage => stage.stage
            ),

            d.decision_type,

            d.title,

            d.trigger_text,

            d.dilemma_text,

            d.priority_text,

            d.result_text

        ].join(' '));

        const dilemma =
            clean(d.dilemma_text) ||
            clean(d.trigger_text) ||
            clean(d.title);

        /*
         * 通常一覧の表示優先順位
         * 0：体験談あり
         * 1：経歴あり
         * 2：プロフィールのみ
         */

        const rank =
            dilemma || clean(d.priority_text)
                ? 0
                : stages.length
                    ? 1
                    : 2;

        return {
            id: r.id,
            name,
            job,
            kind,
            years,
            salary,
            companies,
            stages,
            d,
            primary,
            tags,
            text,
            dilemma,
            rank,
            route: route(d)
        };

    }


    /* ==========================================
       10. CREATE PAGE URL
    ========================================== */

    function url(
        n,
        g = group,
        p = path
    ) {

        const q = new URLSearchParams();

        if (theme) {
            q.set('theme', theme);
        }

        if (change && g) {
            q.set('dilemma', g);
        }

        if (change && p) {
            q.set('choice', p);
        }

        if (n > 1) {
            q.set('page', n);
        }

        return 'Career_overview.html' +
            (q.toString() ? '?' + q : '');

    }


    /* ==========================================
       11. SYNC URL
    ========================================== */

    function sync(push) {

        const u = new URL(location.href);

        const set = (key, value) =>
            value
                ? u.searchParams.set(key, value)
                : u.searchParams.delete(key);

        if (change) {

            set('theme', theme);

            set('dilemma', group);

            set('choice', path);

        }

        set(
            'page',
            page > 1 && !local()
                ? page
                : ''
        );

        if (u.href !== location.href) {

            history[
                push
                    ? 'pushState'
                    : 'replaceState'
            ](
                history.state,
                '',
                u.href
            );

        }

    }


    /* ==========================================
       12. SEO / METADATA
    ========================================== */

    function metadata() {

        const n = local() ? 1 : page;

        const copy = topics[group];

        let t = baseTitle;

        let desc = description;

        if (change) {

            t = copy?.[0] ||
                '転職するか迷う・不安なときに｜経験者の選択と判断軸を比べる - Career GPS';

            desc = copy?.[2] ||
                '転職するか、今の会社に残るか、社内異動するか。経験者が何に迷い、何を重視したのかを読み比べられます。';

        } else if (theme && loaded) {

            t = title.textContent.trim() +
                ' - Career GPS';

            desc = lead.textContent.trim();

        }

        if (n > 1) {

            t =
                t.replace(/ - Career GPS$/, '') +
                '（' + n + 'ページ目） - Career GPS';

            desc =
                '体験談一覧の' +
                n +
                'ページ目。' +
                desc;

        }

        document.title = t;

        const canonical =
            document.querySelector(
                'link[rel="canonical"]'
            ) || el('link');

        canonical.rel = 'canonical';

        canonical.href = new URL(
            url(n),
            'https://www.imnormal.jp/'
        ).href;

        if (!canonical.isConnected) {
            document.head.append(canonical);
        }

        const hide =
            path ||
            local() ||
            [
                'role',
                'workstyle',
                'stability'
            ].includes(group) ||
            (
                loaded &&
                !results.length
            );

        const entries = {

            description: desc,

            robots: hide
                ? 'noindex,follow'
                : 'index,follow',

            'og:title': t,

            'og:description': desc,

            'og:url': canonical.href

        };

        for (
            const [key, value]
            of Object.entries(entries)
        ) {

            const attr =
                key.startsWith('og:')
                    ? 'property'
                    : 'name';

            const meta =
                document.querySelector(
                    `meta[${attr}="${key}"]`
                ) || el('meta');

            meta.setAttribute(attr, key);

            meta.content = value;

            if (!meta.isConnected) {
                document.head.append(meta);
            }

        }

    }


    /* ==========================================
       13. ACTIVE STATE
    ========================================== */

    function current(element, on) {

        if (on) {

            element.setAttribute(
                'aria-current',
                'page'
            );

        } else {

            element.removeAttribute(
                'aria-current'
            );

        }

    }


    /* ==========================================
       14. THEME VIEW
    ========================================== */

    function topicView() {

        if (!change) return;

        const copy = topics[group];

        const g = groups[group];

        const p = routes[path];

        title.innerHTML =
            copy?.[1] ||
            '転職するか、残るか。<br>同じ迷いにいた人は、何を選んだ？';

        lead.textContent =
            copy?.[2] ||
            '自分と近い迷いを選んで、違う選択と、その後を見てみましょう。';

        id(
            'career-story-section-eyebrow'
        ).textContent = 'DECISION STORIES';

        heading.textContent =

            g && p

                ? `「${g}」で迷い、「${p}」を選んだ人`

                : g

                    ? `「${g}」で迷った人の選択`

                    : p

                        ? `「${p}」を選んだ人のCareer Story`

                        : '転職するか迷った人の、選択とその後';

        id(
            'career-story-section-lead'
        ).textContent =
            '何に迷い、何を大切にし、どんな道を選び、その後どうなったのかを比べられます。';


        /* 迷いの選択状態 */

        for (const a of dilemmas) {

            const key =
                a.dataset.dilemmaGroup || '';

            a.classList.toggle(
                'active',
                key === group
            );

            current(
                a,
                key === group
            );

            if (a.tagName === 'A') {

                a.href = url(
                    1,
                    key,
                    path
                );

            }

        }


        /* 選択した道の状態 */

        for (const b of paths) {

            const on =
                (b.dataset.decisionPath || '') === path;

            b.classList.toggle(
                'active',
                on
            );

            b.setAttribute(
                'aria-pressed',
                String(on)
            );

        }

        if (!loaded) return;


        /* 件数集計 */

        const byPath = rows.filter(
            r =>
                !path ||
                r.route === path
        );

        const byGroup = rows.filter(
            r =>
                !group ||
                r.tags.has(group)
        );

        for (
            const node
            of all('[data-dilemma-group-count]')
        ) {

            const key =
                node.dataset.dilemmaGroupCount;

            node.textContent =

                key === 'all'

                    ? byPath.length

                    : byPath.filter(
                        r => r.tags.has(key)
                    ).length;

        }

        for (
            const node
            of all(
                '[data-decision-path-count], ' +
                '[data-current-view-route-count]'
            )
        ) {

            const key =
                node.dataset.decisionPathCount ||
                node.dataset.currentViewRouteCount;

            node.textContent =

                key === 'all'

                    ? byGroup.length

                    : byGroup.filter(
                        r => r.route === key
                    ).length;

        }


        /* 既存CURRENT VIEWとの互換性 */

        const panel =
            id('career-current-view');

        if (panel) {

            id(
                'career-current-view-count'
            ).textContent = results.length;

            id(
                'career-current-view-title'
            ).textContent =

                g

                    ? heading.textContent

                    : p

                        ? `転職するか迷い、「${p}」を選んだ人`

                        : '転職するか迷った人の選択';

            all(
                '[data-current-view-route]'
            ).forEach(item => {

                item.classList.toggle(
                    'is-selected',
                    item.dataset.currentViewRoute === path
                );

            });

            panel.hidden = false;

        }


        /* 選択中の絞り込みを表示範囲内に移動 */

        for (
            const bar
            of all(
                '.career-dilemma-filter, ' +
                '.career-decision-path-filter'
            )
        ) {

            const item =
                bar.querySelector('.active');

            if (
                !item ||
                bar.scrollWidth <= bar.clientWidth
            ) {
                continue;
            }

            const a = bar.getBoundingClientRect();

            const b = item.getBoundingClientRect();

            if (
                b.right > a.right ||
                b.left < a.left
            ) {

                bar.scrollLeft +=
                    (
                        b.left +
                        b.right -
                        a.left -
                        a.right
                    ) / 2;

            }

        }

    }


    /* ==========================================
       15. CAREER JOURNEY
       経歴は最大4地点表示
    ========================================== */

    function journey(stages) {

        if (!stages.length) return '';

        let shown = stages;

        if (stages.length > 4) {

            const chosen = new Set();

            const n = stages.length;


            /* 検索語に一致した大学・会社を優先 */

            for (const word of words()) {

                const index = stages.findIndex(
                    s =>
                        norm(s.stage).includes(word)
                );

                if (index >= 0) {
                    chosen.add(index);
                }

                if (chosen.size === 4) {
                    break;
                }

            }


            /* 残りを代表的な経歴で補完 */

            for (
                const index of [
                    0,
                    n - 1,
                    Math.floor(n / 3),
                    Math.floor(2 * n / 3)
                ]
            ) {

                if (chosen.size === 4) {
                    break;
                }

                chosen.add(index);

            }

            shown = [...chosen]

                .sort(
                    (a, b) => a - b
                )

                .map(
                    index => stages[index]
                );

        }


        const items = shown.map((s, index) => {

            /* 入学・入社の重複表記を除去 */

            const label =
                s.stage.replace(
                    /\s*(入学|入社)$/,
                    ''
                ) || s.stage;

            return `

                <div class="career-gps-journey__item">

                    <span class="career-gps-journey__year">
                        ${esc(s.year || '')}
                    </span>

                    <span class="career-gps-journey__dot${
                        index === shown.length - 1
                            ? ' is-current'
                            : ''
                    }"></span>

                    <span
                        class="career-gps-journey__stage"
                        title="${esc(s.stage)}">

                        ${esc(label)}

                    </span>

                </div>

            `;

        }).join('');


        return `

            <section
                class="${
                    change
                        ? 'career-decision-card__journey'
                        : 'career-gps-story-section'
                }"
                aria-label="経歴">

                <p class="career-decision-card__label">

                    ${
                        stages.length > 4
                            ? '経歴（一部抜粋）'
                            : '経歴'
                    }

                </p>

                <div class="career-gps-journey">

                    <div class="career-gps-journey__track">

                        ${items}

                    </div>

                </div>

            </section>

        `;

    }


    /* ==========================================
       16. SUMMARY
    ========================================== */

    function summaries(d, t) {

        const used = new Set([t]);

        function line(label, value) {

            const v = clean(value);

            if (
                !v ||
                used.has(v) ||
                used.has(excerpt(v, 64))
            ) {
                return '';
            }

            used.add(v);

            return `
                <p class="career-decision-card__summary-text"><span class="career-decision-card__summary-label">${label}</span>${esc(excerpt(v, 80))}</p>
            `;

        }

        return (

            line(
                '迷い',
                d.dilemma_text
            ) ||

            line(
                'きっかけ',
                d.trigger_text
            )

        ) +

        line(
            '判断軸',
            d.priority_text
        );

    }


    /* ==========================================
       17. CREATE CAREER CARD
    ========================================== */

    function card(r) {

        const {
            d,
            name,
            job,
            years,
            stages
        } = r;

        const t =

            clean(d.title) ||

            excerpt(r.dilemma, 64) ||

            (
                job !== '職種未設定'
                    ? job + 'のキャリア'
                    : name + 'のプロフィール'
            );

        const type = clean(d.decision_type);

        const summary = summaries(d, t);

        const story = Boolean(
            d.id ||
            type ||
            summary ||
            r.dilemma
        );

        const generation =

            !Number.isFinite(years) || years <= 0

                ? '年齢非公開'

                : years < 20

                    ? '10代'

                    : years >= 60

                        ? '60代以上'

                        : Math.floor(years / 10) *
                          10 + '代';

        const meta = esc(

            generation +

            (
                job === '職種未設定' ||
                (
                    !change &&
                    job === '不明'
                )
                    ? ''
                    : '・' + job
            )

        );

        const initial = esc(
            Array.from(name)[0].toUpperCase()
        );


        /* カードの外枠 */

        const li = el(

            'li',

            'career-story-card career-story-card--' +

            (
                change
                    ? 'decision'
                    : 'gps'
            )

        );

        const a = el(
            'a',
            'career-story-link'
        );


        /* 詳細画面へのURL */

        const q = new URLSearchParams({
            id: String(r.id)
        });

        if (clean(d.id)) {

            q.set(
                'decision_id',
                clean(d.id)
            );

        }

        if (theme) {
            q.set('theme', theme);
        }

        a.href = 'Career_detail.html?' + q;

        a.dataset.careerDetailLink = 'true';

        a.setAttribute(
            'aria-label',
            `${t}（${name}）`
        );


        /* ======================================
           転職の迷いから探す場合
        ====================================== */

        if (change) {

            const preferred =

                group &&

                array(d.dilemma_groups).find(

                    g =>
                        clean(g?.key) === group

                );

            const label = preferred

                ? clean(preferred.label) ||
                  groups[group]

                : clean(
                    d.primary_dilemma_group?.label
                  ) ||

                  groups[
                    valid(groups, r.primary)
                  ] ||

                  '転職の迷い';

            const choice =
                choices[r.route] ||
                type;

            a.innerHTML = `

                <article class="career-decision-card">

                    <div class="career-decision-card__person">

                        <div
                            class="career-decision-card__avatar"
                            aria-hidden="true">

                            ${initial}

                        </div>

                        <div class="career-decision-card__person-copy">

                            <p class="career-decision-card__person-meta">
                                ${meta}
                            </p>

                            <p class="career-decision-card__person-name">
                                ${esc(name)}
                            </p>

                        </div>

                    </div>


                    <div class="career-decision-card__heading">

                        <p class="career-decision-card__category">
                            ${esc(label)}
                        </p>

                        <h3 class="career-decision-card__title">
                            ${esc(t)}
                        </h3>

                    </div>


                    <div class="career-decision-card__decision">

                        ${
                            choice

                                ? `
                                    <p class="career-decision-card__choice">
                                        ${esc(choice)}
                                    </p>
                                `

                                : ''
                        }

                        ${summary}

                    </div>


                    ${
                        journey(
                            stages.filter(
                                s => [
                                    'company',
                                    'education'
                                ].includes(s.type)
                            )
                        )
                    }


                    <div class="career-decision-card__footer">

                        <span>
                            この選択を詳しく見る
                        </span>

                        <span aria-hidden="true">
                            →
                        </span>

                    </div>

                </article>

            `;


        /* ======================================
           通常のキャリア一覧
        ====================================== */

        } else {

            a.innerHTML = `

                <article
                    class="career-gps-story-card${
                        story
                            ? ''
                            : ' is-profile'
                    }">

                    <div class="career-gps-story-profile">

                        <div
                            class="career-gps-story-avatar"
                            aria-hidden="true">

                            ${initial}

                        </div>

                        <div class="career-gps-story-person">

                            ${
                                story

                                    ? ''

                                    : `
                                        <h3 class="career-gps-story-name">
                                            ${esc(name)}
                                        </h3>
                                    `
                            }

                            <p class="career-gps-story-meta">
                                ${meta}
                            </p>

                            ${
                                story

                                    ? `
                                        <p class="career-gps-story-name">
                                            ${esc(name)}
                                        </p>
                                    `

                                    : ''
                            }

                        </div>

                        ${
                            type && type !== t

                                ? `
                                    <span class="career-gps-decision-badge">
                                        ${esc(type)}
                                    </span>
                                `

                                : ''
                        }

                    </div>


                    ${
                        story

                            ? `
                                <h3 class="career-gps-story-title">
                                    ${esc(t)}
                                </h3>
                            `

                            : ''
                    }


                    ${
                        summary

                            ? `
                                <div class="career-gps-summaries">
                                    ${summary}
                                </div>
                            `

                            : ''
                    }


                    ${journey(stages)}


                    <div class="career-gps-story-footer">

                        <span>

                            ${
                                story
                                    ? '体験談とプロフィールを見る'
                                    : 'プロフィールを見る'
                            }

                        </span>

                        <span aria-hidden="true">
                            →
                        </span>

                    </div>

                </article>

            `;

        }


        /* 詳細画面遷移時の処理 */

        a.addEventListener('click', event => {

            if (
                !change &&
                plain(event) &&
                !event.defaultPrevented
            ) {
                save();
            }

            track(
                'career_story_click',
                {
                    dilemma_group: group,

                    decision_path: r.route,

                    list_page: page,

                    career_id: r.id || '',

                    decision_id: d.id || ''
                }
            );

        });

        li.append(a);

        return li;

    }


    /* ==========================================
       18. SCROLL
    ========================================== */

    function scrollList() {

        heading.focus({
            preventScroll: true
        });

        heading.scrollIntoView({

            block: 'start',

            behavior:
                matchMedia(
                    '(prefers-reduced-motion: reduce)'
                ).matches
                    ? 'auto'
                    : 'smooth'

        });

    }


    /* ==========================================
       19. PAGINATION
       ページ番号は最大5個
    ========================================== */

    function pagination() {

        pager.replaceChildren();

        const total = Math.ceil(
            results.length / size
        );

        if (total <= 1) return;


        function button(n, dir = '') {

            const off =
                n < 1 ||
                n > total;

            const here =
                n === page;

            const label =

                dir === 'prev'

                    ? '前へ'

                    : dir === 'next'

                        ? '次へ'

                        : String(n);

            const tag =

                here

                    ? 'span'

                    : off || local()

                        ? 'button'

                        : 'a';

            const node = el(

                tag,

                dir
                    ? 'pagination__direction'
                    : 'pagination__number'

            );

            node.textContent = label;

            node.setAttribute(

                'aria-label',

                dir
                    ? label
                    : n + 'ページ目'

            );


            /* 選択中 */

            if (here) {

                current(node, true);


            /* 通常リンク */

            } else if (tag === 'a') {

                node.href =
                    url(n) +
                    '#career-story-section-title';

                if (dir) {
                    node.rel = dir;
                }


            /* 絞り込み中のページ移動 */

            } else {

                node.type = 'button';

                node.disabled = off;

                if (!off) {

                    node.onclick = () => {

                        page = n;

                        render();

                        scrollList();

                    };

                }

            }

            return node;

        }


        /* 前へ・現在位置・次へ */

        const bar = el(
            'div',
            'pagination__directions'
        );

        const pos = el(
            'span',
            'pagination__page'
        );

        pos.textContent =
            `${page} / ${total} ページ`;

        bar.append(

            button(
                page - 1,
                'prev'
            ),

            pos,

            button(
                page + 1,
                'next'
            )

        );


        /* ページ番号 */

        const nums = el(
            'div',
            'pagination__numbers'
        );

        const start = Math.max(

            1,

            Math.min(
                page - 2,
                total - 4
            )

        );

        const end = Math.min(
            start + 4,
            total
        );

        for (
            let i = start;
            i <= end;
            i++
        ) {

            nums.append(
                button(i)
            );

        }

        pager.append(
            bar,
            nums
        );

    }


    /* ==========================================
       20. RENDER
    ========================================== */

    function render() {

        const offset =
            (page - 1) * size;

        const n = results.length;


        /* 一覧カード */

        list.replaceChildren(

            ...results
                .slice(
                    offset,
                    offset + size
                )
                .map(card)

        );


        /* 0件表示 */

        empty.hidden = n > 0;

        help.textContent =

            local() || group || path

                ? defaultHelp

                : '別のテーマや探し方をお試しください。';


        /* 表示件数 */

        count.textContent =

            n > size

                ? `全${n}件中 ${offset + 1}〜${Math.min(offset + size, n)}件`

                : `全${n}件`;


        pagination();

        metadata();

    }


    /* ==========================================
       21. FILTER
    ========================================== */

    function filter(
        requested = 1,
        push = false
    ) {

        for (const b of chips) {

            const on =
                b.dataset.theme === chip;

            b.classList.toggle(
                'active',
                on
            );

            b.setAttribute(
                'aria-pressed',
                String(on)
            );

        }

        page = requested;

        if (loaded) {

            const terms = words();

            const years = +age.value;


            results = rows.filter(r => {


                /* キーワード検索 */

                if (
                    !terms.every(
                        term => r.text.includes(term)
                    )
                ) {
                    return false;
                }


                /* 業界 */

                if (

                    industry.value &&

                    !r.companies.some(

                        company =>
                            company?.industry ===
                            industry.value

                    )

                ) {
                    return false;
                }


                /* 年代 */

                if (

                    years &&

                    !(

                        r.years >= years &&

                        (
                            years === 50 ||
                            r.years < years + 10
                        )

                    )

                ) {
                    return false;
                }


                /* 年収 */

                if (

                    income.value &&

                    income.value !== r.salary

                ) {
                    return false;
                }


                /* テーマ */

                if (chip === '転職') {

                    if (

                        r.stages.length < 3 &&

                        r.companies.length < 2

                    ) {
                        return false;
                    }

                } else if (

                    chip &&

                    ![
                        r.kind,
                        r.job
                    ].some(

                        value =>
                            value
                                .toLowerCase()
                                .includes(
                                    chip.toLowerCase()
                                )

                    )

                ) {
                    return false;
                }


                /* 迷い・選択した道 */

                return (

                    !group ||
                    r.tags.has(group)

                ) && (

                    !path ||
                    r.route === path

                );

            });


            /* 通常表示時の並び順 */

            if (!theme && !local()) {

                results.sort(
                    (a, b) => a.rank - b.rank
                );

            }


            /* テーマに直接一致する体験談を優先 */

            if (group) {

                results.sort(

                    (a, b) =>

                        Number(
                            b.primary === group
                        ) -

                        Number(
                            a.primary === group
                        )

                );

            }


            /* ページ数補正 */

            page = Math.max(

                1,

                Math.min(

                    requested,

                    Math.ceil(
                        results.length / size
                    )

                )

            );

        }

        topicView();

        if (loaded) {

            render();

        } else {

            metadata();

        }

        if (loaded || change) {

            sync(push);

        }

    }


    /* ==========================================
       22. SAVE LIST POSITION
    ========================================== */

    function save() {

        const saved = {

            page,

            scrollY: window.scrollY,

            keyword: search.value,

            industry: industry.value,

            age: age.value,

            income: income.value,

            chip,

            source: theme

        };

        try {

            history.replaceState(

                {

                    ...history.state,

                    careerOverview: saved

                },

                ''

            );

        } catch {

            /*
             * 履歴保存不可の場合も
             * 通常のリンク遷移は継続する
             */

        }

    }


    /* ==========================================
       23. RESTORE LIST POSITION
    ========================================== */

    function restore() {

        const s =
            history.state?.careerOverview;

        if (

            !back ||

            change ||

            !s ||

            s.source !== theme ||

            !Number.isSafeInteger(s.page) ||

            s.page < 1

        ) {
            return null;
        }

        search.value =
            s.keyword || '';

        for (
            const [field, key] of [
                [industry, 'industry'],
                [age, 'age'],
                [income, 'income']
            ]
        ) {

            field.value = s[key] || '';

            if (field.selectedIndex < 0) {
                field.value = '';
            }

        }

        chip = chips.some(

            b =>
                b.dataset.theme === s.chip

        )

            ? s.chip

            : '';

        return s;

    }


    /* ==========================================
       24. GA4
    ========================================== */

    function track(event, fields) {

        if (
            typeof window.gtag === 'function'
        ) {

            window.gtag(

                'event',

                event,

                {

                    page_type: 'career_overview',

                    theme: theme || 'all',

                    ...fields

                }

            );

        }

    }


    /* ==========================================
       25. API LOAD
    ========================================== */

    async function load() {

        loaded = false;

        empty.hidden = true;

        emptyTitle.textContent =
            defaultTitle;

        help.textContent =
            defaultHelp;

        if (retry) {
            retry.hidden = true;
        }

        list.setAttribute(
            'aria-busy',
            'true'
        );

        count.textContent =
            '読み込み中…';

        pager.replaceChildren();

        try {

            const q = new URLSearchParams({

                theme,

                view: 'overview',

                limit: '300'

            });


            /* API取得 */

            const res = await fetch(

                theme

                    ? '/career-stories-by-theme/?' + q

                    : '/career-overview/',

                {

                    headers: {
                        Accept: 'application/json'
                    },

                    credentials: 'include'

                }

            );

            if (!res.ok) {

                throw new Error(
                    'HTTP ' + res.status
                );

            }

            const data = await res.json();

            const raw = theme
                ? data?.stories
                : data?.careers;

            if (!Array.isArray(raw)) {

                throw new Error(
                    '一覧データの形式が一致しません'
                );

            }


            /* データ整形 */

            rows = raw

                .filter(

                    r =>

                        [
                            'number',
                            'string'
                        ].includes(typeof r?.id) &&

                        clean(r.id)

                )

                .map(normalize);

            if (
                raw.length &&
                !rows.length
            ) {

                throw new Error(
                    'プロフィールIDを取得できません'
                );

            }


            /* テーマ別画面 */

            if (theme && !change) {

                title.textContent =

                    data.theme_title ||

                    '今の悩みからCareer Storyを探す';

                lead.textContent =

                    data.theme_description ||

                    '同じような分岐に立った人の選択を見てみましょう。';

                id(
                    'career-story-section-eyebrow'
                ).textContent =

                    'STORIES FROM THE SAME DILEMMA';

                heading.textContent =

                    '同じ悩みを経験したCareer Story';

                id(
                    'career-story-section-lead'
                ).textContent =

                    '同じような分岐に立った人が、何を考え、何を選んだのか。';

            }


            /* 業界プルダウン生成 */

            const industries = new Set(

                rows

                    .flatMap(

                        r => r.companies.map(
                            company =>
                                company?.industry
                        )

                    )

                    .filter(

                        value =>

                            value &&

                            value !== '不明'

                    )

            );

            while (
                industry.options.length > 1
            ) {

                industry.remove(1);

            }

            for (
                const value
                of [...industries].sort(

                    (a, b) =>

                        String(a).localeCompare(
                            String(b),
                            'ja'
                        )

                )
            ) {

                industry.add(
                    new Option(
                        value,
                        value
                    )
                );

            }


            /* 表示位置復元 */

            loaded = true;

            const previous = restore();

            filter(

                previous?.page ??

                (
                    local()
                        ? 1
                        : readPage()
                )

            );

            if (previous) {

                window.scrollTo(
                    0,
                    previous.scrollY
                );

            } else if (

                !back &&

                location.hash ===
                    '#career-story-section-title'

            ) {

                heading.scrollIntoView({
                    block: 'start'
                });

            }


        /* APIエラー時 */

        } catch (err) {

            console.error(
                'キャリア一覧の取得エラー',
                err
            );

            loaded = false;

            list.replaceChildren();

            pager.replaceChildren();

            count.textContent = '';

            empty.hidden = false;

            emptyTitle.textContent =
                '体験談を読み込めませんでした';

            help.textContent =
                '時間をおいてもう一度お試しください。';

            if (retry) {

                retry.hidden = false;

            }

            metadata();

        } finally {

            list.setAttribute(
                'aria-busy',
                'false'
            );

        }

    }


    /* ==========================================
       26. INITIAL PAGE MODE
    ========================================== */

    root.classList.toggle(
        'is-theme-mode',
        Boolean(theme)
    );

    root.classList.toggle(
        'is-change-theme',
        change
    );

    id(
        'career-search-panel'
    ).hidden = change;

    id(
        'career-decision-path-panel'
    ).hidden = !change;

    const related =
        root.querySelector(
            '.career-related-topics'
        );

    if (related) {

        related.hidden = change;

    }

    const view = change

        ? 'change'

        : theme

            ? ''

            : 'people';

    for (
        const a
        of all('[data-career-view]')
    ) {

        current(
            a,
            a.dataset.careerView === view
        );

    }

    if (theme) {

        id(
            'career-overview-eyebrow'
        ).textContent = 'CAREER DECISIONS';

    }


    /* ==========================================
       27. DILEMMA EVENTS
    ========================================== */

    for (const a of dilemmas) {

        a.onclick = event => {

            if (

                a.tagName === 'A' &&

                !plain(event)

            ) {
                return;
            }

            event.preventDefault();

            group = valid(

                groups,

                a.dataset.dilemmaGroup

            );

            track(

                'career_overview_dilemma_filter',

                {
                    dilemma_group:
                        group || 'all'
                }

            );

            filter(
                1,
                true
            );

        };

    }


    /* ==========================================
       28. DECISION PATH EVENTS
    ========================================== */

    for (const b of paths) {

        b.onclick = () => {

            path = valid(

                routes,

                b.dataset.decisionPath

            );

            track(

                'career_overview_choice_filter',

                {
                    decision_path:
                        path || 'all'
                }

            );

            filter(
                1,
                true
            );

        };

    }


    /* ==========================================
       29. BROWSER BACK
    ========================================== */

    window.addEventListener(
        'popstate',
        () => {

            if (!change) return;

            group = valid(

                groups,

                params().get('dilemma')

            );

            path = valid(

                routes,

                params().get('choice')

            );

            filter(
                readPage()
            );

        }
    );


    /* ==========================================
       30. SEARCH EVENTS
    ========================================== */

    search.oninput = () => {

        filter();

    };

    search.onkeydown = event => {

        if (

            event.key === 'Enter' &&

            !event.isComposing &&

            event.keyCode !== 229 &&

            loaded

        ) {

            scrollList();

        }

    };

    for (
        const field
        of [
            industry,
            age,
            income
        ]
    ) {

        field.onchange = () => {

            filter();

        };

    }


    /* ==========================================
       31. THEME CHIP EVENTS
    ========================================== */

    for (const b of chips) {

        b.onclick = () => {

            chip =
                b.dataset.theme || '';

            filter();

        };

    }


    /* ==========================================
       32. RESET FILTER
    ========================================== */

    id(
        'reset-career-filter'
    ).onclick = () => {

        for (
            const field
            of [
                search,
                industry,
                age,
                income
            ]
        ) {

            field.value = '';

        }

        chip = '';

        filter();

    };


    /* ==========================================
       33. REGISTER CLICK EVENT
    ========================================== */

    for (
        const a
        of all(
            '.header-register-btn, ' +
            '.career-overview-cta__button'
        )
    ) {

        a.addEventListener(

            'click',

            () => track(

                'career_overview_register_click',

                {

                    placement:

                        a.closest('header')

                            ? 'header'

                            : 'after_list',

                    list_page: page

                }

            )

        );

    }


    /* ==========================================
       34. INITIAL LOAD
    ========================================== */

    retry?.addEventListener(
        'click',
        load
    );

    topicView();

    metadata();

    load();

});