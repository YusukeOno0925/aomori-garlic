document.addEventListener('DOMContentLoaded', async () => {

    'use strict';

    // ========================================================
    // 01. 共通処理
    // ========================================================

    const el = key =>
        document.getElementById('career-' + key);

    const one = selector =>
        document.querySelector(selector);

    const text = v =>
        /^(null|undefined|none|n\/a)$/i.test(
            String(v ?? '').trim()
        )
            ? ''
            : String(v ?? '').trim();

    const norm = v =>
        text(v).toLowerCase().replace(/\s+/g, '');

    const yes = v =>
        /^(true|1)$/i.test(text(v));

    const valid = v =>
        /^[1-9]\d*$/.test(String(v));

    const visible = x =>
        x &&
        typeof x === 'object' &&
        !yes(x.is_private) &&
        (!('is_public' in x) || yes(x.is_public));

    const allowed = x =>
        visible(x) &&
        (!('seo_indexable' in x) || yes(x.seo_indexable));

    const list = a =>
        Array.isArray(a)
            ? a.filter(x => x && typeof x === 'object')
            : [];

    const esc = v =>
        text(v).replace(/[&<>"']/g, ch => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[ch]);

    const cut = (s, n) =>
        [...s].length > n
            ? [...s].slice(0, n - 1).join('') + '…'
            : s;

    const put = (key, value) => {
        el(key).textContent = text(value);
    };

    const fill = (key, html) => {
        el(key).innerHTML = html;
        el(key).hidden = !html;
    };


    // ========================================================
    // 02. URLパラメータ
    // ========================================================

    const q = new URLSearchParams(location.search);

    const id = q.get('id');

    const wanted = q.get('decision_id');

    const requestedTheme = text(
        q.get('theme')
    ).toLowerCase();

    const theme =
        /^[a-z0-9_-]{1,64}$/.test(requestedTheme)
            ? requestedTheme
            : '';

    const author = one('.career-reading-author');

    const headers = {
        Accept: 'application/json'
    };

    let member = false;
    let data;
    let jobs;
    let stories;
    let story;
    let latest;
    let points;
    let currentPoint;

    const resume =
        wanted &&
        q.getAll('resume').length === 1 &&
        ['login', 'register'].includes(q.get('resume'))

            ? q.get('resume')
            : '';

    const memberFields = [
        'final_reason',
        'result_text',
        'unexpected_result',
        'learning_text',
        'same_choice_answer',
        'same_choice_reason',
        'advice_text'
    ];


    // ========================================================
    // 03. ログイン状態
    // ========================================================

    async function loggedIn() {

        try {

            const r = await fetch(
                '/check-login-status/',
                {
                    credentials: 'include',
                    cache: 'no-store',
                    headers
                }
            );

            if (!r.ok || r.status === 204) {
                return false;
            }

            const v = await r.json();

            if (!v || typeof v !== 'object') {
                return v === true;
            }

            const keys = [
                'logged_in',
                'is_logged_in',
                'loggedIn',
                'isLoggedIn',
                'authenticated',
                'is_authenticated'
            ];

            const flags = keys.filter(k => k in v);

            return flags.length

                ? flags.every(k => yes(v[k]))

                : Boolean(
                    v.user_id ||
                    v.user?.id ||
                    v.username
                );

        } catch {
            return false;
        }
    }


    // ========================================================
    // 04. GA4
    // ========================================================

    function track(event, extra = {}) {

        try {

            window.gtag?.('event', event, {

                page_type: 'career_detail',

                career_id: id,

                decision_id: story?.id || '',

                theme,

                login_status:
                    member ? 'logged_in' : 'guest',

                ...extra

            });

        } catch {
            // 計測がブロックされても画面を維持
        }
    }


    // ========================================================
    // 05. エラー表示
    // ========================================================

    function fail(message, retry = false) {

        if (!retry) {
            head(
                'ページが見つかりません｜Career GPS',
                ''
            );
        }

        one('main.career-detail-page').innerHTML = `

            <section class="career-gps-section career-error">

                <h1 class="career-reading-title">
                    ${esc(message)}
                </h1>

                <a href="Career_overview.html">
                    体験談一覧に戻る
                </a>

                ${
                    retry
                        ? '<a href="">再読み込み</a>'
                        : ''
                }

            </section>
        `;
    }


    // ========================================================
    // 06. パラメータ確認
    // ========================================================

    if (
        !valid(id) ||
        q.getAll('id').length !== 1 ||

        (
            q.has('decision_id') &&

            (
                !valid(wanted) ||
                q.getAll('decision_id').length !== 1
            )
        )
    ) {

        return fail(
            '体験談のURLを確認してください。'
        );
    }


    // ========================================================
    // 07. データ取得・初期描画
    // ========================================================

    try {

        member = await loggedIn();

        const loadStory = scope => fetch(
            '/career-detail/' + id +
            (scope ? '/member' : ''),

            {
                headers,
                cache: 'no-store',
                credentials: scope ? 'include' : 'omit'
            }
        );

        let r = await loadStory(member);

        if (
            member &&
            [401, 403].includes(r.status)
        ) {

            member = false;

            r = await loadStory(false);
        }

        if ([403, 404, 410].includes(r.status)) {

            return fail(
                'このページは現在公開されていません。'
            );
        }

        if (!r.ok) {
            throw Error('HTTP ' + r.status);
        }

        data = await r.json();

        if (
            member &&
            data?.view_scope !== 'member'
        ) {
            member = false;
        }

        if (member) {
            document.body.classList.add(
                'is-career-member'
            );
        }

        const owner = data?.user_id ?? data?.id;

        if (
            !visible(data) ||
            (
                owner != null &&
                String(owner) !== id
            )
        ) {

            return fail(
                'このプロフィールは表示できません。'
            );
        }

        if (yes(data.hide_profession)) {
            data.profession = '';
        }

        const allJobs = list(data.companies);

        const allStories = list(
            data.career_decisions
        );


        // 未ログイン向けの回答有無を整理

        if (!member) {

            for (const d of allStories) {

                const available =
                    Array.isArray(d.available_sections)

                        ? new Set(d.available_sections)
                        : null;

                for (const field of memberFields) {

                    const flag = 'has_' + field;

                    d[flag] = available

                        ? available.has(field)

                        : flag in d

                            ? yes(d[flag])

                            : Boolean(text(d[field]));

                    delete d[field];
                }
            }
        }


        // 非公開の勤務先を除外

        const hide = x =>
            yes(data.hide_company) ||
            yes(x.hide_company) ||
            yes(x.company_is_private);

        const masked = new Set(

            [
                ...allJobs
                    .filter(x => !visible(x) || hide(x))
                    .map(x => x.name),

                ...allStories
                    .filter(hide)
                    .map(x => x.company_name)
            ]
            .map(norm)
            .filter(Boolean)
        );

        jobs = allJobs

            .filter(
                x =>
                    visible(x) &&
                    !hide(x) &&
                    !masked.has(norm(x.name))
            )

            .sort(
                (a,b) =>
                    start(a) - start(b) ||
                    Number(a.id) - Number(b.id)
            );

        stories = allStories

            .filter(
                x =>
                    visible(x) &&
                    valid(x.id)
            )

            .sort(
                (a,b) =>
                    time(b.occurred_at) -
                    time(a.occurred_at) ||

                    b.id - a.id
            );

        for (const d of stories) {

            if (
                hide(d) ||
                masked.has(norm(d.company_name))
            ) {

                d.company_name = '';
                d.department = '';
                d.position = '';
            }
        }


        // 対象となる体験談

        story = wanted

            ? stories.find(
                d => String(d.id) === wanted
            )

            : stories[0];

        if (wanted && !story) {

            return fail(
                '指定された体験談が見つかりません。'
            );
        }


        // 最新職歴

        latest = jobs
            .filter(
                x => current(
                    x.work_end_period,
                    x.endYear
                )
            )
            .at(-1) || jobs.at(-1);


        // 年収・満足度

        const records = jobs.flatMap(metrics);

        points = records
            .filter(x => x.salary || x.level)
            .sort((a,b) => a.time - b.time);

        const activeJobs = allJobs.filter(
            j => current(
                j.work_end_period,
                j.endYear
            )
        );

        const active = records.filter(
            x => x.current
        );

        currentPoint =
            activeJobs.length === 1 &&
            active.length === 1 &&
            active[0].job === activeJobs[0] &&
            (active[0].salary || active[0].level)

                ? active[0]
                : null;


        // 一覧に戻るリンク

        const back = 'Career_overview.html' +

            (
                theme
                    ? '?theme=' + encodeURIComponent(theme)
                    : ''
            );

        el('detail-back-link').href = back;

        el('next-story-link').href = back;


        // 描画

        profile();

        journey();

        author.hidden =
            el('current-snapshot').hidden &&
            el('journey-section').hidden;

        author.open = !story;

        hero();

        reading();

        if (member) {
            outcome();
        }

        related();

        talk();

        seo();

        layouts();

        connectReading();


        // ブラウザの戻る操作時に認証状態を更新

        window.addEventListener(
            'pageshow',
            event => {
                if (event.persisted) {
                    location.reload();
                }
            }
        );


        // 閲覧数

        if (story || jobs.length) {

            fetch(
                '/increment-profile-view/' + id,
                {
                    method: 'POST',
                    headers,
                    keepalive: true
                }
            ).catch(console.warn);

            track(
                story
                    ? 'career_story_view'
                    : 'career_profile_view'
            );
        }

    } catch (error) {

        console.error(error);

        return fail(
            'キャリア情報の読み込みに失敗しました。',
            true
        );
    }


    // 登録ボタンのクリック計測

    document.addEventListener('click', e => {

        const a = e.target.closest(
            'a[href*="Register.html"]'
        );

        if (!a) return;

        const area = a.closest('header')

            ? 'header'

            : a.closest('#career-value-wall')

                ? 'value_wall'

                : 'unknown';

        track('signup_cta_click', {
            cta_location: 'career_detail_' + area
        });
    });


    // ========================================================
    // 08. 公開可能なテキスト
    // ========================================================

    function publicText(v) {

        const s = typeof v === 'string'

            ? text(v).replace(/\s+/g, ' ')

            : '';

        if (
            /[<>]|非公開|未設定|非開示|匿名希望|\S+@\S+\.\S+|^(不明|なし|その他|未登録|未入力|[-ー―]+)$/.test(s)
        ) {
            return '';
        }

        return s;
    }


    // ========================================================
    // 09. SEO・OGP・構造化データ
    // ========================================================

    function head(title, desc, url = '') {

        document.title = title;

        const meta = (key, v) => {
            el('detail-' + key).content = v;
        };

        meta(
            'robots',

            url
                ? 'index,follow,max-image-preview:large'
                : 'noindex,follow'
        );

        meta('meta-description', desc);

        meta('og-title', title);

        meta('og-description', desc);

        meta('og-url', url);


        const link = el('detail-canonical');

        const ld = el('detail-structured-data');

        if (!url) {

            link.removeAttribute('href');

            ld?.remove();

            return;
        }

        link.href = url;

        const site = new URL(url).origin;

        const crumbs = [

            [
                'ホーム',
                site + '/Home.html'
            ],

            [
                'キャリアの体験談一覧',
                site + '/Career_overview.html'
            ],

            [
                publicText(
                    el('decision-hero-title').textContent
                ) || title,

                url
            ]
        ];

        ld.type = 'application/ld+json';

        ld.textContent = JSON.stringify({

            '@context': 'https://schema.org',

            '@type': 'BreadcrumbList',

            itemListElement: crumbs.map(

                ([name,item], i) => ({

                    '@type': 'ListItem',

                    position: i + 1,

                    name,

                    item
                })
            )

        }).replace(/</g, '\\u003c');
    }


    function seo() {

        const d = story || {};

        const entered =
            story &&

            (
                publicText(d.title) ||

                [
                    d.trigger_text,
                    d.priority_text,
                    d.dilemma_text
                ].some(publicText)
            )

                ? publicText(headline(d))
                : '';

        const company = publicText(d.company_name);

        const recent = allowed(latest)

            ? publicText(latest.name)
            : '';

        const role = publicText(data.profession);

        const parts = [

            d.dilemma_text,

            d.priority_text,

            d.trigger_text

        ]
        .map(publicText)
        .filter(Boolean);

        const index =
            allowed(data) &&
            allowed(story) &&
            (entered || parts.length);

        const base =
            entered ||
            parts[0]?.split(/[。！？]/)[0] ||
            'キャリアの体験談';

        const label =
            company &&
            !base.includes(company) &&
            [...base, ...company].length <= 41

                ? base + '｜選択当時の勤務先：' + company

                : base;

        const sentences = parts

            .map(
                s => s.match(
                    /^[^。！？!?]+[。！？!?]?/
                )?.[0]
            )

            .filter(
                s =>
                    s &&
                    !entered.includes(s)
            );

        const intro = cut(

            [...new Set(sentences)]

                .slice(0,2)

                .map(
                    s => /[。！？!?]$/.test(s)
                        ? s
                        : s + '。'
                )

                .join('') || base,

            95
        );


        function display(schools = '') {

            if (!index) {

                return head(

                    (
                        story
                            ? 'キャリアの体験談'

                            : el(
                                'decision-hero-title'
                            ).textContent
                    ) + '｜Career GPS',

                    ''
                );
            }

            const facts = [

                company

                    ? '選択当時の勤務先：' + company

                    : recent &&
                        '直近の勤務先：' + recent,

                role &&
                    '現在の職種：' + role,

                schools &&
                    '学歴：' + schools

            ].filter(Boolean);

            const description = cut(

                [
                    intro,
                    facts.join('。')
                ]
                .filter(Boolean)
                .join(' '),

                180
            );

            const canonical =
                'https://www.imnormal.jp/Career_detail.html?id=' +
                id +
                '&decision_id=' +
                d.id;

            head(

                cut(label,52) + '｜Career GPS',

                description,

                canonical
            );
        }


        function add(row) {

            if (
                !allowed(row) ||
                yes(row.hide_institution)
            ) {
                return;
            }

            const schools = list(row.careerStages)

                .filter(
                    x =>
                        x.type === 'education' &&
                        allowed(x) &&
                        !yes(x.hide_institution)
                )

                .map(
                    x => publicText(
                        publicText(x.stage)
                            .replace(/\s*入学$/, '')
                    )
                )

                .filter(Boolean);

            const names =
                [...new Set(schools)].join('・');

            if (
                !names ||
                !el('schools')
            ) {
                return;
            }

            put(
                'schools',
                '学歴　' + names
            );

            el('schools').hidden = false;

            author.hidden = false;

            if (index) {
                display(names);
            }
        }


        display();

        if (
            !allowed(data) ||

            (story && !index) ||

            yes(data.hide_institution)
        ) {
            return;
        }

        if (
            !member &&
            Array.isArray(data.careerStages)
        ) {
            return add(data);
        }

        const controller = new AbortController();

        const timer = setTimeout(
            () => controller.abort(),
            4000
        );

        fetch(
            '/career-overview/',
            {
                credentials: 'omit',
                headers,
                signal: controller.signal
            }
        )

        .then(
            r => r.ok ? r.json() : null
        )

        .then(result => {

            const rows = list(result?.careers)

                .filter(
                    x => String(x.id) === id
                );

            if (rows.length === 1) {
                add(rows[0]);
            }
        })

        .catch(() => {})

        .finally(
            () => clearTimeout(timer)
        );
    }


    // ========================================================
    // 10. 日付
    // ========================================================

    function date(v) {

        const m = text(v).match(
            /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?:[T ].*)?$/
        );

        if (!m) return '';

        const y = +m[1];

        const mo = +(m[2] || 1);

        const d = +(m[3] || 1);

        const t = new Date(y, mo - 1, d);

        if (
            t.getFullYear() !== y ||
            t.getMonth() + 1 !== mo ||
            t.getDate() !== d
        ) {
            return '';
        }

        return m[1] +

            (
                m[2]
                    ? '-' + m[2].padStart(2, '0')
                    : ''
            ) +

            (
                m[3]
                    ? '-' + m[3].padStart(2, '0')
                    : ''
            );
    }


    function time(v) {

        const s = date(v);

        return s ? Date.parse(s) : 0;
    }


    function month(v) {

        const s = date(v);

        return s

            ? s.slice(0,4) + '年' +

                (
                    s.length > 4

                        ? Number(
                            s.slice(5,7)
                        ) + '月'

                        : ''
                )

            : '';
    }


    function start(x) {

        return time(x.work_start_period) ||
            time(x.startYear) ||
            Infinity;
    }


    function current(end, year) {

        return [

            end,
            year

        ].some(
            v => /^(現在|現時点|present)$/i.test(
                text(v)
            )
        )

        ||

        (
            !text(end) &&
            !text(year)
        );
    }


    // ========================================================
    // 11. 年収・満足度
    // ========================================================

    function score(v) {

        const n = Number(

            text(v).match(
                /\d+(?:\.\d+)?/
            )?.[0]
        );

        return n >= 0 && n <= 5

            ? n

            : null;
    }


    function metrics(job) {

        if (
            !publicText(job.name) ||

            (
                'is_private' in job &&

                ![0,false,'0'].includes(job.is_private)
            )
        ) {
            return [];
        }

        const roles = list(job.roles);

        const records = roles.length

            ? roles.filter(visible)

            : [job];

        return records.map((x,i) => {

            const role = x !== job;

            const from = date(

                role
                    ? x.start_period
                    : x.work_start_period

            ) || date(job.startYear);

            const to = role

                ? x.end_period

                : x.work_end_period;

            const n = score(x.satisfaction_level);

            return {

                job,

                source: x,

                company:
                    text(job.name) ||
                    '勤務先',

                role:
                    text(x.position) ||
                    text(x.job_category) ||
                    (
                        role
                            ? '役割' + (i + 1)
                            : ''
                    ),

                time: time(from),

                label: month(from),

                current:
                    current(
                        job.work_end_period,
                        job.endYear
                    ) &&

                    (
                        !role ||

                        (
                            x.end_period !== undefined &&
                            current(to,x.endYear)
                        )
                    ) &&

                    !!date(
                        role ? x.start_period : from
                    ) &&

                    time(from) <= Date.now(),

                salary:
                    text(x.salary),

                n,

                level:
                    n === null
                        ? text(x.satisfaction_level)
                        : n + ' / 5'
            };
        });
    }


    function rows(items, cls) {

        return items

            .filter(
                ([,v]) => text(v)
            )

            .map(([k,v]) => `

                <div class="${cls}">

                    <span class="${cls}__label">
                        ${esc(k)}
                    </span>

                    <strong class="${cls}__value">
                        ${esc(v)}
                    </strong>

                </div>

            `)

            .join('');
    }


    // ========================================================
    // 12. プロフィール
    // ========================================================

    function profile() {

        const age = Number(data.age) > 0

            ? Math.floor(data.age / 10) * 10 + '代'

            : '';

        const role = text(data.profession);

        const name =

            (
                !text(data.name).includes('@') &&
                text(data.name)
            ) ||

            [age,role]
                .filter(Boolean)
                .join('｜') ||

            'Career Story';

        put('person-title', name);

        put('avatar', [...name][0]);

        const facts = [age,role]
            .filter(Boolean)
            .join('・');

        put('entry-facts', facts);

        el('entry-facts').hidden =

            !facts ||

            name === [age,role]
                .filter(Boolean)
                .join('｜');


        const starts = jobs.flatMap(
            x => [

                start(x),

                ...list(x.roles)
                    .filter(visible)
                    .map(
                        r => time(r.start_period)
                    )
            ]
        );

        const first = Math.min(
            ...starts.filter(Boolean)
        );

        let years = '';

        if (Number.isFinite(first)) {

            const a = new Date(first);

            const b = new Date();

            let n =
                b.getFullYear() -
                a.getFullYear();

            if (
                new Date(
                    b.getFullYear(),
                    a.getMonth(),
                    a.getDate()
                ) > b
            ) {
                n--;
            }

            years = n > 0

                ? '約' + n + '年'

                : '1年未満';
        }


        fill(
            'current-snapshot',

            rows(
                [
                    [
                        current(
                            latest?.work_end_period,
                            latest?.endYear
                        )
                            ? '現在の勤務先'
                            : '直近の勤務先',

                        latest?.name
                    ],

                    [
                        '現在の職種',
                        role
                    ],

                    [
                        '経験社数',

                        jobs.length
                            ? jobs.length + '社'
                            : ''
                    ],

                    [
                        'キャリア歴',
                        years
                    ],

                    [
                        '年収レンジ',
                        currentPoint?.salary
                    ],

                    [
                        '仕事満足度',
                        currentPoint?.level
                    ]
                ],

                'snapshot-item'
            )
        );

        one('.career-entry__detail-label').hidden =
            el('current-snapshot').hidden;
    }


    // ========================================================
    // 13. 経歴タイムライン
    // ========================================================

    function journey() {

        const nodes = [];

        const seen = new Set();

        for (const job of jobs) {

            const roles = list(job.roles)
                .filter(visible);

            for (
                const x of roles.length
                    ? roles
                    : [job]
            ) {

                const role = x !== job;

                const a = role

                    ? x.start_period

                    : x.work_start_period;

                const b = role

                    ? x.end_period

                    : x.work_end_period;

                const from =
                    date(a) || date(x.startYear);

                const to =
                    date(b) || date(x.endYear);

                const company =
                    text(job.name);

                const position =
                    text(x.position) ||
                    text(x.job_category);

                const dept =
                    text(x.department);

                const title =
                    company ||
                    position ||
                    dept;

                const key = JSON.stringify(

                    x.id

                        ? [
                            job.id || company,
                            role,
                            x.id
                        ]

                        : [
                            company,
                            position,
                            dept,
                            from,
                            to
                        ]
                );

                if (
                    !title ||
                    seen.has(key)
                ) {
                    continue;
                }

                seen.add(key);

                const now =
                    current(b,x.endYear) &&

                    (
                        b !== undefined ||
                        text(x.endYear)
                    ) &&

                    !to;

                const left = month(from);

                const right =
                    month(to) ||
                    (now ? '現在' : '');

                const period =
                    left && right

                        ? left + ' – ' + right

                        : left

                            ? left + '開始'

                            : right

                                ? right +
                                    (now ? '' : '終了')

                                : '';

                nodes.push({
                    from,
                    to,
                    company,
                    title,
                    position,
                    dept,
                    left,
                    period
                });
            }
        }


        nodes.sort(
            (a,b) =>
                (time(a.from) || Infinity) -
                (time(b.from) || Infinity)
        );

        const when = date(story?.occurred_at);

        const company = norm(story?.company_name);

        const matches = nodes.filter(

            x =>
                company &&
                norm(x.company) === company &&
                when.length === 10 &&
                x.from.length === 10 &&
                x.to.length === 10 &&
                x.from <= when &&
                when <= x.to
        );


        const html = nodes.map(x => {

            const active =
                matches.length === 1 &&
                matches[0] === x;

            const period =
                x.period ||
                (nodes.length > 1 ? '時期未記載' : '');

            return `

                <article class="journey-node${
                    active ? ' is-current-decision' : ''
                }">

                    ${x.left ? `
                        <span class="journey-node__year">
                            ${esc(x.left)}
                        </span>
                    ` : ''}

                    <div
                        class="journey-node__marker"
                        aria-hidden="true"
                    ></div>

                    <h3 class="journey-node__company">
                        ${esc(x.title)}
                    </h3>

                    ${x.position && x.position !== x.title ? `
                        <p class="journey-node__role">
                            ${esc(x.position)}
                        </p>
                    ` : ''}

                    ${x.dept && x.dept !== x.title ? `
                        <p class="journey-node__department">
                            ${esc(x.dept)}
                        </p>
                    ` : ''}

                    ${period ? `
                        <span class="journey-node__period">
                            ${esc(period)}
                        </span>
                    ` : ''}

                    ${active ? `
                        <span class="journey-node__decision-badge">
                            この体験談の選択
                        </span>
                    ` : ''}

                </article>

            `;

        }).join('');


        el('journey-section').hidden =
            !nodes.length;

        el('journey-timeline').innerHTML = `

            <div class="journey-track${
                nodes.length === 1
                    ? ' journey-track--single'
                    : ''
            }">

                ${html}

            </div>
        `;
    }


    // ========================================================
    // 14. キャリアの選択分類
    // ========================================================

    function path(d) {

        const type = text(d?.decision_type);

        if (type === '転職') {

            return [
                'change',
                '転職した',
                '転職という選択'
            ];
        }

        if (
            [
                '現職継続',
                '継続',
                '残留',
                '現職に残る'
            ].includes(type)
        ) {

            return [
                'stay',
                '残った',
                '今の会社に残るという選択'
            ];
        }

        if (
            [
                '異動',
                '社内異動'
            ].includes(type)
        ) {

            return [
                'internal',
                '社内異動した',
                '社内で新しい道を選んだ'
            ];
        }

        return [
            '',
            '',

            type && !/^(その他|others?)$/i.test(type)

                ? type + 'という選択'

                : 'キャリアの意思決定'
        ];
    }


    function classify(s) {

        if (
            /^(?:[^、。か]{1,22}への)?転職(?:する)?$/.test(s)
        ) {
            return 'change';
        }

        if (
            /^(?:(?:今|現在)の(?:会社|職場)|現職)に(?:残る|留まる)$/.test(s)
        ) {
            return 'stay';
        }

        if (
            /^(?:社内で|社内|他部署へ|別の部署へ|社内の[^、。か]{1,22}への)?異動(?:する)?$/.test(s)
        ) {
            return 'internal';
        }

        return '';
    }


    // ========================================================
    // 15. タイトル
    // ========================================================

    function headline(d) {

        return CareerStory.title(

            d,

            jobs.map(j => j.name)
        );
    }


    function hero() {

        const heading = el(
            'decision-hero-title'
        );

        if (!story) {

            const name =
                el('person-title').textContent;

            heading.textContent =

                name === 'Career Story'

                    ? 'キャリアプロフィール'

                    : name + 'のプロフィール';

            el('decision-hero').classList.add(
                'is-profile'
            );

            one('.career-entry__person')
                .setAttribute(
                    'aria-label',
                    'プロフィール'
                );

            return;
        }

        const title = headline(story);

        const split = title.match(
            /^([^｜]+)｜(.+)$/u
        );

        if (split) {

            const small =
                document.createElement('small');

            small.textContent = split[2];

            heading.replaceChildren(
                split[1],
                small
            );

        } else {

            heading.textContent = title;
        }

        const type = {

            change: '転職',

            stay: '現職継続',

            internal: '社内異動'

        }[path(story)[0]];

        const dateLabel = month(
            story.occurred_at
        );

        const when = [

            dateLabel && type

                ? dateLabel + 'の' + type

                : dateLabel ||
                    (type && type + 'の体験談')

        ].filter(Boolean);

        put('when',when.join(''));

        el('when').hidden = !when.length;

        const dept = [

            story.department,

            story.position

        ]
        .map(text)
        .filter(Boolean);

        if (dept.length) {

            put(
                'decision-context',

                '選択当時の所属　' +
                dept.join('・')
            );

            el('decision-context').hidden = false;

            author.hidden = false;
        }
    }


    // ========================================================
    // 16. 選択肢の比較
    // ========================================================

    function choices(d, body) {

        const pair = body.match(

            /^([^、，,。！？\n]{2,48}?)か[、，,／/]\s*([^、，,。！？\n]{2,48}?)か(?:[。！？]|$)/u
        );

        if (!pair) return null;

        const labels =
            pair.slice(1).map(text);

        const kinds =
            labels.map(classify);

        const chosen =
            path(d)[0];

        if (
            !kinds.every(Boolean) ||

            kinds[0] === kinds[1] ||

            !kinds.includes(chosen)
        ) {
            return null;
        }

        const cards = labels.map((v,i) => {

            const on =
                kinds[i] === chosen;

            const label = v.replace(
                /への(異動|転職)$/,
                'へ$1'
            );

            return `

                <div class="career-reading-option${
                    on ? ' is-selected' : ''
                }">

                    <span>
                        ${on ? '選んだ道' : '検討した道'}
                    </span>

                    <strong>${esc(label)}</strong>

                </div>
            `;
        });

        return {

            html: `
                <div
                    class="career-reading-options__columns"
                    id="career-reading-options"
                >
                    ${cards.join('')}
                </div>
            `,

            rest:
                body.slice(pair[0].length).trim(),

            kinds
        };
    }


    // ========================================================
    // 17. 体験談本文
    // ========================================================

    function reading() {

        if (!story) return;

        const d = story;

        const k = CareerStory.key(d);

        const t = text(d.trigger_text);

        const m = text(d.dilemma_text);

        const p = text(d.priority_text);

        const pair = choices(d,m);

        const content = [];


        const add = (
            label,
            body,
            cls = '',
            key = ''
        ) => {

            if (!body) return;

            const anchor = key

                ? ' id="career-reading-' + key + '"'

                : '';

            content.push(`

                <section class="v3-part ${cls}">

                    <h2>${esc(label)}</h2>

                    <p class="career-reading-copy"${anchor}>${esc(body)}</p>

                </section>
            `);
        };


        let more = false;


        // 読み切れる長さに調整

        const preview = (v,limit) => {

            const first =
                v.split(/\n\s*\n/)[0];

            const sentences =

                first.match(
                    /[^。！？]+[。！？]?/gu
                ) || [];

            let a = '';

            for (const x of sentences) {

                if (
                    a &&
                    (a + x).length > limit
                ) {
                    break;
                }

                a += x;
            }

            a = cut(
                a || first,
                limit + 26
            );

            if (a !== v) {
                more = true;
            }

            return a;
        };


        // ----------------------------------------------------
        // A. 時系列で読ませる投稿
        // ----------------------------------------------------

        if (k === '2-e032a8d5') {

            add(
                '配属先で見えたこと',

                '新卒で配属されたのは国内向けの部署。この先10年ほどは、海外駐在の機会がなさそうだと感じた。',

                'v3-point',

                'trigger'
            );

            add(
                '異動を相談した結果',

                '海外駐在の可能性がある本部への異動を希望したが、まずは今の部署で仕事を覚えるように言われた。',

                'v3-point'
            );

            add(
                '転職を考えたもう一つの理由',

                '20代で本業の年収1,000万円を超えたい。そのためにも海外駐在が必要だと考えた。',

                'v3-point'
            );

            more = true;


        // ----------------------------------------------------
        // B. 選択肢が明確な投稿
        // ----------------------------------------------------

        } else if (pair) {

            content.push(pair.html);

            add(
                '当時の迷い',

                preview(pair.rest,155)
                    .replace(
                        /。(?=そこで)/,
                        '。\n\n'
                    ),

                '',

                'dilemma'
            );

            add(
                '仕事選びで大切にしたこと',

                preview(p,120),

                '',

                'priority'
            );

            more ||= !!t;


        // ----------------------------------------------------
        // C. 迷い・判断軸がある投稿
        // ----------------------------------------------------

        } else if (m || p) {

            const line = m.match(
                /給与は条件として比較できますが[^。]+。/
            )?.[0];

            const focus =
                k === '3-b3b31359' && line;

            add(
                '当時の迷い',

                focus || preview(m,85),

                'v3-lead',

                'dilemma'
            );

            add(

                focus
                    ? 'それでも、収入を優先した理由'
                    : '大切にしたこと',

                preview(p,100),

                '',

                'priority'
            );

            more ||= !!t || !!focus;


        // ----------------------------------------------------
        // D. きっかけのみの投稿
        // ----------------------------------------------------

        } else if (t) {

            add(
                '選択のきっかけ',

                preview(t,155),

                '',

                'trigger'
            );
        }


        // ----------------------------------------------------
        // 公開原文
        // ----------------------------------------------------

        const original = text(d.title);

        if (
            more ||

            (
                original &&
                original !== headline(d)
            )
        ) {

            const source = [

                [
                    '元のタイトル',

                    original !== headline(d) &&
                    original
                ],

                ['きっかけ',t],

                ['当時の迷い',m],

                ['大切にしたこと',p]

            ]

            .filter(
                ([,v]) => v
            )

            .map(([h,v]) => `

                <h3>${h}</h3>

                <p class="career-reading-copy">${esc(v)}</p>

            `)

            .join('');


            content.push(`

                <details class="career-reading-background">

                    <summary>
                        <span>本人の文章</span>
                    </summary>

                    ${source}

                </details>
            `);
        }


        fill(
            'turning-list',

            content.join('')
        );

        el('turning-section').hidden =
            !content.length;


        // ----------------------------------------------------
        // 会員限定の回答
        // ----------------------------------------------------

        const has = key => member

            ? !!text(d[key])

            : d['has_' + key] === true;

        const kind = path(d)[0];

        const decision =

            pair?.kinds.includes('internal') &&
            kind === 'change'

                ? '社内異動も考えていたのに、なぜ転職を選んだ？'

                : ({

                    change:
                        '転職を決めた理由は？',

                    internal:
                        '社内異動を選んだ決め手は？',

                    stay:
                        '今の職場に残ると決めた理由は？'

                })[kind] || '最後の決め手は？';


        const topics = [

            [
                'final_reason',
                decision,
                'reading-continuation'
            ],

            [
                'result_text',
                '選んだあと、実際どうなった？',
                'after-choice-result-wrapper'
            ],

            [
                'unexpected_result',
                '想定外だったことは？',
                'after-choice-unexpected-wrapper'
            ],

            [
                'learning_text',
                'そこから何を学んだ？',
                'after-choice-learning-wrapper'
            ],

            [
                'same_choice_answer',

                has('same_choice_answer')

                    ? '今なら、同じ選択をする？'

                    : '今の振り返り',

                'looking-back-section'
            ],

            [
                'advice_text',
                '当時の自分に何を伝えたい？',
                'message-section'
            ]

        ]

        .filter(
            ([key]) =>

                has(key) ||

                (
                    key === 'same_choice_answer' &&
                    has('same_choice_reason')
                )
        );


        // ----------------------------------------------------
        // 続きがない投稿には登録案内を表示しない
        // ----------------------------------------------------

        if (!topics.length) {

            if (k === '2-e032a8d5') {

                const link = el(
                    'next-story-link'
                );

                link.previousElementSibling.textContent =
                    'ほかの人はどうした？';

                link.href =
                    'Career_overview.html?theme=change&choice=internal';

                link.textContent =
                    '社内異動を選んだ人の体験談へ →';

                const second =
                    link.cloneNode(false);

                second.removeAttribute('id');

                second.href =
                    'Career_overview.html?theme=change&dilemma=income';

                second.textContent =
                    '年収・待遇で迷った人の体験談へ →';

                link.after(second);
            }

            return;
        }


        // ----------------------------------------------------
        // 質問の優先順位
        // ----------------------------------------------------

        const preferred =

            pair && has('final_reason')

                ? 'final_reason'

                : has('same_choice_answer')

                    ? 'same_choice_answer'

                    : topics[0][0];

        const index = topics.findIndex(
            ([key]) => key === preferred
        );

        topics.unshift(
            ...topics.splice(index,1)
        );

        const [key,question] = topics[0];


        // ----------------------------------------------------
        // ログイン済み
        // ----------------------------------------------------

        if (member) {

            fill(
                'answers',

                topics.map(
                    ([field,h,anchor]) => {

                        const values =

                            field === 'same_choice_answer'

                                ? [
                                    field,
                                    'same_choice_reason'
                                ]

                                : [field];

                        const paragraphs = values

                            .filter(has)

                            .map(
                                x => `
                                    <p
                                        class="career-reading-copy"
                                        id="career-${x.replaceAll('_','-')}"
                                    >${esc(d[x])}</p>
                                `
                            )

                            .join('');

                        return `

                            <section
                                id="career-${anchor}"
                                class="v3-part"
                                data-part="${field}"
                            >

                                <h2>${esc(h)}</h2>

                                ${paragraphs}

                            </section>

                        `;
                    }

                ).join('')
            );

            return;
        }


        // ----------------------------------------------------
        // 未ログイン
        // ----------------------------------------------------

        const wall = el('value-wall');

        el('turning-section').hidden = false;

        wall.hidden = false;

        wall.dataset.label = question;

        put(
            'reading-gate-title',

            question
        );

        put(
            'reading-gate-description',

            key === 'same_choice_answer' &&
            has(key) &&
            has('same_choice_reason')

                ? 'この人の答えと、その理由を読めます。'

                : 'この問いへの回答を本人の言葉で読めます。'
        );

        put(
            'reading-gate-cta',

            '無料登録して答えを読む'
        );


        // ----------------------------------------------------
        // 会員登録案内の表示計測
        // ----------------------------------------------------

        if (resume) return;

        let seen = false;

        let observer;

        const mark = () => {

            if (seen) return;

            seen = true;

            observer?.disconnect();

            track(
                'career_value_wall_view',
                {section:key}
            );
        };

        wall.querySelectorAll('a').forEach(

            a => a.addEventListener(

                'click',

                mark,

                {once:true}
            )
        );

        if (window.IntersectionObserver) {

            observer = new IntersectionObserver(

                entries => {

                    if (
                        entries.some(

                            e =>
                                e.isIntersecting &&
                                e.intersectionRatio >= 0.25
                        )
                    ) {
                        mark();
                    }
                },

                {
                    threshold: 0.25
                }
            );

            observer.observe(wall);
        }
    }


    // ========================================================
    // 18. 登録・ログイン後の復帰
    // ========================================================

    function connectReading() {

        if (!story) return;

        const route = window.CareerReturn;

        const wall = el('value-wall');

        const status = el('return-status');

        const talkLink = el('entry-talk-link');

        if (
            !author.hidden &&
            !talkLink.hidden
        ) {

            one('.career-reading-author__body')
                .append(talkLink);
        }


        if (
            !member &&
            route &&
            (!wall.hidden || resume)
        ) {

            const by = publicText(data.name);

            route.prepare({

                id,

                decision_id: story.id,

                theme,

                title:
                    cut(
                        publicText(headline(story)),
                        72
                    ),

                name:
                    by.includes('@')
                        ? ''
                        : cut(by,22),

                label:
                    wall.dataset.label || ''
            });

            for (const a of [

                el('reading-gate-cta'),

                one('header .header-register-btn')

            ]) {

                if (a) {
                    a.href = route.authURL('register');
                }
            }

            for (const a of [

                one('.career-reading-gate__login a'),

                one('#login-button')

            ]) {

                if (a) {
                    a.href = route.authURL('login');
                }
            }
        }


        if (!resume) return;


        // URLの復帰用パラメータを削除

        const url = new URL(location.href);

        url.searchParams.delete('resume');

        history.replaceState(

            history.state,

            '',

            url.pathname +
            url.search +
            url.hash
        );


        let target = null;

        if (member) {

            target =
                el('answers').firstElementChild;
        }


        if (!target) {

            el('turning-section').hidden = false;

            status.hidden = false;

            if (!member) {

                wall.hidden = true;

                status.textContent =
                    'ログイン状態を確認できませんでした。';

                const link =
                    document.createElement('a');

                link.href =
                    route?.authURL('login') ||
                    'Login.html';

                link.textContent =
                    'ログインしてこの体験談に戻る →';

                status.append(link);

                track(
                    'career_resume_login_required',
                    {
                        resume_source: resume
                    }
                );

            } else {

                status.textContent =
                    'この体験談には、現在表示できる続きがありません。';
            }

            target = status;

        } else {

            const notice =
                document.createElement('p');

            notice.className =
                'career-resume-label';

            const name =
                publicText(data.name);

            notice.textContent =

                (
                    name && !name.includes('@')

                        ? cut(name,22) + 'さんの'

                        : ''

                ) + '体験談の続き';

            target.prepend(notice);
        }


        // 読んでいた回答へスクロール

        target.tabIndex = -1;

        requestAnimationFrame(() =>

            requestAnimationFrame(() => {

                target.focus({
                    preventScroll: true
                });

                const top =

                    target.getBoundingClientRect().top +

                    scrollY -

                    one('header').getBoundingClientRect().bottom -

                    18;

                window.scrollTo({

                    top: Math.max(0,top),

                    behavior: 'instant'
                });


                if (
                    target !== status &&
                    'IntersectionObserver' in window
                ) {

                    const view =
                        new IntersectionObserver(

                            ([entry], observer) => {

                                if (entry.isIntersecting) {

                                    observer.disconnect();

                                    track(
                                        'career_story_resume',

                                        {
                                            resume_source: resume,

                                            section: target.id
                                        }
                                    );
                                }
                            }
                        );

                    view.observe(target);
                }
            })
        );
    }


    // ========================================================
    // 19. 長いタイトルの展開
    // ========================================================

    function layouts() {

        let frame;

        function resize() {

            cancelAnimationFrame(frame);

            frame = requestAnimationFrame(() => {

                document

                    .querySelectorAll(
                        '[data-reading-disclosure]'
                    )

                    .forEach(box => {

                        const p = box.querySelector(
                            '[data-reading-text]'
                        );

                        const btn = box.querySelector(
                            '[data-reading-toggle]'
                        );

                        const open =

                            btn.getAttribute(
                                'aria-expanded'
                            ) === 'true';

                        p.classList.toggle(
                            'is-collapsed',
                            !open
                        );

                        btn.hidden =

                            !open &&

                            p.scrollHeight <=
                            p.clientHeight + 1;

                        if (btn.hidden) {

                            p.classList.remove(
                                'is-collapsed'
                            );
                        }

                        btn.textContent = open

                            ? '短く表示'

                            : box.dataset.readingMore;

                        btn.onclick = () => {

                            btn.setAttribute(
                                'aria-expanded',

                                String(!open)
                            );

                            resize();
                        };
                    });
            });
        }

        resize();

        window.addEventListener(
            'resize',
            resize,
            {passive:true}
        );

        document.fonts?.ready.then(resize);
    }


    // ========================================================
    // 20. 転職・異動前後の比較対象
    // ========================================================

    function choicePair(d) {

        const day = date(d.occurred_at);

        const kind = path(d)[0];

        if (
            day.length !== 10 ||

            time(day) > Date.now() ||

            !valid(d.job_experience_id) ||

            !valid(d.role_history_id) ||

            !['change','internal'].includes(kind)
        ) {
            return [];
        }

        const roles = jobs

            .flatMap(metrics)

            .filter(x => x.job !== x.source);

        const begin = x =>
            date(x.source.start_period);

        const end = x =>
            date(x.source.end_period);

        const prev = time(day) - 86400000;

        const left = roles.filter(

            x =>
                end(x).length === 10 &&
                time(end(x)) === prev
        );

        const right = roles.filter(
            x => begin(x) === day
        );

        if (
            left.length !== 1 ||
            right.length !== 1
        ) {
            return [];
        }

        const a = left[0];

        const b = right[0];

        if (
            begin(a).length !== 10 ||

            begin(a) >= day ||

            (
                text(b.source.end_period) &&

                (
                    end(b).length !== 10 ||
                    end(b) < day
                )
            ) ||

            String(b.job.id) !==
                String(d.job_experience_id) ||

            String(b.source.id) !==
                String(d.role_history_id) ||

            (a.job === b.job) !==
                (kind === 'internal')
        ) {
            return [];
        }

        if (
            roles.some(
                x =>
                    x !== a &&
                    x !== b &&

                    (
                        !begin(x) ||
                        begin(x) <= day
                    ) &&

                    (
                        !end(x) ||
                        time(end(x)) >= prev
                    )
            )
        ) {
            return [];
        }

        const salary =
            a.salary && b.salary;

        const level =
            a.level && b.level;

        return salary || level

            ? [a,b].map(x => ({

                salary:
                    salary ? x.salary : '',

                level:
                    level ? x.level : ''
            }))

            : [];
    }


    // ========================================================
    // 21. 選択後の年収・満足度
    // ========================================================

    function outcome() {

        const [before,after] =
            choicePair(story || {});

        const plot = points.filter(

            x =>
                x.n !== null &&
                x.time &&
                x.time <= Date.now()
        );

        const chart =
            plot.length >= 2 &&
            !!window.Chart;

        const figures =
            !!(currentPoint || before || chart);

        el('outcome-section').hidden =

            !figures &&
            !el('answers').children.length;

        el('figures').hidden =
            !figures;

        el('outcome-chart-wrapper').hidden =
            !chart;


        fill(
            'outcome-kpis',

            rows(
                [
                    [
                        '現在の年収レンジ',
                        currentPoint?.salary
                    ],

                    [
                        '現在の仕事満足度',
                        currentPoint?.level
                    ]
                ],

                'outcome-kpi'
            )
        );


        if (before && after) {

            const col = (p,next) => {

                const cls =
                    'career-outcome-comparison__';

                const values = [

                    ['年収',p.salary],

                    ['仕事満足度',p.level]

                ]

                .filter(
                    ([,v]) => v
                )

                .map(([k,v]) => `

                    <div class="${cls}value">

                        <span>${k}</span>

                        <strong>${esc(v)}</strong>

                    </div>

                `)

                .join('');


                return `

                    <div class="${cls}column${
                        next ? ' ' + cls + 'column--after' : ''
                    }">

                        <p class="${cls}eyebrow">
                            ${next ? 'AFTER' : 'BEFORE'}
                        </p>

                        <h3 class="${cls}title">
                            ${next ? '選択後' : '選択前'}
                        </h3>

                        ${values}

                    </div>

                `;
            };

            fill(

                'outcome-comparison',

                col(before,false) +

                '<div class="career-outcome-comparison__arrow">→</div>' +

                col(after,true)
            );
        }


        // ----------------------------------------------------
        // 満足度グラフ
        // ----------------------------------------------------

        if (!chart) return;

        const box = el(
            'outcome-chart-wrapper'
        );

        try {

            new Chart(
                el('outcome-chart'),

                {
                    type: 'line',

                    data: {

                        labels: plot.map(

                            p =>

                                [
                                    p.label,
                                    p.role
                                ]
                                .filter(Boolean)
                                .length === 2

                                    ? [p.label,p.role]

                                    : p.label ||
                                        p.role ||
                                        p.company
                        ),

                        datasets: [
                            {

                                label: '仕事満足度',

                                data: plot.map(
                                    p => p.n
                                ),

                                borderColor: '#1d5f9e',

                                backgroundColor: '#1d5f9e',

                                borderWidth: 2.4,

                                pointRadius: 5,

                                pointHoverRadius: 6,

                                pointBorderWidth: 2,

                                pointBackgroundColor: '#fff',

                                pointBorderColor: '#1d5f9e',

                                tension: 0
                            }
                        ]
                    },

                    options: {

                        responsive: true,

                        maintainAspectRatio: false,

                        interaction: {

                            mode: 'index',

                            intersect: false
                        },

                        plugins: {

                            legend: {

                                position: 'top',

                                align: 'start',

                                labels: {

                                    usePointStyle: true,

                                    boxWidth: 8,

                                    padding: 20
                                }
                            },

                            tooltip: {

                                callbacks: {

                                    title: items => {

                                        const p =
                                            plot[
                                                items[0].dataIndex
                                            ];

                                        return [

                                            p.company,

                                            p.role

                                        ]
                                        .filter(Boolean)
                                        .join(' / ');
                                    },

                                    label: ctx =>

                                        '満足度：' +
                                        ctx.parsed.y +
                                        ' / 5'
                                }
                            }
                        },

                        scales: {

                            x: {

                                grid: {
                                    display: false
                                },

                                ticks: {

                                    font: {
                                        size: 10
                                    },

                                    maxRotation: 0
                                }
                            },

                            y: {

                                min: 0,

                                max: 5.5,

                                ticks: {

                                    stepSize: 1,

                                    font: {
                                        size: 10
                                    }
                                }
                            }
                        }
                    }
                }
            );

        } catch (error) {

            box.hidden = true;

            console.warn(error);
        }
    }


    // ========================================================
    // 22. 同一ユーザーの別の体験談
    // ========================================================

    function related() {

        const others = stories.filter(
            x => x !== story
        );

        el('other-decisions-section').hidden =
            !others.length;

        fill(

            'other-decisions-list',

            others.map(x => {

                const params = new URLSearchParams({

                    id,

                    decision_id: x.id
                });

                if (theme) {

                    params.set(
                        'theme',
                        theme
                    );
                }

                const title = headline(x);

                return `

                    <a
                        class="career-other-decision-card"
                        href="Career_detail.html?${esc(params)}"
                    >

                        <h3 class="career-other-decision-card__title">
                            ${esc(cut(title,40))}
                        </h3>

                        <span class="career-other-decision-card__link">
                            この選択を見る →
                        </span>

                    </a>

                `;

            }).join('')
        );
    }


    // ========================================================
    // 23. Career Talk
    // ========================================================

    function talk() {

        const host = data.career_talk;

        if (host?.enabled !== true) {
            return;
        }

        const t = key =>
            el('talk-' + key);

        const money =
            text(host.price_yen);

        const minutes =
            text(host.duration_minutes);

        const number = v =>

            /^\d+$/.test(v) &&

            Number.isSafeInteger(+v);

        const price =
            number(money);

        const duration =
            number(minutes) && +minutes > 0;

        const link =
            el('entry-talk-link');

        const modal =
            t('modal');

        const button =
            t('cta');

        const dialog = modal.querySelector(
            '.career-talk-modal__dialog'
        );

        const initial =
            dialog.innerHTML;

        const section =
            t('section');

        section.classList.toggle(
            'is-secondary',
            !member
        );

        section.hidden = false;

        link.hidden = false;

        link.textContent =

            price && duration

                ? '相談の時間・料金'

                : '相談内容を見る';

        put(

            'talk-price',

            price

                ? Number(money)
                    .toLocaleString('ja-JP') + '円'

                : '料金未設定'
        );

        put(

            'talk-duration',

            duration

                ? Number(minutes) + '分'

                : '時間未設定'
        );

        put(
            'talk-message',
            host.host_message
        );

        t('message').hidden =
            !text(host.host_message);

        Object.assign(
            button.dataset,

            {
                hostUserId: id,

                decisionId:
                    story?.id || '',

                priceYen:
                    price ? money : '',

                durationMinutes:
                    duration ? minutes : ''
            }
        );


        // ----------------------------------------------------
        // モーダルを閉じる
        // ----------------------------------------------------

        function close() {

            modal.hidden = true;

            document.body.classList.remove(
                'career-talk-modal-open'
            );

            button.focus();
        }


        // ----------------------------------------------------
        // モーダルを開く
        // ----------------------------------------------------

        button.onclick = () => {

            dialog.innerHTML = initial;

            t('host-user-id').value = id;

            t('decision-id').value =
                story?.id || '';

            for (const k of [

                'price',

                'duration'

            ]) {

                t('modal-' + k).textContent =
                    t(k).textContent;
            }

            t('modal-close').onclick = close;

            t('form').onsubmit = submit;

            modal.hidden = false;

            document.body.classList.add(
                'career-talk-modal-open'
            );

            t('requester-name').focus();

            track(

                'career_talk_cta_click',

                {
                    ...(
                        price
                            ? {price_yen:+money}
                            : {}
                    ),

                    ...(
                        duration
                            ? {duration_minutes:+minutes}
                            : {}
                    )
                }
            );
        };


        t('modal-backdrop').onclick = close;


        document.addEventListener(
            'keydown',

            e => {

                if (
                    !modal.hidden &&
                    e.key === 'Escape'
                ) {
                    close();
                }
            }
        );


        // ----------------------------------------------------
        // 申込処理
        // ----------------------------------------------------

        let sending = false;

        async function submit(e) {

            e.preventDefault();

            if (sending) return;

            const form =
                e.currentTarget;

            const send =
                t('submit');

            const value = key =>
                t(key).value.trim();

            const payload = {

                host_user_id:
                    Number(id),

                decision_id:
                    story
                        ? Number(story.id)
                        : null,

                requester_name:
                    value('requester-name'),

                requester_email:
                    value('requester-email'),

                question_text:
                    value('question'),

                preferred_schedule_text:
                    value('preferred-schedule') ||
                    null
            };


            if (
                !payload.requester_name ||

                !payload.requester_email ||

                !payload.question_text
            ) {

                return alert(
                    'お名前、メールアドレス、聞いてみたいことを入力してください。'
                );
            }


            sending = true;

            send.disabled = true;

            send.textContent = '送信中…';


            try {

                const r = await fetch(

                    '/career-talk/request',

                    {
                        method: 'POST',

                        credentials: 'include',

                        headers: {

                            ...headers,

                            'Content-Type':
                                'application/json'
                        },

                        body: JSON.stringify(payload)
                    }
                );

                const result = await r.json()
                    .catch(() => ({}));

                if (!r.ok) {

                    throw Error(

                        typeof result.detail === 'string'

                            ? result.detail

                            : '申込に失敗しました。'
                    );
                }


                track(

                    'career_talk_request',

                    {
                        request_id:
                            result?.request_id || ''
                    }
                );


                if (!form.isConnected) {
                    return;
                }


                dialog.innerHTML = `

                    <div class="career-talk-success">

                        <p class="career-section-label">
                            REQUEST SENT
                        </p>

                        <h2
                            class="career-talk-success__title"
                            id="career-talk-modal-title"
                        >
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

                t('success-close').onclick = close;

                if (!modal.hidden) {

                    t('success-close').focus();
                }

            } catch (error) {

                alert(error.message);

                send.disabled = false;

                send.textContent =
                    'Career Talkを申し込む';

            } finally {

                sending = false;
            }
        }
    }

});