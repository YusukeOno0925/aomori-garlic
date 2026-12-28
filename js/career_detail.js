document.addEventListener('DOMContentLoaded', async () => {
    'use strict';
  
  
    // ============================================================
    // 1. COMMON
    // ============================================================
  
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
      text(v).replace(
        /[&<>"']/g,
        ch =>
          ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
          })[ch]
      );
  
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
  
  
    // ============================================================
    // 2. URL / STATE
    // ============================================================
  
    const q = new URLSearchParams(location.search);
  
    const id = q.get('id');
    const wanted = q.get('decision_id');
  
    const requestedTheme =
      text(q.get('theme')).toLowerCase();
  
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
  
    // 再開位置のみを引き継ぐ。閲覧可否は会員APIの応答で判定する。
    const requestedAnswer = wanted ? window.CareerReturn?.requestedAnswer || '' : '';
    const resumePath = resume === 'login' && q.getAll('via').length === 1 &&
      q.get('via') === 'registered' ? 'register_then_login' : resume;
    const memberFields = [
      'final_reason',
      'result_text',
      'unexpected_result',
      'learning_text',
      'same_choice_answer',
      'same_choice_reason',
      'advice_text'
    ];
  
  
    // ============================================================
    // 3. LOGIN STATUS
    // ============================================================
  
    // 2人の比較はこの組み合わせに限定。URLから別の取得先は組み立てない。
    async function compareConsulting() {
      const route = window.CareerReturn;
      const root = one('main.career-detail-page');
      const questions = [
        ['unexpected_result', '転職後に想定外だったことは？'],
        ['result_text', '転職して、実際どうなった？'],
        ['same_choice_answer', '今なら、同じ選択をする？']
      ];
      const people = [
        { uid: 25, did: 5, name: 'BcCC', before: '自動車メーカー', heading: '何をつくるか決める側に移りたい' },
        { uid: 17, did: 3, name: 'aomori_garlic', before: '日立製作所', heading: '収入を上げたい' }
      ];
      function element(tag, cls, value) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (value) n.textContent = value;
        return n;
      }
      function link(label, href, cls) {
        const a = element('a', cls, label);
        a.href = href;
        return a;
      }
      const back = link('体験談一覧に戻る', '/Career_overview.html?theme=change', 'pair-back');
      const href = p => '/Career_detail.html?id=' + p.uid + '&decision_id=' + p.did;
      const view = member ? 'member' : 'guest';
      // 回答の存在はゲスト向けフラグだけで確認。会員用の本文は認証済みの応答に限定。
      function readPerson(p, body) {
        if (!visible(body) || body.view_scope !== view ||
            String(body.user_id) !== String(p.uid) || body.name !== p.name ||
            yes(body.hide_company) || yes(body.is_sample) || yes(body.is_dummy)) return null;
        const matches = list(body.career_decisions).filter(d => String(d.id) === String(p.did));
        const d = matches[0];
        if (matches.length !== 1 || !visible(d) || yes(d.hide_company) ||
            yes(d.company_is_private) || yes(d.is_sample) || yes(d.is_dummy) ||
            d.decision_type !== '転職' || !publicText(d.title).includes('コンサル') ||
            !publicText(d.company_name).includes(p.before)) return null;
        const dilemma = publicText(d.dilemma_text);
        const priority = publicText(d.priority_text);
        if (!dilemma || !priority) return null;
        const first = s => cut(s.match(/^.*?[。！？]/u)?.[0] || s, 108);
        const values = new Map();
        const listed = listKeys => Array.isArray(d.available_sections) && listKeys.every(k=>d.available_sections.includes(k));
        for (const [key] of questions) {
          if (member) {
            if (text(d[key])) {
              const answer = [text(d[key])];
              if (key === 'same_choice_answer' && text(d.same_choice_reason)) answer.push(text(d.same_choice_reason));
              values.set(key, answer);
            }
          } else if (listed([key])) values.set(key, null);
        }
        return { ...p, dilemma: first(dilemma), priority: first(priority), values };
      }
      function unavailable() {
        head('読み比べ｜Imnormal', '');
        const block = element('section','pair-off');
        block.append(element('h1','','今は2人の体験談を並べて表示できません'),
          element('p','','それぞれの体験談で、現在公開されている内容を確認できます。'),
          link('1人目の体験談',href(people[0])),link('2人目の体験談',href(people[1])), back);
        root.replaceChildren(block);
        track('career_compare_unavailable');
      }
      const first = readPerson(people[0],data);
      if (!first || !route?.pair) return unavailable();
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), 7500);
      let other;
      try {
        const response = await fetch('/career-detail/17' + (member ? '/member' : ''), {
          headers, cache:'no-store', credentials:member ? 'include' : 'omit', signal:stop.signal
        });
        if (response.ok) other = readPerson(people[1],await response.json());
      } catch { /* 片方だけで比較を表示しない */ }
      finally { clearTimeout(timer); }
      if (!other) return unavailable();
      const cards = [first,other];
      const choices = questions.filter(([k])=>cards.every(person=>person.values.has(k)));
      const title = 'コンサル転職を選んだ2人の迷いとその後';
      head(title + '｜Imnormal', '自動車メーカーと日立製作所で働いていた2人が何に迷い、何を優先したのか。');
      const main = element('article','pair-reader');
      const tag = element('p','pair-kicker','Imnormal 運営メンバーの体験談');
      const heading = element('h1','','同じコンサル転職。何を優先した？');
      const intro = element('p','pair-lead','今の会社で別の仕事に移るか、働きやすい職場を離れるか。2人が迷った理由を比べてみてください。');
      main.append(tag,heading,intro);
      const bios = element('div','pair-cols');
      for (const p of cards) {
        const col = element('section','pair-bio');
        col.append(element('p','pair-owner',p.before + '　' + p.name + ' さん'),
          element('h2','',p.heading),
          element('h3','','迷っていたこと'), element('p','',p.dilemma),
          element('h3','','大切にしたこと'),element('p','',p.priority),
          link('この人の体験談を読む',href(p),'pair-deep'));
        bios.append(col);
      }
      main.append(bios);
      root.classList.add('pair-page');
      root.replaceChildren(back,main);
      window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
      // 比較は単独の体験談の表示や閲覧数に加算しない。
      track('career_compare_view', { common_questions:choices.length });
      const box = element('section','pair-box');
      main.append(box);
      const boxTitle = element('h2','',member?'転職したあとの、2人の答え':'転職を選んだ、その後は？');
      box.append(boxTitle);
      if (!choices.length) {
        box.append(element('p','','今は2人に共通する回答がありません。それぞれの体験談をご覧ください。'));
        track('career_compare_no_answer');
        return;
      }
      const wasMissing = q.has('answer') && !choices.some(([key])=>key===requestedAnswer);
      const selected = choices.find(([key])=>key===requestedAnswer) || choices[0];
      if (wasMissing) {
        box.append(element('p','pair-notice','指定の質問は現在比較できません。ほかの質問を表示しています。'));
        track('career_compare_question_missing');
      }
      const buttons = element('div','pair-buttons');
      buttons.setAttribute('role','group');
      buttons.setAttribute('aria-label','読み比べる質問');
      const output=element('div','');
      output.id='pair-answers';
      box.append(buttons,output);
      let cta,login;
      if (!member) {
        const actions=element('div','pair-actions');
        cta=link('無料登録して2人の答えを読む','Register.html','pair-signup');
        cta.id='pair-register';
        login=link('登録済みの方はログイン','Login.html','pair-login');
        login.id='pair-login';
        actions.append(cta,login);
        box.append(element('p','pair-terms','選んだ質問の回答は無料会員限定です。職歴の入力や投稿は不要です。'),actions);
      }
      const base = new URL(location.href);
      for (const key of ['resume','via','answer']) base.searchParams.delete(key);
      const setQuestion = ([key,label],manual=false) => {
        for (const b of buttons.children) b.setAttribute('aria-pressed',String(b.dataset.pairKey===key));
        if (manual || q.has('answer')) base.searchParams.set('answer',key);
        history.replaceState(history.state,'',base.pathname+base.search+base.hash);
        if (manual) track('career_compare_select',{answer_key:key});
        if (member) {
          const list = element('div','pair-cols');
          for (const p of cards) {
            const section=element('section','pair-response');
            section.append(element('h3','',p.name+' さん'));
            for (const v of p.values.get(key)) section.append(element('p','',v));
            section.append(link('体験談を最初から読む',href(p),'pair-deep'));
            list.append(section);
          }
          output.replaceChildren(element('h3','pair-question',label),list);
          output.dataset.answer=key;
        } else {
          route.prepare({id,decision_id:wanted,theme,title,label,answer:key,name:''});
          cta.href=route.authURL('register');
          login.href=route.authURL('login');
          const register=one('header .header-register-btn');
          if (register) register.href=cta.href;
          const inLink=one('#login-button');
          if (inLink) inLink.href=login.href;
        }
      };
      for (const pair of choices) {
        const b=element('button','',pair[1]);
        b.type='button';
        b.dataset.pairKey=pair[0];
        b.addEventListener('click',()=>{ if(b.getAttribute('aria-pressed')!=='true') setQuestion(pair,true); });
        buttons.append(b);
      }
      setQuestion(selected);
      if (!member) {
        document.addEventListener('click',e=>{
          const a=e.target.closest('a[href*="Register.html"]');
          if (a) track('signup_cta_click',{cta_location:a===cta?'comparison':'comparison_header',answer_key:route.context().answer});
        });
        if (resume) box.prepend(element('p','pair-notice','ログイン状態を確認できません。登録済みの場合はログインしてください。'));
      }
      if (resume || (!wasMissing && requestedAnswer)) {
        box.tabIndex=-1;
        requestAnimationFrame(()=>{box.scrollIntoView({block:'start',behavior:'instant'});box.focus({preventScroll:true});});
      }
      if (window.IntersectionObserver) {
        const observe=(node,event,params)=>{
          const o=new IntersectionObserver(entries=>{
            if (entries.some(e=>e.isIntersecting)) {o.disconnect();track(event,params());}
          },{threshold:0.01});
          o.observe(node);
        };
        if (!member) observe(cta,'career_compare_cta_view',()=>({answer_key:route.context().answer}));
        else observe(output,'career_compare_answers_view',()=>({answer_key:output.dataset.answer}));
        if (member && resume && !wasMissing) {
          observe(output,'career_story_resume',()=>({resume_path:resumePath,resume_source:resume,
            answer_key:output.dataset.answer,section:'pair-answers'}));
        }
      }
    }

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
  
  
    // ============================================================
    // 4. GA4
    // ============================================================
  
    function track(event, extra = {}) {
      try {
        window.gtag?.('event', event, {
          page_type: 'career_detail',
          ...(window.CareerReturn?.pair ? { reading_mode: 'comparison' } : {}),
          career_id: id,
          decision_id: story?.id || '',
          theme,
  
          login_status: member
            ? 'logged_in'
            : 'guest',
  
          ...extra
        });
  
      } catch {}
    }
  
  
    // ============================================================
    // 5. ERROR
    // ============================================================
  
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
  
  
    // ============================================================
    // 6. VALIDATION
    // ============================================================
  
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
  
  
    // ============================================================
    // 7. LOAD DATA
    // ============================================================
  
    try {
      member = await loggedIn();
  
      const loadStory = scope =>
        fetch(
          '/career-detail/' +
          id +
          (scope ? '/member' : ''),
          {
            headers,
            cache: 'no-store',
            credentials: scope
              ? 'include'
              : 'omit'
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
        (owner != null && String(owner) !== id)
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
  
  
      // ----------------------------------------------------------
      // 未ログインの場合の会員限定項目
      // ----------------------------------------------------------
  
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
  
  
      // ----------------------------------------------------------
      // 非公開情報
      // ----------------------------------------------------------
  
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
          (a, b) =>
            start(a) - start(b) ||
            Number(a.id) - Number(b.id)
        );
  
      stories = allStories
        .filter(x => visible(x) && valid(x.id))
        .sort(
          (a, b) =>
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
  
  
      // ----------------------------------------------------------
      // 表示対象の体験談
      // ----------------------------------------------------------
  
      story = wanted
        ? stories.find(d => String(d.id) === wanted)
        : stories[0];
  
      if (wanted && !story) {
        return fail(
          '指定された体験談が見つかりません。'
        );
      }
  
  
      // ----------------------------------------------------------
      // 最新職歴
      // ----------------------------------------------------------
  
      latest =
        jobs
          .filter(x =>
            current(
              x.work_end_period,
              x.endYear
            )
          )
          .at(-1) ||
        jobs.at(-1);
  
      const records = jobs.flatMap(metrics);
  
      points = records
        .filter(x => x.salary || x.level)
        .sort((a, b) => a.time - b.time);
  
      const activeJobs = allJobs.filter(j =>
        current(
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
  
  
      // ----------------------------------------------------------
      // 戻るリンク
      // ----------------------------------------------------------
  
      const back =
        'Career_overview.html' +
        (
          theme
            ? '?theme=' + encodeURIComponent(theme)
            : ''
        );
  
      el('detail-back-link').href = back;
      el('next-story-link').href = back;
  
  
      // ----------------------------------------------------------
      // 描画
      // ----------------------------------------------------------
  
      if (window.CareerReturn?.pair) {
        await compareConsulting();
        return;
      }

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
      if (story && ((id === '25' && String(story.id) === '5') || (id === '17' && String(story.id) === '3'))) {
        const compare = document.createElement('a');
        compare.className = 'pair-invite';
        compare.href = '/Career_detail.html?id=25&decision_id=5&compare=consult';
        compare.textContent = 'コンサルへ転職した2人の迷いと、その後を比べる';
        compare.addEventListener('click', () => track('career_compare_open', { entry_point: 'detail' }));
        el('turning-list').after(compare);
      }
      if (id === '225' && data.name === 'tokyo_stride') {
        const badge = document.createElement('p');
        badge.className = 'pair-sample';
        badge.textContent = 'サンプル事例（架空の人物）';
        el('decision-hero').before(badge);
      }
  
  
      // ----------------------------------------------------------
      // ブラウザの戻る操作
      // ----------------------------------------------------------
  
      window.addEventListener(
        'pageshow',
        event => {
          if (event.persisted) {
            location.reload();
          }
        }
      );
  
  
      // ----------------------------------------------------------
      // 閲覧計測
      // ----------------------------------------------------------
  
      if (story || jobs.length) {
        fetch(
          '/increment-profile-view/' + id,
          {
            method: 'POST',
            headers,
            keepalive: true
          }
        ).catch(console.warn);
  
        track(story ? 'career_story_view' : 'career_profile_view', {
          reading_mode: resume ? 'resume' : 'entry'
        });

        if (story && !member && !resume) {
          track(
            el('value-wall').hidden
              ? 'career_no_continuation'
              : 'career_gate_eligible'
          );
        }
      }
  
    } catch (error) {
      console.error(error);
  
      return fail(
        'キャリア情報の読み込みに失敗しました。',
        true
      );
    }
  
  
    // ============================================================
    // 8. SIGNUP CLICK
    // ============================================================
  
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
        cta_location: 'career_detail_' + area,
        answer_key: el('value-wall').dataset.answer || ''
      });
    });
  
  
    // ============================================================
    // 9. PUBLIC TEXT
    // ============================================================
  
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
  
  
    // ============================================================
    // 10. META / OGP / STRUCTURED DATA
    // ============================================================
  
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
          publicText(headline(story)) || title,
          url
        ]
      ];
  
      ld.type = 'application/ld+json';
  
      ld.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
  
        itemListElement: crumbs.map(
          ([name, item], i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name,
            item
          })
        )
      }).replace(/</g, '\\u003c');
    }
  
  
    // ============================================================
    // 11. SEO
    // ============================================================
  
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
  
      const company = publicText(
        d.company_name
      );
  
      const recent = allowed(latest)
        ? publicText(latest.name)
        : '';
  
      const role = publicText(
        data.profession
      );
  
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
          s => s.match(/^[^。！？!?]+[。！？!?]?/)?.[0]
        )
        .filter(
          s => s && !entered.includes(s)
        );
  
      const intro = cut(
        [...new Set(sentences)]
          .slice(0, 2)
          .map(
            s => /[。！？!?]$/.test(s)
              ? s
              : s + '。'
          )
          .join('') || base,
  
        95
      );
  
  
      // ----------------------------------------------------------
      // 公開情報のみSEOに反映
      // ----------------------------------------------------------
  
      function display(schools = '') {
        if (!index) {
          return head(
            (
              story
                ? 'キャリアの体験談'
                : el('decision-hero-title').textContent
            ) + '｜Career GPS',
  
            ''
          );
        }
  
        const facts = [
          company
            ? '選択当時の勤務先：' + company
            : recent && '直近の勤務先：' + recent,
  
          role && '現在の職種：' + role,
  
          schools && '学歴：' + schools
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
          label + '｜Career GPS',
          description,
          canonical
        );
      }
  
  
      // ----------------------------------------------------------
      // 学歴
      // ----------------------------------------------------------
  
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
            x =>
              publicText(
                publicText(x.stage).replace(
                  /\s*入学$/,
                  ''
                )
              )
          )
          .filter(Boolean);
  
        const names = [
          ...new Set(schools)
        ].join('・');
  
        if (!names || !el('schools')) {
          return;
        }
  
        put('schools', '学歴　' + names);
  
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
  
      fetch('/career-overview/', {
        credentials: 'omit',
        headers,
        signal: controller.signal
      })
        .then(r => r.ok ? r.json() : null)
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
        .finally(() => clearTimeout(timer));
    }
  
  
    // ============================================================
    // 12. DATE
    // ============================================================
  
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
  
      return (
        m[1] +
        (
          m[2]
            ? '-' + m[2].padStart(2, '0')
            : ''
        ) +
        (
          m[3]
            ? '-' + m[3].padStart(2, '0')
            : ''
        )
      );
    }
  
    function time(v) {
      const s = date(v);
  
      return s ? Date.parse(s) : 0;
    }
  
    function month(v) {
      const s = date(v);
  
      return s
        ? s.slice(0, 4) +
            '年' +
            (
              s.length > 4
                ? Number(s.slice(5, 7)) + '月'
                : ''
            )
        : '';
    }
  
    function start(x) {
      return (
        time(x.work_start_period) ||
        time(x.startYear) ||
        Infinity
      );
    }
  
    function current(end, year) {
      return (
        [end, year].some(
          v => /^(現在|現時点|present)$/i.test(text(v))
        ) ||
        (!text(end) && !text(year))
      );
    }
  
    function score(v) {
      const n = Number(
        text(v).match(/\d+(?:\.\d+)?/)?.[0]
      );
  
      return n >= 0 && n <= 5
        ? n
        : null;
    }
  
  
    // ============================================================
    // 13. SALARY / SATISFACTION
    // ============================================================
  
    function metrics(job) {
      if (
        !publicText(job.name) ||
        (
          'is_private' in job &&
          ![0, false, '0'].includes(job.is_private)
        )
      ) {
        return [];
      }
  
      const roles = list(job.roles);
  
      const records = roles.length
        ? roles.filter(visible)
        : [job];
  
      return records.map((x, i) => {
        const role = x !== job;
  
        const from =
          date(
            role
              ? x.start_period
              : x.work_start_period
          ) ||
          date(job.startYear);
  
        const to = role
          ? x.end_period
          : x.work_end_period;
  
        const n = score(x.satisfaction_level);
  
        return {
          job,
  
          source: x,
  
          company:
            text(job.name) || '勤務先',
  
          role:
            text(x.position) ||
            text(x.job_category) ||
            (role ? '役割' + (i + 1) : ''),
  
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
                current(to, x.endYear)
              )
            ) &&
            !!date(
              role
                ? x.start_period
                : from
            ) &&
            time(from) <= Date.now(),
  
          salary: text(x.salary),
  
          n,
  
          level: n === null
            ? text(x.satisfaction_level)
            : n + ' / 5'
        };
      });
    }
  
  
    // ============================================================
    // 14. INFORMATION ROWS
    // ============================================================
  
    function rows(items, cls) {
      return items
        .filter(([, v]) => text(v))
        .map(
          ([k, v]) => `
            <div class="${cls}">
  
              <span class="${cls}__label">
                ${esc(k)}
              </span>
  
              <strong class="${cls}__value">
                ${esc(v)}
              </strong>
  
            </div>
          `
        )
        .join('');
    }
  
  
    // ============================================================
    // 15. PROFILE
    // ============================================================
  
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
        [age, role].filter(Boolean).join('｜') ||
        'Career Story';
  
      put('person-title', name);
  
      put('avatar', [...name][0]);
  
      const facts = [
        age,
        role
      ].filter(Boolean).join('・');
  
      put('entry-facts', facts);
  
      el('entry-facts').hidden =
        !facts ||
        name === [age, role].filter(Boolean).join('｜');
  
      // 2社の順序と転職前の所属を確認できる場合だけ、閉じたプロフィールにも表示。
      const [before, after] = jobs;
      const end = date(before?.work_end_period) || date(before?.endYear);
      const next = date(after?.work_start_period) || date(after?.startYear);
      const fromName = publicText(before?.name);
      const toName = after?.name === '非公開' ? '社名非公開' : publicText(after?.name);
      if (story?.decision_type === '転職' && jobs.length === 2 && list(data.companies).length === 2 &&
          valid(before.id) && String(story.job_experience_id) === String(before.id) &&
          fromName && toName && fromName !== toName && end && next &&
          start(before) < start(after) && time(end) <= time(next)) {
        const route = document.createElement('p');
        route.className = 'career-entry__route';
        route.textContent = fromName + ' → ' + toName;
        one('.career-entry__summary').append(route);
      }

      const starts = jobs.flatMap(x => [
        start(x),
  
        ...list(x.roles)
          .filter(visible)
          .map(r => time(r.start_period))
      ]);
  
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
  
              latest?.name === '非公開' ? '社名非公開' : latest?.name
            ],
  
            ['現在の職種', role],
  
            [
              '経験社数',
              jobs.length
                ? jobs.length + '社'
                : ''
            ],
  
            ['キャリア歴', years],
  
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
  
  
    // ============================================================
    // 16. CAREER JOURNEY
    // ============================================================
  
    function journey() {
      const nodes = [];
      const seen = new Set();
  
      for (const job of jobs) {
        const roles = list(job.roles)
          .filter(visible);
  
        for (
          const x of roles.length ? roles : [job]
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
  
          const company = text(job.name);
  
          const position =
            text(x.position) ||
            text(x.job_category);
  
          const dept = text(x.department);
  
          const title = company === '非公開' ? '社名非公開' : (company || position || dept);
  
          const key = JSON.stringify(
            x.id
              ? [job.id || company, role, x.id]
              : [company, position, dept, from, to]
          );
  
          if (!title || seen.has(key)) {
            continue;
          }
  
          seen.add(key);
  
          const now =
            current(b, x.endYear) &&
            (
              b !== undefined ||
              text(x.endYear)
            ) &&
            !to;
  
          const left = month(from);
  
          const right =
            month(to) || (now ? '現在' : '');
  
          const period =
            left && right
              ? left + ' – ' + right
              : left
                ? left + '開始'
                : right
                  ? right + (now ? '' : '終了')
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
        (a, b) =>
          (time(a.from) || Infinity) -
          (time(b.from) || Infinity)
      );
  
      const when = date(story?.occurred_at);
  
      const company = norm(
        story?.company_name
      );
  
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
  
      const html = nodes
        .map(x => {
          const active =
            matches.length === 1 &&
            matches[0] === x;
  
          const period =
            x.period ||
            (
              nodes.length > 1
                ? '時期未記載'
                : ''
            );
  
          return `
            <article
              class="journey-node${
                active ? ' is-current-decision' : ''
              }"
            >
  
              ${
                x.left
                  ? `
                    <span class="journey-node__year">
                      ${esc(x.left)}
                    </span>
                  `
                  : ''
              }
  
              <div
                class="journey-node__marker"
                aria-hidden="true"
              ></div>
  
              <h3 class="journey-node__company">
                ${esc(x.title)}
              </h3>
  
              ${
                x.position && x.position !== x.title
                  ? `
                    <p class="journey-node__role">
                      ${esc(x.position)}
                    </p>
                  `
                  : ''
              }
  
              ${
                x.dept && x.dept !== x.title
                  ? `
                    <p class="journey-node__department">
                      ${esc(x.dept)}
                    </p>
                  `
                  : ''
              }
  
              ${
                period
                  ? `
                    <span class="journey-node__period">
                      ${esc(period)}
                    </span>
                  `
                  : ''
              }
  
              ${
                active
                  ? `
                    <span class="journey-node__decision-badge">
                      この体験談の選択
                    </span>
                  `
                  : ''
              }
  
            </article>
          `;
        })
        .join('');
  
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
  
  
    // ============================================================
    // 17. DECISION PATH
    // ============================================================
  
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
        ['異動', '社内異動'].includes(type)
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
  
  
    // ============================================================
    // 18. CLASSIFICATION
    // ============================================================
  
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
  
  
    // ============================================================
    // 19. HEADLINE
    // ============================================================
  
    function headline(d) {
      if (window.CareerStory?.version === 4) {
        return window.CareerStory.title(d);
      }
  
      return publicText(d.title) || path(d)[2];
    }
  
  
    // ============================================================
    // 20. HERO
    // ============================================================
  
    function hero() {
      const heading = el('decision-hero-title');
  
      if (!story) {
        const name = el('person-title').textContent;
  
        heading.textContent =
          name === 'Career Story'
            ? 'キャリアプロフィール'
            : name + 'のプロフィール';
  
        el('decision-hero').classList.add(
          'is-profile'
        );
  
        one('.career-entry__person').setAttribute(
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
        const small = document.createElement('small');
  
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
  
      // occurred_at は入社日ではなく、本人が入力した意思決定の時期。
      const when = [
        dateLabel
          ? dateLabel + 'に' + (type ? type + 'を決断' : '決断')
          : type && type + 'の体験談'
      ].filter(Boolean);
  
      put('when', when.join(''));
  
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
          '選択当時の所属　' + dept.join('・')
        );
  
        el('decision-context').hidden = false;
  
        author.hidden = false;
      }
    }
  
  
    // ============================================================
    // 21. CHOICES
    // ============================================================
  
    function choices(d, body) {
      const pair = body.match(
        /^([^、，,。！？\n]{2,48}?)か[、，,／/]\s*([^、，,。！？\n]{2,48}?)か(?:[。！？]|$)/u
      );
  
      if (!pair) return null;
  
      const labels = pair.slice(1).map(text);
  
      const kinds = labels.map(classify);
  
      const chosen = path(d)[0];
  
      if (
        !kinds.every(Boolean) ||
        kinds[0] === kinds[1] ||
        !kinds.includes(chosen)
      ) {
        return null;
      }
  
      const cards = labels.map((v, i) => {
        const on = kinds[i] === chosen;
  
        const label = v.replace(
          /への(異動|転職)$/,
          'へ$1'
        );
  
        return (
          '<div class="career-reading-option' +
          (on ? ' is-selected' : '') +
          '">' +
  
            '<span>' +
              (on ? '選んだ道' : '検討した道') +
            '</span>' +
  
            '<strong>' +
              esc(label) +
            '</strong>' +
  
          '</div>'
        );
      });
  
      return {
        html:
          '<div class="career-reading-options__columns" ' +
          'id="career-reading-options">' +
            cards.join('') +
          '</div>',
  
        rest: body.slice(pair[0].length).trim(),
  
        kinds
      };
    }
  
  
    // ============================================================
    // 22. STORY READING
    // ============================================================
  
    function reading() {
      if (!story) return;
  
      const d = story;
  
      const t = text(d.trigger_text);
      const m = text(d.dilemma_text);
      const p = text(d.priority_text);
  
      const pair = choices(d, m);
  
      const content = [];
  
  
      // ----------------------------------------------------------
      // 本文追加
      // ----------------------------------------------------------
  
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
  
        content.push(
          `<section class="v3-part ${cls}">` +
            `<h2>${esc(label)}</h2>` +
            `<p class="career-reading-copy"${anchor}>` +
              `${esc(body)}` +
            `</p>` +
          `</section>`
        );
      };
  
  
      // ----------------------------------------------------------
      // プレビュー
      // ----------------------------------------------------------
  
      let more = false;
  
      const preview = (v, limit) => {
        const first = v.split(/\n\s*\n/)[0];
  
        const sentences =
          first.match(/[^。！？]+[。！？]?/gu) || [];
  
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
  
        a = cut(a || first, limit + 26);
  
        if (a !== v) {
          more = true;
        }
  
        return a;
      };
  
  
      // ----------------------------------------------------------
      // 公開部分
      // ----------------------------------------------------------
  
      if (pair) {
        content.push(pair.html);
  
        add(
          '当時の迷い',
          preview(pair.rest, 155).replace(
            /。(?=そこで)/,
            '。\n\n'
          ),
          '',
          'dilemma'
        );
  
        add(
          '仕事選びで大切にしたこと',
          preview(p, 120),
          '',
          'priority'
        );
  
        more = true;
  
      } else if (m || p) {
        add(
          '当時の迷い',
          preview(m, 85),
          'v3-lead',
          'dilemma'
        );
  
        add(
          '大切にしたこと',
          preview(p, 100),
          '',
          'priority'
        );
  
        more ||= !!t;
  
      } else if (t) {
        add(
          '選択のきっかけ',
          preview(t, 155),
          '',
          'trigger'
        );
      }
  
  
      // ----------------------------------------------------------
      // 投稿者本人の文章
      // ----------------------------------------------------------
  
      if (more) {
        const source = [
          ['きっかけ', t],
          ['当時の迷い', m],
          ['大切にしたこと', p]
        ]
          .filter(([, v]) => v)
          .map(
            ([h, v]) =>
              `<h3>${h}</h3>` +
              `<p class="career-reading-copy">` +
                `${esc(v)}` +
              `</p>`
          )
          .join('');
  
        content.push(
          `<details class="career-reading-background">` +
            `<summary>` +
              `<span>本人の文章</span>` +
            `</summary>` +
            `${source}` +
          `</details>`
        );
      }
  
      fill(
        'turning-list',
        content.join('')
      );
  
      el('turning-section').hidden =
        !content.length;
  
  
      // ----------------------------------------------------------
      // 回答の有無
      // ----------------------------------------------------------
  
      const has = key =>
        member
          ? !!text(d[key])
          : d['has_' + key] === true;
  
      const kind = path(d)[0];
  
      const decision =
        pair?.kinds.includes('internal') &&
        kind === 'change'
          ? '社内異動も考えていたのに、なぜ転職を選んだ？'
          : {
              change:
                '転職を決めた理由は？',
  
              internal:
                '社内異動を選んだ決め手は？',
  
              stay:
                '今の職場に残ると決めた理由は？'
  
            }[kind] || '最後の決め手は？';
  
  
      // ----------------------------------------------------------
      // 会員限定コンテンツの質問
      // ----------------------------------------------------------
  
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
  
      ].filter(
        ([key]) =>
          has(key) ||
          (
            key === 'same_choice_answer' &&
            has('same_choice_reason')
          )
      );
  
  
      // 回答がない場合は登録案内を表示しない。
      if (!topics.length) {
        return;
      }
  
  
      // ----------------------------------------------------------
      // 登録から戻ったときも選択肢の順番は固定し、会員の本文では指定した回答を先頭にする。
      // ----------------------------------------------------------
  
      const preferred = member && topics.some(([key]) => key === requestedAnswer)
        ? requestedAnswer
        : pair && has('final_reason')
          ? 'final_reason'
          : has('same_choice_answer')
            ? 'same_choice_answer'
            : topics[0][0];
  
      const index = topics.findIndex(
        ([key]) => key === preferred
      );
  
      topics.unshift(
        ...topics.splice(index, 1)
      );
  
      const [key, question] = topics.find(([field]) => field === requestedAnswer) || topics[0];
  
  
      // ----------------------------------------------------------
      // ログイン済み
      // ----------------------------------------------------------
  
      if (member) {
        fill(
          'answers',
  
          topics
            .map(([field, h, anchor]) => {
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
                  x =>
                    `<p class="career-reading-copy" ` +
                    `id="career-${x.replaceAll('_', '-')}">` +
                      `${esc(d[x])}` +
                    `</p>`
                )
                .join('');
  
              return (
                `<section id="career-${anchor}" ` +
                `class="v3-part" data-part="${field}">` +
  
                  `<h2>${esc(h)}</h2>` +
  
                  `${paragraphs}` +
  
                `</section>`
              );
            })
            .join('')
        );
  
        return;
      }
  
  
      // ----------------------------------------------------------
      // 未ログイン
      // ----------------------------------------------------------
  
      const wall = el('value-wall');
  
      el('turning-section').hidden =
        wall.hidden = false;
  
      wall.dataset.label = question;
      wall.dataset.answer = key;
  
      put(
        'reading-gate-title',
        question
      );
  
      put(
        'reading-gate-description',
  
        key === 'same_choice_answer' &&
        has(key) &&
        has('same_choice_reason')
          ? '登録後、本人の答えと理由が読めます。'
          : '登録後、本人の言葉で続きを読めます。'
      );
  
      put(
        'reading-gate-cta',
        '無料登録して答えを読む'
      );
  
      if (resume) return;
  
  
      // ----------------------------------------------------------
      // 登録案内の表示計測
      // ----------------------------------------------------------
  
      let seen = false;
      let observer;
  
      const mark = () => {
        if (seen) return;
  
        seen = true;
  
        observer?.disconnect();
  
        track('career_value_wall_view', {
          section: key,
          answer_key: key,
          answer_count: topics.length
        });
      };
  
      // 初期の選択を残し、そのまま登録する場合も操作を増やさない。
      const group = el('reading-questions');
      if (topics.length > 1 && group && window.CareerReturn?.question) {
        put('reading-gate-title', `本人が答えた${topics.length}つの質問`);
        put('reading-gate-description', '登録後、選んだ質問の答えが開きます。');
        for (const [field, label] of topics) {
          const option = document.createElement('label');
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = 'reading-question';
          input.value = field;
          input.checked = field === key;
          input.addEventListener('change', () => {
            if (!input.checked) return;
            mark();
            wall.dataset.answer = field;
            wall.dataset.label = label;
            prepareReading(wall);
            track('career_answer_select', { answer_key: field });
          });
          option.append(input, label);
          group.append(option);
        }
        group.hidden = false;
      }

      wall.querySelectorAll('a').forEach(
        a =>
          a.addEventListener(
            'click',
            mark,
            { once: true }
          )
      );
  
      // 案内の冒頭だけが見えた場合と、登録ボタンに到達した場合を分ける。
      const cta = el('reading-gate-cta');
      let ctaSeen = false;
      let ctaObserver;
      const markCTA = () => {
        if (ctaSeen) return;
        ctaSeen = true;
        ctaObserver?.disconnect();
        mark();
        track('career_answer_cta_view', {
          answer_key: wall.dataset.answer,
          answer_count: topics.length
        });
      };
      cta.addEventListener('click', markCTA, { once: true });
      if (window.IntersectionObserver) {
        ctaObserver = new IntersectionObserver(entries => {
          if (entries.some(e => e.isIntersecting && e.intersectionRatio >= 0.5)) markCTA();
        }, { threshold: 0.5 });
        ctaObserver.observe(cta);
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
  
  
    // ============================================================
    // 23. REGISTER / LOGIN RETURN
    // ============================================================
  
    function prepareReading(wall) {
      const route = window.CareerReturn;
      if (!member && route && (!wall.hidden || resume)) {
        const by = publicText(data.name);
  
        route.prepare({
          id,
  
          decision_id: story.id,
  
          theme,
  
          title: cut(
            publicText(headline(story)),
            72
          ),
  
          name: by.includes('@')
            ? ''
            : cut(by, 22),
  
          label: resume && q.has('answer') ? '' : wall.dataset.label || '',
          answer: resume && q.has('answer') ? requestedAnswer : wall.dataset.answer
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
    }

    // 認証後と登録画面からの戻りを区別する。
    function connectReading() {
      if (!story) return;
      const route = window.CareerReturn;
      const wall = el('value-wall');
      const status = el('return-status');
      prepareReading(wall);
      if (!resume && !q.has('answer')) return;

      const url = new URL(location.href);
      url.searchParams.delete('answer');
      if (resume) url.searchParams.delete('via');
      url.searchParams.delete('resume');

      history.replaceState(
        history.state,
        '',
        url.pathname + url.search + url.hash
      );
  
  
      // ----------------------------------------------------------
      // 回答への復帰
      // ----------------------------------------------------------
  
      if (!resume) {
        if (member && requestedAnswer) {
          const picked = Array.from(el('answers').children).find(section => section.dataset.part === requestedAnswer);
          if (picked) requestAnimationFrame(() => {
            picked.style.scrollMarginTop = 'calc(var(--header-height, 78px) + 14px)';
            picked.scrollIntoView({block:'start',behavior:'instant'});
            picked.tabIndex = -1;
            picked.focus({preventScroll:true});
          });
        } else if (!wall.hidden && requestedAnswer && wall.dataset.answer === requestedAnswer) {
          requestAnimationFrame(() => {
            wall.scrollIntoView({ block: 'start', behavior: 'instant' });
            wall.querySelector('input:checked')?.focus({ preventScroll: true });
          });
        }
        return;
      }

      let target = null;
      if (member) {
        const answers = el('answers');
        target = q.has('answer')
          ? Array.from(answers.children).find(section => section.dataset.part === requestedAnswer)
          : answers.firstElementChild;
      }

      if (!target) {
        el('turning-section').hidden = false;
  
        status.hidden = false;
  
        if (!member) {
          wall.hidden = true;
  
          status.textContent =
            'ログイン状態を確認できませんでした。';
  
          const link = document.createElement('a');
  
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
          status.textContent = el('answers').children.length
            ? '選んだ回答は現在表示できません。ほかの回答は下から読めます。'
            : 'この体験談には、現在表示できる続きがありません。';
          track('career_answer_unavailable', {
            answer_key: requestedAnswer, resume_path: resumePath
          });
        }
  
        target = status;
  
      } else {
        const notice = document.createElement('p');
  
        notice.className = 'career-resume-label';
  
        const name = publicText(data.name);
  
        notice.textContent =
          (
            name && !name.includes('@')
              ? cut(name, 22) + 'さんの'
              : ''
          ) +
          '体験談の続き';
  
        target.prepend(notice);
      }
  
  
      // ----------------------------------------------------------
      // スクロール位置を調整
      // ----------------------------------------------------------
  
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
            top: Math.max(0, top),
            behavior: 'instant'
          });
  
  
          // ------------------------------------------------------
          // 実際に回答が表示された時点で計測
          // ------------------------------------------------------
  
          if (
            target !== status &&
            'IntersectionObserver' in window
          ) {
            const view = new IntersectionObserver(
              ([entry], observer) => {
                if (entry.isIntersecting) {
                  observer.disconnect();
  
                  track('career_story_resume', {
                    resume_source: resume,
                    resume_path: resumePath,
                    answer_key: target.dataset.part,
                    section: target.id
                  });
                }
              }
            );
  
            view.observe(target);
          }
        })
      );
    }
  
  
    // ============================================================
    // 24. TEXT DISCLOSURE
    // ============================================================
  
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
                btn.getAttribute('aria-expanded') ===
                'true';
  
              p.classList.toggle(
                'is-collapsed',
                !open
              );
  
              btn.hidden =
                !open &&
                p.scrollHeight <= p.clientHeight + 1;
  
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
        { passive: true }
      );
  
      document.fonts?.ready.then(resize);
    }
  
  
    // ============================================================
    // 25. BEFORE / AFTER
    // ============================================================
  
    function choicePair(d) {
      const day = date(d.occurred_at);
  
      const kind = path(d)[0];
  
      if (
        day.length !== 10 ||
        time(day) > Date.now() ||
        !valid(d.job_experience_id) ||
        !valid(d.role_history_id) ||
        !['change', 'internal'].includes(kind)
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
  
      const salary = a.salary && b.salary;
  
      const level = a.level && b.level;
  
      return salary || level
        ? [a, b].map(x => ({
            salary: salary
              ? x.salary
              : '',
  
            level: level
              ? x.level
              : ''
          }))
        : [];
    }
  
  
    // ============================================================
    // 26. OUTCOME / CHART
    // ============================================================
  
    function outcome() {
      const [before, after] = choicePair(
        story || {}
      );
  
      const plot = points.filter(
        x =>
          x.n !== null &&
          x.time &&
          x.time <= Date.now()
      );
  
      const chart =
        plot.length >= 2 &&
        !!window.Chart;
  
      const figures = !!(
        currentPoint ||
        before ||
        chart
      );
  
      el('outcome-section').hidden =
        !figures &&
        !el('answers').children.length;
  
      el('figures').hidden = !figures;
  
      el('outcome-chart-wrapper').hidden =
        !chart;
  
  
      // ----------------------------------------------------------
      // 現在の数値
      // ----------------------------------------------------------
  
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
  
  
      // ----------------------------------------------------------
      // 変化前後
      // ----------------------------------------------------------
  
      if (before && after) {
        const col = (p, next) => {
          const cls =
            'career-outcome-comparison__';
  
          const values = [
            ['年収', p.salary],
            ['仕事満足度', p.level]
          ]
            .filter(([, v]) => v)
            .map(
              ([k, v]) => `
                <div class="${cls}value">
  
                  <span>${k}</span>
  
                  <strong>${esc(v)}</strong>
  
                </div>
              `
            )
            .join('');
  
          return `
            <div class="${cls}column${
              next
                ? ' ' + cls + 'column--after'
                : ''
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
  
          col(before, false) +
  
          '<div class="career-outcome-comparison__arrow">' +
            '→' +
          '</div>' +
  
          col(after, true)
        );
      }
  
  
      // ----------------------------------------------------------
      // 満足度の推移
      // ----------------------------------------------------------
  
      if (!chart) return;
  
      const box = el('outcome-chart-wrapper');
  
      try {
        new Chart(el('outcome-chart'), {
          type: 'line',
  
          data: {
            labels: plot.map(
              p =>
                [p.label, p.role]
                  .filter(Boolean).length === 2
                  ? [p.label, p.role]
                  : p.label || p.role || p.company
            ),
  
            datasets: [
              {
                label: '仕事満足度',
  
                data: plot.map(p => p.n),
  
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
                      plot[items[0].dataIndex];
  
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
        });
  
      } catch (error) {
        box.hidden = true;
  
        console.warn(error);
      }
    }
  
  
    // ============================================================
    // 27. OTHER CAREER DECISIONS
    // ============================================================
  
    function related() {
      const others = stories.filter(
        x => x !== story
      );
  
      el('other-decisions-section').hidden =
        !others.length;
  
      fill(
        'other-decisions-list',
  
        others
          .map(x => {
            const params = new URLSearchParams({
              id,
              decision_id: x.id
            });
  
            if (theme) {
              params.set('theme', theme);
            }
  
            const title = headline(x);
  
            return `
              <a
                class="career-other-decision-card"
                href="Career_detail.html?${esc(params)}"
              >
  
                <h3 class="career-other-decision-card__title">
                  ${esc(cut(title, 40))}
                </h3>
  
                <span class="career-other-decision-card__link">
                  この選択を見る →
                </span>
  
              </a>
            `;
          })
          .join('')
      );
    }
  
  
    // ============================================================
    // 28. CAREER TALK
    // ============================================================
  
    function talk() {
      const host = data.career_talk;
  
      if (host?.enabled !== true) {
        return;
      }
  
      const t = key => el('talk-' + key);
  
      const money = text(host.price_yen);
  
      const minutes = text(
        host.duration_minutes
      );
  
      const number = v =>
        /^\d+$/.test(v) &&
        Number.isSafeInteger(+v);
  
      // 設定画面と同じ範囲。無料（0円）と料金未設定を区別する。
      const price = number(money) && +money <= 100000;
      const duration = number(minutes) && [30, 45, 60].includes(+minutes);
      const link = el('entry-talk-link');
      const section = t('section');
      const button = t('cta');
      const modal = t('modal');
      const dialog = modal.querySelector('.career-talk-modal__dialog');
      const guide = t('referral');

      section.hidden = false;
      link.hidden = !(price && duration);
      link.textContent = '相談の時間・料金を見る';
      put('talk-price', price ? Number(money).toLocaleString('ja-JP') + '円' : '料金未設定');
      put('talk-duration', duration ? Number(minutes) + '分' : '時間未設定');
      put('talk-message', host.host_message);
      t('message').hidden = !text(host.host_message);

      if (!price || !duration) {
        button.hidden = true;
        if (guide) guide.hidden = true;
        const note = t('terms') || section.querySelector('.career-talk-card__note');
        if (note) note.textContent = '時間・料金を確認中のため、現在は申し込めません。';
        return;
      }

      if (guide) {
        guide.ontoggle = () => {
          if (!guide.open) return;
          guide.ontoggle = null;
          track('career_referral_info_open');
        };
      }

      Object.assign(button.dataset, {
        hostUserId: id,
        decisionId: story?.id || '',
        priceYen: money,
        durationMinutes: minutes
      });

      function close() {
        modal.hidden = true;
        document.body.classList.remove('career-talk-modal-open');
        button.focus();
      }

      // 閉じて開き直しても、入力と送信結果をこの画面の中だけで保持する。
      let sending = false;
      let submitted = false;
      t('host-user-id').value = id;
      t('decision-id').value = story?.id || '';
      for (const k of ['price', 'duration']) {
        t('modal-' + k).textContent = t(k).textContent;
      }
      if (!t('disclosure')) {
        // 更新前のHTMLでも、入力内容の共有先を送信前に必ず表示する。
        const notice = dialog.querySelector('.career-talk-form__notice');
        if (!notice) {
          link.hidden = true;
          section.hidden = true;
          return;
        }
        notice.id = 'career-talk-disclosure';
        notice.textContent = 'お名前、メールアドレス、質問、希望日時は、相談相手とImnormal運営に共有されます。社員紹介や求人への応募は行われません。'
          + (+money > 0 ? 'この時点では決済されません。' : '');
        t('submit').setAttribute('aria-describedby', notice.id);
      }
      if (t('payment')) t('payment').hidden = +money === 0;
      t('modal-close').onclick = close;
      t('form').onsubmit = submit;

      button.onclick = () => {
        modal.hidden = false;
        document.body.classList.add('career-talk-modal-open');
        if (submitted) {
          t('success-close').focus();
          return;
        }
        if (sending) {
          t('modal-close').focus();
          return;
        }
        t('requester-name').focus();
        track('career_talk_cta_click', {
          price_yen: +money,
          duration_minutes: +minutes
        });
      };

      t('modal-backdrop').onclick = close;
  
      document.addEventListener(
        'keydown',
        e => {
          if (modal.hidden) return;
          if (e.key === 'Escape') {
            close();
          } else if (e.key === 'Tab') {
            const first = submitted ? t('success-close') : t('modal-close');
            const last = submitted ? first : (sending ? t('preferred-schedule') : t('submit'));
            const edge = e.shiftKey ? first : last;
            if (document.activeElement === edge || !dialog.contains(document.activeElement)) {
              e.preventDefault();
              (e.shiftKey ? last : first).focus();
            }
          }
        }
      );
  
  
      // ----------------------------------------------------------
      // 申込処理
      // ----------------------------------------------------------
  
      async function submit(e) {
        e.preventDefault();
  
        if (sending || submitted) return;
  
        const form = e.currentTarget;
  
        const send = t('submit');
        const idleLabel = send.textContent;
  
        const value = key =>
          t(key).value.trim();
  
        const payload = {
          host_user_id: Number(id),
  
          decision_id: story
            ? Number(story.id)
            : null,
  
          requester_name:
            value('requester-name'),
  
          requester_email:
            value('requester-email'),
  
          question_text:
            value('question'),
  
          preferred_schedule_text:
            value('preferred-schedule') || null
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
  
                'Content-Type': 'application/json'
              },
  
              body: JSON.stringify(payload)
            }
          );
  
          const result =
            await r.json().catch(() => ({}));
  
          if (
            !r.ok ||
            result?.success !== true
          ) {
            throw Error(
              typeof result?.detail === 'string'
                ? result.detail
                : '申込に失敗しました。'
            );
          }
  
          submitted = true;
          button.textContent = '申込結果を見る';
          track('career_talk_request', {
            request_id:
              result?.request_id || ''
          });
  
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
                相談の申込みを受け付けました
              </h2>
  
              <p class="career-talk-success__description">
                日程はまだ確定していません。相談相手が受付の可否を確認した後、
                入力したメールアドレスにご連絡します。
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
  
          send.textContent = idleLabel;
  
        } finally {
          sending = false;
        }
      }
    }
  });
