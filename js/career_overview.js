document.addEventListener('DOMContentLoaded', () => {
    'use strict';
  
    /* ==========================================
       01. 共通処理
    ========================================== */
  
    const id = key => document.getElementById(key);
  
    const root = id('career-overview-page');
  
    if (!root) return;
  
    const all = s => [...root.querySelectorAll(s)];
  
    const el = (tag, cls = '', text = '') => {
      const e = document.createElement(tag);
  
      e.className = cls;
      e.textContent = text;
  
      if (tag === 'button') {
        e.type = 'button';
      }
  
      return e;
    };
  
    const clean = s =>
      String(s ?? '')
        .trim()
        .replace(/^(null|undefined|none|n\/a)$/i, '');
  
    const norm = s =>
      clean(s)
        .normalize('NFKC')
        .toLowerCase();
  
    const arr = a =>
      Array.isArray(a)
        ? a.filter(Boolean)
        : [];
  
    const pay = s =>
      norm(s)
        .replace(/,/g, '')
        .replace(/〜/g, '~')
        .replace(/^301~400万円$/, '~400万円')
        .replace(/^1501万円~$/, '1500万円以上');
  
    const params = () =>
      new URLSearchParams(location.search);
  
    const theme = norm(params().get('theme'));
  
    const change = theme === 'change';
  
    const size = 12;
  
    const storage = 'imnormal.overview.return';
  
  
    /* ==========================================
       02. GA4計測
    ========================================== */
  
    const track = (event, data) =>
      window.gtag?.('event', event, {
        page_type:'career_overview',
        theme:theme || 'all',
        ...data
      });
  
    const plain = e =>
      !e.defaultPrevented &&
      !e.button &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      !e.altKey;
  
  
    /* ==========================================
       03. DOM取得
    ========================================== */
  
    const list = id('career-list');
  
    const pager = id('pagination-container');
  
    const count = id('career-result-count');
  
    const heading = id('career-story-section-title');
  
    const empty = id('career-empty-state');
  
    const retry = id('career-overview-retry');
    // 更新前のHTMLがキャッシュに残っていても一覧を表示する。
    let alternatives = id('career-search-alternatives');
    if (!alternatives) {
      alternatives = el('div');
      alternatives.id = 'career-search-alternatives';
      empty.append(alternatives);
    }
  
    const [message, help] = empty.querySelectorAll('p');
  
    const search = id('search');
  
    const industry = id('filter-industry');
  
    const age = id('filter-age');
  
    const income = id('filter-income');
  
    const fields = [
      search,
      industry,
      age,
      income
    ];
  
    const chips = all('.career-theme-chip');
  
    const paths = all('[data-decision-path]');
  
    const groups = all('[data-dilemma-group]');
  
  
    /* ==========================================
       04. 選択肢・状態管理
    ========================================== */
  
    const labels = Object.fromEntries(
      groups.map(a => [
        a.dataset.dilemmaGroup,
        a.firstElementChild.textContent.trim()
      ])
    );
  
    const routes = {
      change:'転職',
      stay:'残留',
      internal:'社内異動'
    };
  
    const valid = (map, k) =>
      Object.hasOwn(map, k)
        ? k
        : '';
  
    const words = () =>
      norm(search.value)
        .split(/\s+/)
        .filter(Boolean);
  
    const local = () =>
      !change &&
      (
        chip ||
        fields.some(f => f.value.trim())
      );
  
    let base = document.title;
  
    let desc =
      document.querySelector(
        'meta[name="description"]'
      )?.content || '';
  
    let rows = [];
  
    let page = 1;
  
    let chip = '';
  
    let group = '';
  
    let path = '';
  
    let ready = false;
  
  
    /* ==========================================
       05. 検索エリア
    ========================================== */
  
    const box = el('div', 'co-box');
  
    const top = el('div', 'co-top');
  
    const bar = el('div', 'co-bar');
  
    const title = id('career-overview-title');
  
    const tabs = root.querySelector(
      '.career-view-switch'
    );
  
    const toggle = el(
      'button',
      '',
      '絞り込み'
    );
  
    const select = el('select');
  
    const keyword = el('label', 'co-key');
  
    const filters = id(
      change
        ? 'career-decision-path-panel'
        : 'career-search-panel'
    );
  
    const related = root.querySelector(
      '.career-related-topics'
    );
  
    toggle.id = 'co-filter';
  
    toggle.setAttribute(
      'aria-controls',
      filters.id
    );
  
    select.id = 'co-group';
  
    select.setAttribute(
      'aria-label',
      '転職の迷い'
    );
  
    for (const k of Object.keys(labels)) {
      select.add(
        new Option(
          k ? labels[k] : 'すべての迷い',
          k
        )
      );
    }
  
    search.placeholder = '大学名・会社名・職種';
  
    search.setAttribute(
      'aria-label',
      '大学名・会社名・職種。スペースで複数指定'
    );
  
    keyword.append(search);
  
    root.querySelector(
      '.career-search-field--keyword'
    ).remove();
  
    tabs.querySelector(
      change
        ? '[data-career-view="change"]'
        : '[data-career-view="people"]'
    ).setAttribute('aria-current', 'page');
  
  
    /* ==========================================
       06. 転職の迷いから探す
    ========================================== */
  
    if (change) {
      related.replaceChildren(
        el('h2', '', 'ほかの迷いから探す'),
        id('career-dilemma-filter')
      );
  
      filters.replaceChildren(
        el('p', '', '実際に選んだ道'),
        root.querySelector(
          '.career-decision-path-filter'
        )
      );
  
      filters.removeAttribute('aria-labelledby');
  
      id('career-search-panel').hidden = true;
    }
  
    title.textContent = change ? '転職するか迷ったら' : '転職・社内異動の体験談';
  
    top.append(title, count);

    const note = id('career-overview-lead');
    note.classList.add('reading-note');

    // 通常一覧では、同じ人に複数の決断があっても目的の記事へ直接案内する。
    const featured = note.querySelector('.co-featured');
    for (const a of note.querySelectorAll('.co-featured a')) {
      const q = new URL(a.href).searchParams;
      a.addEventListener('click', e => {
        if (plain(e)) save(a);
        track('career_story_click', {
          career_id:Number(q.get('id')), decision_id:Number(q.get('decision_id')),
          list_page:page, dilemma_group:group, decision_path:'change',
          link_position:'overview_lead'
        });
      });
    }
  
    bar.append(
      change ? select : keyword,
      toggle
    );
  
    box.append(
      top,
      note,
      tabs,
      bar,
      filters
    );
  
    root.prepend(box);
  
    root.querySelector(
      '.career-overview-hero'
    ).remove();
  
    root.querySelector(
      '.career-story-section__header'
    ).replaceWith(heading);
  
    heading.className = 'co-sr';
  
    const high = income.querySelector(
      '[value="1501万円〜"]'
    );
  
    if (high) {
      high.textContent = '1,500万円以上';
    }
  
  
    /* ==========================================
       07. 絞り込みの開閉
    ========================================== */
  
    function expand(open) {
      filters.hidden = !open;
  
      toggle.setAttribute(
        'aria-expanded',
        String(open)
      );
    }
  
    expand(false);
  
    toggle.onclick = () =>
      expand(filters.hidden);
  
    box.onkeydown = e => {
      if (
        e.key === 'Escape' &&
        !filters.hidden
      ) {
        expand(false);
        toggle.focus();
      }
    };
  
  
    /* ==========================================
       08. 編集済みカード要約
  
       投稿ID・原文・経歴が一致した場合のみ使用
    ========================================== */
  
    const edits = {
      '2:13fe994d': [
        '海外駐在を目指し、\nトヨタから転職',
        [
          '背景',
          '今の部署では、この先10年は\n海外駐在の機会がなさそうだった。'
        ],
        [
          '転機',
          '上司に異動を相談したが、まずは\n今の仕事を覚えるように言われた。'
        ]
      ],
  
      '5:a8dd4449': [
        '自動車メーカーからコンサルへ',
        [
          '迷い',
          '顧客の声を聞く仕事へ。社内の企画部門に移るか、転職するか。'
        ],
        [
          '行動',
          '上司に異動を相談しながら、転職活動も進めた。'
        ]
      ],

      '3:240a23c8': [
        '日立製作所からコンサルへ',
        [
          '迷い',
          '居心地の良い職場を離れてまで、\n収入を優先していいのか。'
        ],
        [
          '判断軸',
          '収入を上げたい。これまでのIT経験も活かしたい。'
        ]
      ],
  
      '4:f7bd2f35': [
        '医療機器の開発リーダーに',
        [
          '変化',
          '技術力に加えて、チームをまとめる力も問われるようになった。'
        ],
        [
          '判断軸',
          'リモート勤務を続けられるか、尊敬できる仲間と働けるか。'
        ]
      ],
  
      '274:95a57c94': [
        '味の素で次の役割を目指す',
        [
          '迷い',
          '早く年収を上げるために転職するか、社内で次の役割を待つか。'
        ],
        [
          '判断軸',
          'ブランド全体を任される機会と、その先の昇給を重視した。'
        ]
      ]
    };
  
  
    /* ==========================================
       09. 投稿内容の変更確認
    ========================================== */
  
    // 作成時の記録と照合した投稿だけを区別する。別の決断や別人には引き継がない。
    const examples = new Map([
      ['225:262', 'tokyo_stride'], ['227:263', 'mika_canvas'],
      ['228:264', 'blueprint_days'], ['230:266', 'mellow_canvas'],
      ['231:267', 'urban_scope'], ['232:268', 'soft_window'],
      ['233:269', 'green_route'], ['234:270', 'clear_note'],
      ['235:271', 'north_signal'], ['236:272', 'bright_lens'],
      ['237:273', 'deep_stride'], ['238:274', 'calm_field']
    ]);

    function editionKey(r, d, raw) {
      const source = [
        r.id,
        d.id,
        d.decision_type,
        d.title,
        d.trigger_text,
        d.dilemma_text,
        d.priority_text,
  
        ...raw.flatMap(s => [
          s.year,
          s.stage
        ])
      ]
        .map(v =>
          String(v ?? '')
            .trim()
            .replace(/\s+/g, ' ')
        )
        .join('|');
  
      let hash = 0;
  
      for (const c of source) {
        hash = (
          Math.imul(31, hash) +
          c.codePointAt(0)
        ) >>> 0;
      }
  
      return d.id + ':' + hash.toString(16).padStart(8, '0');
    }
  
  
    /* ==========================================
       10. 大学名・会社名の表示用整形
    ========================================== */
  
    function shortName(stage) {
      const raw = clean(stage)
        .replace(/\s*(入社|入学)$/, '');
  
      return raw
        .replace(
          /^株式会社\s*|\s*株式会社$/g,
          ''
        )
        .replace(
          /大学大学院$/,
          '大院'
        )
        .replace(
          /^ベイカレント・?コンサルティング$/,
          'ベイカレント'
        ) || raw;
    }
  
  
    /* ==========================================
       11. 転職タイトルの自動生成
  
       公開された2社が本文にも登場する場合
    ========================================== */
  
    function transition(stages, d) {
      const names = stages
        .filter(s =>
          s.type === 'company' ||
          /入社$/.test(clean(s.stage))
        )
        .map(s => shortName(s.stage));
  
      const text = norm([
        d.trigger_text,
        d.dilemma_text,
        d.priority_text
      ].join(' '));
  
      if (
        names.length !== 2 ||
        names[0] === names[1] ||
        !names.every(v =>
          v &&
          !/非公開|匿名|不明/.test(v) &&
          text.includes(norm(v))
        )
      ) {
        return '';
      }
  
      return names[0] + 'から' + names[1] + 'へ';
    }
  
  
    /* ==========================================
       12. 新規・更新された投稿の文章抽出
    ========================================== */
  
    function excerpt(d, fallback, stages) {
      const title =
        clean(d.title) ||
        (
          d.decision_type === '転職'
            ? transition(stages, d)
            : ''
        );
  
      const notes = [];
  
      const used = new Set([norm(title)]);
  
      const next = value =>
        (
          clean(value)
            .match(/[^。！？\n]+[。！？]?/gu) || []
        )
          .map(clean)
          .find(s =>
            s &&
            !used.has(norm(s)) &&
            !norm(title).startsWith(norm(s))
          );
  
      for (const [label, value] of [
        ['迷い', d.dilemma_text],
        ['背景', d.trigger_text],
        ['判断軸', d.priority_text]
      ]) {
  
        if (
          label === '背景' &&
          notes.length
        ) {
          continue;
        }
  
        const line = next(value);
  
        if (line) {
          notes.push([label, line]);
  
          used.add(norm(line));
        }
      }
  
      if (
        notes.length === 1 &&
        notes[0][0] === '背景'
      ) {
        const extra = next(d.trigger_text);
  
        if (extra) {
          notes.push(['経緯', extra]);
        }
      }
  
      if (
        !title &&
        notes.length > 1 &&
        [...notes[0][1]].length <= 26
      ) {
        return [
          notes.shift()[1],
          ...notes
        ];
      }
  
      return [
        title || fallback,
        ...notes
      ];
    }
  
  
    /* ==========================================
       13. APIデータの整形
    ========================================== */
  
    function normalize(r) {
      const d = r.decision || {};
  
      const name =
        clean(
          theme ? r.username : r.name
        ) || 'Anonymous';
  
      const job = clean(r.profession);
  
      const role = [
        '不明',
        '職種未設定'
      ].includes(job)
        ? ''
        : job;
  
      const years = theme
        ? +r.age
        : +r.birthYear
          ? new Date().getFullYear() - r.birthYear
          : 0;
  
      const gen = years > 0
        ? (
            years >= 60
              ? '60代以上'
              : Math.floor(years / 10) * 10 + '代'
          )
        : '年齢非公開';
  
      // 検索・見出しは引き続き公開名だけを使用する。
      const visible = window.CareerJourney?.visible || (item =>
        !item.is_private && !item.hide_institution && !item.hide_company &&
        !item.company_is_private && (!('is_public' in item) || /^(1|true)$/i.test(item.is_public)) &&
        !/非公開|非開示/.test(clean(item.stage || item.label || item.name)));
      const source = arr(r.careerStages ?? r.career_stages)
        .filter(s => typeof s === 'object' &&
          (!change || !s.type || ['education','company'].includes(s.type)));
      const timeline = source.filter(s => visible(s) || window.CareerJourney?.maskedJob?.(s));
      const raw = source
        .filter(visible)
        .map(s => ({ ...s, stage:clean(s.stage) || clean(s.label) || clean(s.name) }))
        .filter(s => s.stage);
  
      const stages = [
        ...new Map(
          raw.map(s => [
            [
              s.year,
              s.stage
            ].join('|'),
            s
          ])
        ).values()
      ].sort(
        (a,b) =>
          (+a.year || 9999) -
          (+b.year || 9999)
      );
  
      const firms = theme
        ? stages
            .filter(s => s.type === 'company')
            .map(s => ({
              name:s.stage
            }))
        : arr(r.companies).filter(visible);
  
      const type = clean(d.decision_type);
  
      const route =
        valid(
          routes,
          d.decision_path?.key ||
          d.decision_path
        ) ||
        (
          type === '転職'
            ? 'change'
            : /^(現職継続|継続|残留|現職に残る)$/.test(type)
              ? 'stay'
              : /^(異動|社内異動|役割変更)$/.test(type)
                ? 'internal'
                : 'other'
        );
  
      const primary =
        d.primary_dilemma_group?.key;
  
      const tags = new Set([
        primary,
        ...arr(d.dilemma_groups)
          .map(g => g.key)
      ]);
  
  
      /* 体験談・経歴・プロフィールの分類 */
  
      const rank = [
        d.title,
        d.dilemma_text,
        d.trigger_text,
        d.priority_text
      ].some(clean)
        ? 0
        : timeline.length
          ? 1
          : 2;
  
      const key = rank ? '' : editionKey(r, d, raw);
      const edit = edits[key];
      const pair = r.id + ':' + d.id;
      const example = !rank && examples.get(pair) === name;
      const member =
        (pair === '17:3' && name === 'aomori_garlic' && key === '3:240a23c8') ||
        (pair === '25:5' && name === 'BcCC' && key === '5:a8dd4449');

      // 「恵まれた人間関係を手放すか」も含める。主分類・並び順の元データは変更しない。
      if (change && /職場の居心地|一緒に働く人/.test(
        [d.title, d.dilemma_text, d.priority_text, d.trigger_text].map(clean).join(' ')
      )) {
        tags.add('relationship');
      }
  
      const badge = route === 'stay'
        ? '残った'
        : routes[route] ||
          (
            ['その他','なし'].includes(type)
              ? ''
              : type
          );
  
      const fallback =
        (role || name) +
        'の' +
        (
          badge
            ? badge + '体験'
            : 'キャリア'
        );
  
      const story = rank
        ? null
        : edit || excerpt(d, fallback, stages);
  
      const kind = norm([
        r.career_type,
        job
      ].join(' '));
  
  
      /* キーワード検索対象 */
  
      const text = norm([
        name,
        kind,
        type,
        d.title,
        d.trigger_text,
        d.dilemma_text,
        d.priority_text,
  
        ...firms.flatMap(c => [
          c.name,
          c.industry
        ]),
  
        ...stages.map(s => s.stage),
  
        ...(story || []).flat()
  
      ].join(' ').replace(/\n/g, ''));
  
      return {
        id:r.id,
        did:d.id,
        name,
  
        meta:[
          gen,
          role
        ].filter(Boolean).join('・'),
  
        years,
        timeline,
        firms,
        route,
        primary,
        tags,
        rank,
        member,
        example,
        edit,
        story,
        badge,
        kind,
        text,
  
        salary:pay(
          arr(r.income)[0]?.income
        )
      };
    }
  
  
    /* ==========================================
       14. 経歴タイムライン
    ========================================== */
  
    function journey(r) {
      const terms = change ? [] : words();
      return window.CareerJourney?.render(r.timeline, {
        limit:4,
        matches:name => terms.some(term => norm(name).includes(term)),
        milestone:r.edit && +r.did === 4 ? '入社3年目　医療機器開発' : ''
      });
    }


    /* ==========================================
       15. カード生成
    ========================================== */
  
    function card(r, index) {
      const li = el(
        'li',
        'career-story-card'
      );
  
      const a = el(
        'a',
        'career-story-link'
      );
  
      const q = new URLSearchParams({
        id:r.id
      });
  
      if (
        r.story &&
        clean(r.did)
      ) {
        q.set('decision_id', r.did);
      }
  
      if (theme) {
        q.set('theme', theme);
      }
  
      a.href = 'Career_detail.html?' + q;
  
      a.dataset.careerDetailLink = 'true';
  
      const body = el(
        'article',
        r.story
          ? 'co-body'
          : 'co-body co-profile'
      );
  
      const copy = el('div', 'co-copy');
  
      const meta = el('div', 'co-meta');
  
      const initial = el(
        'b',
        '',
        [...r.name][0].toUpperCase()
      );
  
      initial.setAttribute(
        'aria-hidden',
        'true'
      );
  
      meta.append(initial);
  
      const name = el(
        'strong',
        '',
        r.name
      );
  
      const info = el(
        'span',
        '',
        r.meta
      );
  
  
      /* ========================================
         16. 体験談ありのカード
      ======================================== */
  
      if (r.story) {
        const [t, ...lines] = r.story;
  
        const head = el('div', 'co-head');
  
        head.append(
          el('h3', '', t)
        );
  
        if (r.badge) {
          head.append(
            el(
              'span',
              'co-badge ' + r.route,
              r.badge
            )
          );
        }
  
        meta.append(name, info);
        if (r.member || r.example) {
          const byline = el('span', 'co-source', r.member ? '運営メンバーの実体験' : '参考例（サンプル）');
          byline.id = 'co-source-' + index;
          meta.append(byline);
          a.setAttribute('aria-describedby', byline.id);
        }
  
        copy.append(head, meta);
  
        const notes = el('dl', 'co-notes');
  
        for (
          const [key, value] of lines.slice(0,2)
        ) {
          notes.append(
            el('dt', '', key),
            el('dd', '', value)
          );
        }
  
        if (notes.children.length) {
          copy.append(notes);
        }
  
  
      /* ========================================
         17. 経歴のみ・プロフィールのみ
      ======================================== */
  
      } else {
        const who = el('div', 'co-person');
  
        who.append(name, info);
  
        meta.append(
          who,
  
          el(
            'span',
            'co-status',
            r.rank === 1
              ? '経歴のみ'
              : 'プロフィールのみ'
          )
        );
  
        copy.append(meta);
      }
  
      body.append(copy);
  
      const line = journey(r);
      if (line) body.append(line);
  
  
      /* ========================================
         18. 詳細リンク
      ======================================== */
  
      const cta = el('div', 'co-cta');
      if (r.story) {
        const marker = el('span', 'co-recent', '直前に開いた体験談');
        marker.hidden = true;
        cta.append(marker);
      }
      cta.append(r.example ? '参考例を読む' : r.story ? '体験談を読む' : 'プロフィールを見る');

      const arrow = el('span', '', '→');
      arrow.setAttribute('aria-hidden', 'true');
      cta.append(arrow);

      // リンク一覧でも、同じ「読む」が並ばず記事を識別できるようにする。
      const label = copy.querySelector('h3') || name;
      label.id = 'co-heading-' + index;
      cta.id = 'co-action-' + index;
      a.setAttribute('aria-labelledby', label.id + ' ' + cta.id);
  
      a.append(body, cta);
  
      li.append(a);
  
      a.onclick = e => {
        if (plain(e)) {
          save(a);
        }
  
        track(
          r.story ? 'career_story_click' : 'career_profile_click',
          {
            career_id:r.id,
  
            decision_id:r.story
              ? r.did || ''
              : '',
  
            list_page:page,
            dilemma_group:group,
            decision_path:r.route
          }
        );
      };
  
      return li;
    }
  
  
    /* ==========================================
       19. URL生成
    ========================================== */
  
    function link(n, g = group, p = path) {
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
  
      return (
        'Career_overview.html' +
        (
          String(q)
            ? '?' + q
            : ''
        )
      );
    }
  
  
    /* ==========================================
       20. SEO用タイトル・description
    ========================================== */
  
    // 検索結果と画面で同じ問いを扱う。個人の情報や会員向け回答は含めない。
    const topics = {
      '': [
        '転職するか迷ったら',
        '転職するか迷ったら｜残る・異動する・転職する人の判断基準',
        '今の職場に残したいものと、次の仕事で変えたいことを一つずつ挙げてみてください。転職した人、社内異動を選んだ人、今の会社に残った人の選択を比べられます。',
        '転職せずに、今の会社で変えられることはありますか？'
      ],
      income: [
        '年収のために転職するか',
        '年収を上げるために転職するか｜給料と人間関係で迷ったとき',
        '収入を上げたい。でも一緒に働く人には恵まれている。今の会社で昇給を待つ場合と転職する場合で、何を得て何を手放すか。実際の迷いと判断軸を読めます。',
        '今の会社で希望の年収に届くのは、いつですか？'
      ],
      relationship: [
        '人間関係と転職の迷い',
        '人間関係がいい職場を辞めるか迷うとき｜転職と残留の判断軸',
        '人間関係はいいのに、今の職場を辞めたい。収入や仕事内容を変えるために、信頼できる上司や同僚と離れるか。職場の人間関係が選択にどう影響したかを読めます。',
        '今の上司や同僚と離れても、変えたいことは何ですか？'
      ],
      growth: [
        '社内異動か、転職か',
        '成長するなら社内異動か転職か｜やりたい仕事に近づくための選択',
        '社内公募や上司への異動相談と、社外への転職。次にどんな仕事を任されたいか、今の会社で実現できるか。成長の機会を求めた人の迷いと行動を比べられます。',
        '次に任されたい仕事は、社内のどの部署ならできますか？'
      ],
      workstyle: [
        '働き方を変えるには',
        '働き方で転職するか迷うときに｜時間と場所の選び方',
        '仕事内容への満足と、時間・場所・生活との両立。転職や異動を考えた人が、働き方の何を重視したかを探せます。',
        '勤務時間と働く場所、どちらを変えると生活が楽になりますか？'
      ],
      role: [
        '仕事内容を変えたいとき',
        '仕事内容を変えたいとき｜転職と社内異動の迷い',
        '専門性を深めるか、新しい役割を担うか。転職と社内異動などを比べた人が仕事内容の何を重視したかを探せます。',
        '今の仕事のうち、次の職場でも続けたいのはどの部分ですか？'
      ],
      stability: [
        '会社の将来が不安なとき',
        '会社の安定と将来性で迷うときに｜転職と残留の判断軸',
        '今の会社に残るか、新しい環境へ進むか。将来に不安を感じた人がどんな経験やスキルを重視したかを探せます。',
        '今の部署がなくなっても、ほかの職場で活かせる経験は何ですか？'
      ]
    };

    /* ==========================================
       21. URL・SEO情報の同期
    ========================================== */
  
    function sync(total, push) {
      const n = local()
        ? 1
        : page;
  
      const u = new URL(location.href);
  
      const canonical = new URL(
        link(n),
        'https://www.imnormal.jp/'
      );
  
      for (
        const k of [
          'page',
          'dilemma',
          'choice'
        ]
      ) {
        const v = canonical.searchParams.get(k);
  
        if (v) {
          u.searchParams.set(k, v);
        } else {
          u.searchParams.delete(k);
        }
      }
  
      if (u.href !== location.href) {
        history[
          push
            ? 'pushState'
            : 'replaceState'
        ]({}, '', u);
      }
  
      const topic = topics[group] || topics[''];
      if (featured) featured.hidden = !!theme || !!local() || n > 1 || !total;
      if (change) {
        title.textContent = topic[0];
        note.textContent = topic[3] + ' 迷いと判断軸は登録なしで読めます。';
      }

      const t = change ? topic[1] : base.replace(/ - Career GPS$/, '');

      document.title =
        t +
        (
          n > 1
            ? '（' + n + 'ページ目）'
            : ''
        ) +
        ' - Career GPS';
  
      const summary =
        (
          n > 1
            ? '体験談一覧の' + n + 'ページ目。'
            : ''
        ) +
        (change ? topic[2] : desc);

      /* canonical設定 */
  
      const c =
        document.querySelector(
          'link[rel="canonical"]'
        ) ||
        el('link');
  
      c.rel = 'canonical';
  
      c.href = canonical.href;
  
      if (!c.isConnected) {
        document.head.append(c);
      }
  
  
      /* インデックス制御 */
  
      const hide =
        path ||
        local() ||
        [
          'role',
          'workstyle',
          'stability'
        ].includes(group) ||
        !total;
  
      const meta = {
        description:summary,
  
        robots:hide
          ? 'noindex,follow'
          : 'index,follow',
  
        'og:title':document.title,
        'og:description':summary,
        'og:url':c.href
      };
  
      for (
        const [k,v] of Object.entries(meta)
      ) {
        const attr = k.startsWith('og:')
          ? 'property'
          : 'name';
  
        const m =
          document.querySelector(
            'meta[' + attr + '="' + k + '"]'
          ) ||
          el('meta');
  
        m.setAttribute(attr, k);
  
        m.content = v;
  
        if (!m.isConnected) {
          document.head.append(m);
        }
      }
    }
  
  
    /* ==========================================
       22. 一覧先頭への移動
    ========================================== */
  
    function goTop() {
      heading.focus({
        preventScroll:true
      });
  
      list.parentElement.scrollIntoView({
        block:'start',
        behavior:'instant'
      });
    }
  
  
    /* ==========================================
       23. ページネーション
    ========================================== */
  
    function paginate(length) {
      pager.replaceChildren();
  
      const total = Math.ceil(length / size);
  
      pager.setAttribute(
        'aria-label',
  
        total
          ? '体験談一覧のページ ' + page + ' / ' + total
          : '体験談一覧のページ'
      );
  
      if (total <= 1) return;
  
      function item(n, label) {
        const off = n < 1 || n > total;
  
        const e = el(
          n === page
            ? 'span'
            : off || local()
              ? 'button'
              : 'a',
  
          label ? 'co-step' : '',
  
          label || n
        );
  
        if (n === page) {
          e.setAttribute(
            'aria-current',
            'page'
          );
  
        } else if (off) {
          e.disabled = true;
  
        } else if (local()) {
          e.onclick = () => {
            render(n);
            goTop();
          };
  
        } else {
          e.href =
            link(n) +
            '#career-story-section-title';
  
          if (label) {
            e.rel = n < page
              ? 'prev'
              : 'next';
          }
        }
  
        return e;
      }
  
      const nav = el('div', 'co-nav');
  
      nav.append(
        item(page - 1, '前へ')
      );
  
      const start = Math.max(
        1,
        Math.min(
          page - 2,
          total - 4
        )
      );
  
      for (
        let i = start;
        i <= Math.min(start + 4, total);
        i++
      ) {
        nav.append(item(i));
      }
  
      nav.append(
        item(page + 1, '次へ')
      );
  
      pager.append(nav);
    }
  
  
    /* ==========================================
       24. ボタンの選択状態
    ========================================== */
  
    function mark(e, on) {
      e.classList.toggle('active', on);
  
      e.setAttribute(
        'aria-pressed',
        String(on)
      );
    }
  
  
    /* ==========================================
       25. 絞り込み条件・件数更新
    ========================================== */
  
    function updateFilters() {
      const n = [
        industry.value,
        age.value,
        income.value,
        chip
      ].filter(Boolean).length;
  
      toggle.textContent = change
        ? routes[path] || '絞り込み'
        : '絞り込み' +
          (
            n ? ' ' + n : ''
          );
  
      for (const b of chips) {
        mark(
          b,
          b.dataset.theme === chip
        );
      }
  
      if (!change) return;
  
  
      /* 転職の迷い別件数 */
  
      for (const a of groups) {
        const k = a.dataset.dilemmaGroup;
  
        const num = rows.filter(r =>
          (
            !path ||
            r.route === path
          ) &&
          (
            !k ||
            r.tags.has(k)
          )
        ).length;
  
        a.href = link(1, k);
  
        a.hidden = !num || k === group;
        a.lastElementChild.textContent = num;
  
        const option = [
          ...select.options
        ].find(o => o.value === k);
  
        option.text =
          (
            k ? labels[k] : 'すべての迷い'
          ) +
          '（' + num + '）';
  
        a.classList.toggle(
          'active',
          k === group
        );
      }
  
      select.value = group;
      related.hidden = groups.every(a => a.hidden);
  
  
      /* 実際に選んだ道の件数 */
  
      for (const b of paths) {
        const k = b.dataset.decisionPath;
  
        mark(b, k === path);
  
        b.lastElementChild.textContent =
          rows.filter(r =>
            (
              !group ||
              r.tags.has(group)
            ) &&
            (
              !k ||
              r.route === k
            )
          ).length;
      }
    }
  
  
    /* ==========================================
       26. 検索・絞り込み・一覧描画
    ========================================== */
  
    // 通常の検索と0件時の候補件数に同じ条件を使う。
    function currentFilters() {
      if (change) {
        return [
          path && {
            label:'「' + routes[path] + '」',
            test:r => r.route === path,
            clear:() => { path = ''; }
          },
          group && {
            label:'「' + labels[group] + '」',
            test:r => r.tags.has(group),
            clear:() => { group = ''; }
          }
        ].filter(Boolean);
      }

      const y = +age.value;
      const terms = words();
      return [
        y && {
          label:'「' + age.selectedOptions[0].text + '」',
          test:r => r.years >= y && (y === 50 || r.years < y + 10),
          clear:() => { age.value = ''; }
        },
        income.value && {
          label:'「' + income.selectedOptions[0].text + '」',
          test:r => pay(income.value) === r.salary,
          clear:() => { income.value = ''; }
        },
        industry.value && {
          label:'業界',
          test:r => r.firms.some(c => c.industry === industry.value),
          clear:() => { industry.value = ''; }
        },
        chip && {
          label:'テーマ',
          test:r => chip === '転職'
            ? Boolean(r.story) && ['change', 'internal'].includes(r.route)
            : r.kind.includes(norm(chip)),
          clear:() => { chip = ''; }
        },
        terms.length && {
          label:'キーワード',
          test:r => terms.every(w => r.text.includes(w)),
          clear:() => { search.value = ''; }
        }
      ].filter(Boolean);
    }

    const results = conditions =>
      rows.filter(r => conditions.every(c => c.test(r)));

    function suggest(conditions) {
      alternatives.replaceChildren();
      alternatives.hidden = false;
      message.textContent = '条件に合う結果がありません';

      if (!rows.length) {
        message.textContent = '現在、表示できる体験談がありません';
        help.textContent = '';
        const link = el('a', '', theme ? '一覧から探す' : 'ホームに戻る');
        link.href = theme ? 'Career_overview.html' : '/';
        alternatives.append(link);
        return;
      }

      const offer = (label, total, clear) => {
        const button = el('button', '', label);
        button.append(el('span', '', total + '件'));
        button.setAttribute('aria-controls', 'career-list');
        button.onclick = () => {
          clear();
          render(1, change);
          heading.focus({ preventScroll:true });
          box.scrollIntoView({ block:'start', behavior:'instant' });
        };
        alternatives.append(button);
      };

      for (const item of conditions) {
        const total = results(conditions.filter(c => c !== item)).length;
        if (total) offer(item.label + 'を外す', total, item.clear);
      }

      if (alternatives.childElementCount) {
        help.textContent = conditions.length > 1
          ? '条件をひとつ外して探せます。'
          : '';
      } else {
        help.textContent = '条件をひとつ外しても見つかりませんでした。';
        offer('条件をすべて外す', rows.length, () => {
          conditions.forEach(item => item.clear());
        });
      }
    }

    function render(n = 1, push = false) {
      if (!ready) return;

      const conditions = currentFilters();
      const hits = results(conditions);

      /* 体験談あり → 経歴のみ → プロフィールのみ */
  
      if (!theme) {
        hits.sort(
          (a,b) => a.rank - b.rank
        );
      }
  
  
      /* 選択された迷いと直接一致する投稿を優先 */
  
      if (group) {
        hits.sort(
          (a,b) =>
            +(b.primary === group) -
            +(a.primary === group)
        );
      }
  
  
      // 該当する実体験をページ分割前に優先。ほかの投稿同士の順序は保つ。
      if (change) {
        hits.sort((a, b) => Number(b.member) - Number(a.member));
      }

      /* ページ番号補正 */
  
      page = Math.max(
        1,
        Math.min(
          n,
          Math.ceil(hits.length / size)
        )
      );
  
      updateFilters();
  
      const start = (page - 1) * size;
  
      count.textContent =
        '全' + hits.length + '件';
  
      heading.textContent =
        'キャリアの体験談一覧 ' +
        (
          hits.length
            ? (start + 1) +
              '〜' +
              Math.min(
                start + size,
                hits.length
              ) +
              '件'
            : '0件'
        );
  
  
      /* カード一覧 */
  
      list.replaceChildren(
        ...hits
          .slice(start, start + size)
          .map(card)
      );
  
  
      /* 0件表示 */
  
      empty.hidden = !!hits.length;
  
      if (hits.length) {
        alternatives.replaceChildren();
        alternatives.hidden = true;
      } else {
        suggest(conditions);
      }
  
      paginate(hits.length);
  
      sync(hits.length, push);
    }
  
  
    /* ==========================================
       27. 詳細遷移時の一覧状態保存
    ========================================== */
  
    function save(a) {
      const s = {
        theme,
        group,
        path,
        chip,
        page,
  
        values:fields.map(f => f.value),
  
        y:scrollY,
  
        open:!filters.hidden,
  
        detail:a.href,
  
        time:Date.now()
      };
  
      try {
        history.replaceState(
          {
            ...history.state,
            overview:s
          },
          ''
        );
      } catch {}
  
      try {
        sessionStorage.setItem(
          storage,
          JSON.stringify(s)
        );
      } catch {}
    }
  
  
    /* ==========================================
       28. 詳細画面からの復帰判定
    ========================================== */
  
    function previous() {
      let s;
  
      try {
        s = JSON.parse(
          sessionStorage.getItem(storage)
        );
  
        sessionStorage.removeItem(storage);
  
      } catch {}
  
      if (
        performance
          .getEntriesByType('navigation')[0]
          ?.type === 'back_forward'
      ) {
        return history.state?.overview;
      }
  
      if (
        s &&
        s.theme === theme &&
        Date.now() - s.time < 1800000 &&
        document.referrer === s.detail &&
        ![
          'page',
          'choice',
          'dilemma'
        ].some(k => params().has(k))
      ) {
        return s;
      }
    }
  
    const saved = previous();

    // 新しい履歴を作らず、直前に開いたカードにだけ目印を付ける。
    function markReturn(state) {
      const recent = state?.theme === theme && Date.now() - state.time < 1800000;
      for (const link of list.querySelectorAll('.career-story-link')) {
        const current = recent && link.href === state.detail;
        link.classList.toggle('co-returned', !!current);
        const marker = link.querySelector('.co-recent');
        if (marker) marker.hidden = !current;
        if (current) link.focus({ preventScroll:true });
      }
    }

    window.addEventListener('pageshow', event => {
      if (event.persisted) markReturn(history.state?.overview);
    });
  
  
    /* ==========================================
       29. URL・検索条件・スクロール位置の復元
    ========================================== */
  
    function read(s) {
      const q = params();
  
      group = change
        ? valid(
            labels,
            s?.group ?? q.get('dilemma')
          )
        : '';
  
      path = change
        ? valid(
            routes,
            s?.path ?? q.get('choice')
          )
        : '';
  
      if (
        s &&
        s.theme === theme &&
        Array.isArray(s.values)
      ) {
        fields.forEach((f,i) => {
          f.value = s.values[i] || '';
  
          if (f.selectedIndex < 0) {
            f.value = '';
          }
        });
  
        chip = s.chip || '';
  
        expand(s.open);
      }
  
      const n = Number(
        s?.page ?? q.get('page')
      );
  
      render(
        Number.isSafeInteger(n) && n > 0
          ? n
          : 1
      );
  
      if (s) {
        markReturn(s);
        window.scrollTo({
          top:s.y,
          behavior:'instant'
        });
  
      } else if (
        location.hash === '#career-story-section-title'
      ) {
        goTop();
      }
    }
  
  
    /* ==========================================
       30. キーワード検索
    ========================================== */
  
    search.oninput = () => render();
  
    search.onkeydown = e => {
      if (
        e.key === 'Enter' &&
        !e.isComposing &&
        ready
      ) {
        search.blur();
  
        goTop();
      }
    };
  
  
    /* ==========================================
       31. 業界・年代・年収の絞り込み
    ========================================== */
  
    for (const f of [
      industry,
      age,
      income
    ]) {
      f.onchange = () => render();
    }
  
  
    /* ==========================================
       32. テーマ選択
    ========================================== */
  
    for (const b of chips) {
      b.onclick = () => {
        chip = b.dataset.theme;
  
        render();
      };
    }
  
  
    /* ==========================================
       33. 条件リセット
    ========================================== */
  
    id('reset-career-filter').onclick = () => {
      fields.forEach(f => f.value = '');
  
      chip = '';
  
      render();
    };
  
  
    /* ==========================================
       34. 転職の迷い選択
    ========================================== */
  
    select.onchange = () => {
      group = select.value;
  
      track(
        'career_overview_dilemma_filter',
        {
          dilemma_group:group || 'all'
        }
      );
  
      render(1, true);
    };
  
    if (change) {
      for (const a of groups) {
        a.onclick = e => {
          if (!plain(e)) return;
  
          e.preventDefault();
  
          select.value =
            a.dataset.dilemmaGroup;
  
          select.onchange();
  
          window.scrollTo({
            top:0,
            behavior:'instant'
          });
        };
      }
    }
  
  
    /* ==========================================
       35. 実際に選んだ道の選択
    ========================================== */
  
    for (const b of paths) {
      b.onclick = () => {
        path = b.dataset.decisionPath;
  
        track(
          'career_overview_choice_filter',
          {
            decision_path:path || 'all'
          }
        );
  
        render(1, true);
      };
    }
  
  
    /* ==========================================
       36. 新規登録ボタンの計測
    ========================================== */
  
    for (
      const a of document.querySelectorAll(
        '.header-register-btn,.career-overview-cta__button'
      )
    ) {
      a.addEventListener(
        'click',
        () => track(
          'career_overview_register_click',
          {
            placement:a.closest('header')
              ? 'header'
              : 'after_list',
  
            list_page:page
          }
        )
      );
    }
  
  
    /* ==========================================
       37. ブラウザバック
    ========================================== */
  
    window.addEventListener(
      'popstate',
      () => {
        if (change && ready) {
          read(history.state?.overview);
        }
      }
    );
  
  
    /* ==========================================
       38. APIからキャリア一覧を取得
    ========================================== */
  
    async function load() {
      ready = false;
  
      retry.hidden = empty.hidden = alternatives.hidden = note.hidden = true;
      if (change) related.hidden = true;
  
      select.disabled = true;
  
      list.setAttribute(
        'aria-busy',
        'true'
      );
  
      count.textContent = '読み込み中…';
  
      pager.replaceChildren();
  
      try {
        const q = new URLSearchParams({
          theme,
          view:'overview',
          limit:'300'
        });
  
        const res = await fetch(
          theme
            ? '/career-stories-by-theme/?' + q
            : '/career-overview/',
          {
            credentials:'include',
  
            headers:{
              Accept:'application/json'
            }
          }
        );
  
        if (!res.ok) {
          throw Error(
            'HTTP ' + res.status
          );
        }
  
        const data = await res.json();
  
        const raw = theme
          ? data?.stories
          : data?.careers;
  
        if (!Array.isArray(raw)) {
          throw Error(
            '一覧の形式が不正です'
          );
        }
  
        rows = raw
          .filter(r => clean(r?.id))
          .map(normalize);
  
        if (
          raw.length &&
          !rows.length
        ) {
          throw Error('IDがありません');
        }
  
  
        /* その他テーマ別画面 */
  
        if (theme && !change) {
          base = clean(
            data.theme_title
          ) || base;
  
          desc = clean(
            data.theme_description
          ) || desc;
  
          if (clean(data.theme_title)) {
            title.textContent = base;
          }
        }
  
  
        /* 業界の選択肢生成 */
  
        const industries = new Set(
          rows.flatMap(r =>
            r.firms.map(c => c.industry)
          )
        );
  
        const old = industry.value;
  
        industry.length = 1;
  
        for (
          const v of [...industries]
            .filter(x =>
              x &&
              x !== '不明'
            )
            .sort(
              (a,b) =>
                a.localeCompare(b,'ja')
            )
        ) {
          industry.add(
            new Option(v,v)
          );
        }
  
        industry.value = old;
  
  
        /* 初期描画・状態復元 */
  
        note.hidden = !rows.some(r => r.story);
        ready = true;
  
        read(saved);
  
      } catch (err) {
        ready = false;
  
        console.error(err);
  
        list.replaceChildren();
  
        message.textContent =
          '体験談を読み込めませんでした';
  
        help.textContent =
          '時間をおいてもう一度お試しください。';
  
        count.textContent = '';
  
        empty.hidden = retry.hidden = false;
  
      } finally {
        select.disabled = !ready;
  
        list.setAttribute(
          'aria-busy',
          'false'
        );
      }
    }
  
  
    /* ==========================================
       39. 再取得・初期読み込み
    ========================================== */
  
    retry.onclick = load;
  
    load();
  });
