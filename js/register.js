document.addEventListener('DOMContentLoaded', () => {
    'use strict';
  
    const form = document.getElementById('register-form');
    const button = document.getElementById('register-button');
    const popup = document.getElementById('loading-popup');
  
    if (!form || !button || !popup) return;
  
    const route = window.CareerReturn;
    const context = route?.context();
    const idle = button.textContent.trim();
  
    const message = document.createElement('div');
  
    message.id = 'register-form-message';
    message.className = 'register-form-message is-error';
    message.setAttribute('role', 'alert');
    message.style.display = 'none';
  
    form.before(message);
  
    // 公開名はメールアドレスや端末情報を一切使わずに作る。
    // 入力欄を閉じている間は自動入力された値を送らない。
    const nickname = form.elements.namedItem('username');
    const display = document.getElementById('suggested-name');
    const displayValue = document.getElementById('suggested-name-value');
    const editor = document.getElementById('public-name-editor');
    const editName = document.getElementById('change-public-name');
    const resetName = document.getElementById('use-suggested-name');
    let suggestion = '';
    let useSuggestion = false;

    function offerName() {
      if (!display || !displayValue || !editor || !editName || !resetName || !nickname) {
        return false;
      }
      try {
        const sample = window.crypto.getRandomValues(new Uint32Array(1));
        suggestion = '読者_' + String(sample[0] % 100000000).padStart(8, '0');
      } catch {
        // 候補を作れない端末は手入力のままにする。
        return false;
      }
      displayValue.textContent = suggestion;
      resetName.hidden = false;
      return true;
    }

    function setNameMode(automatic, focus) {
      if (suggestion) {
        useSuggestion = automatic;
        nickname.disabled = automatic;
        editor.hidden = automatic;
        display.hidden = !automatic;
      }
      if (!focus) return;
      if (useSuggestion) editName.focus();
      else {
        nickname.focus();
        nickname.select();
      }
    }

    if (offerName()) {
      setNameMode(true, false);
      editName.addEventListener('click', () => setNameMode(false, true));
      resetName.addEventListener('click', () => setNameMode(true, true));
    }

    let endpoint = '';
    let busy = false;
    let completed = false;
  
  
    // ============================================================
    // GA4
    // ============================================================
  
    function track(event, extra = {}) {
      try {
        window.gtag?.('event', event, {
          signup_source: context
            ? 'career_detail'
            : route?.source || 'other',
  
          ...(context
            ? {
                career_id: context.id,
                decision_id: context.decision_id,
                ...(context.answer ? { answer_key: context.answer } : {})
              }
            : {}),
  
          ...extra
        });
      } catch {}
    }
  
  
    // ============================================================
    // ERROR
    // ============================================================
  
    function error(text, reason) {
      // 409 には項目を特定できない応答もある。明示された場合だけ案内を分ける。
      const emailTaken = reason === 'http_409' &&
        text.startsWith('このメールアドレスは登録済みです。');
      const nameTaken = reason === 'http_409' &&
        text === 'このユーザー名は既に使用されています。';
      message.textContent = emailTaken
        ? 'このメールアドレスは登録済みです。'
        : nameTaken ? 'このニックネームは既に使われています。' : text;
      if (nameTaken) {
        if (useSuggestion) {
          setNameMode(false, false);
          if (offerName()) {
            resetName.textContent = '新しい候補を使う（' + suggestion + '）';
          } else {
            resetName.hidden = true;
          }
        }
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.textContent = '別のニックネームを入力する';
        edit.addEventListener('click', () => {
          setNameMode(false, true);
        });
        message.append(edit);
      } else if (emailTaken || ['network', 'unexpected_response', 'navigation'].includes(reason)) {
        const login = document.createElement('a');
        login.href = route?.authURL('login', completed ? 'registered' : '') || 'Login.html';
        login.textContent = context ? 'ログインして続きを読む' : 'ログインする';
        message.append(login);
      }
      message.style.display = 'block';
      message.tabIndex = -1;
      message.focus({ preventScroll: true });
  
      message.scrollIntoView({
        block: 'center'
      });
  
      track(
        completed
          ? 'registration_navigation_error'
          : 'registration_error',
        { reason }
      );
    }
  
  
    // ============================================================
    // LOADING
    // ============================================================
  
    function loading(value) {
      busy = value;
  
      button.disabled =
        value || completed || !endpoint;
      if (editName) editName.disabled = value || completed;
      if (resetName) resetName.disabled = value || completed;
      if (nickname) nickname.readOnly = value || completed;
  
      button.textContent = value
        ? '登録しています…'
        : idle;
  
      button.setAttribute(
        'aria-busy',
        String(value)
      );
  
      popup.style.display = value
        ? 'flex'
        : 'none';
    }
  
  
    // ============================================================
    // REQUEST
    // ============================================================
  
    async function request(
      url,
      options = {},
      timeout = 15000
    ) {
      const controller = new AbortController();
  
      const timer = setTimeout(
        () => controller.abort(),
        timeout
      );
  
      try {
        const r = await fetch(url, {
          cache: 'no-store',
          credentials: 'include',
          ...options,
          signal: controller.signal
        });
  
        const body = await r.json().catch(() => null);
  
        return { r, body };
  
      } finally {
        clearTimeout(timer);
      }
    }
  
  
    // ============================================================
    // INITIALIZE
    // ============================================================
  
    async function init() {
      button.disabled = true;
  
      track('registration_view');
  
      try {
        const { r, body } = await request(
          '/get-environment'
        );
  
        if (!r.ok || !body?.base_url?.trim()) {
          throw Error();
        }
  
        endpoint =
          body.base_url.trim().replace(/\/$/, '') +
          '/register/';
  
        form.action = endpoint;
        button.disabled = false;
  
      } catch {
        error(
          '登録画面の準備に失敗しました。再読み込みしてください。',
          'config'
        );
      }
    }
  
  
    // ============================================================
    // SESSION CHECK
    // ============================================================
  
    async function sessionState() {
      try {
        const { r, body } = await request(
          '/check-login-status/',
          {},
          6000
        );
  
        if (r.status === 401) {
          return false;
        }
  
        return (
          r.ok &&
          typeof body?.is_logged_in === 'boolean'
        )
          ? body.is_logged_in
          : null;
  
      } catch {
        return null;
      }
    }
  
  
    // ============================================================
    // REGISTRATION COMPLETED
    // ============================================================
  
    async function finish(wasGuest) {
      completed = true;
  
      const sent = new Promise(resolve => {
        if (typeof window.gtag !== 'function') {
          return resolve();
        }
  
        const timer = setTimeout(resolve, 1100);
  
        track('sign_up', {
          method: 'form',
          event_timeout: 1000,
  
          event_callback: () => {
            clearTimeout(timer);
            resolve();
          }
        });
      });
  
      // 以前から有効だったCookieを、
      // 新規アカウントのログイン成功と取り違えない。
      const ready =
        wasGuest &&
        (await sessionState()) === true;
  
      await sent;
  
      if (ready) {
        location.replace(
          route?.destination('register') ||
          '/Home.html'
        );
  
      } else {
        track('registration_login_required');
  
        try {
          sessionStorage.setItem(
            'imnormal:registered',
            String(Date.now())
          );
        } catch {}
  
        location.replace(
          route?.authURL('login', 'registered') ||
          '/Login.html'
        );
      }
    }
  
  
    // ============================================================
    // INPUT START
    // ============================================================
  
    form.addEventListener(
      'input',
      () => track('registration_start'),
      { once: true }
    );
  
  
    // ============================================================
    // REGISTER
    // ============================================================
  
    form.addEventListener('submit', async event => {
      event.preventDefault();
  
      if (busy || completed || !endpoint) {
        return;
      }
  
      message.style.display = 'none';
  
      if (!form.reportValidity()) {
        return;
      }
  
      const data = new FormData(form);
  
      const name = useSuggestion
        ? suggestion
        : String(data.get('username') || '').trim();
  
      const email = String(
        data.get('email') || ''
      ).trim();
  
      if (
        !name ||
        !email ||
        [...name].length > 255 ||
        [...email].length > 255
      ) {
        error(
          'ニックネームとメールアドレスは各1〜255文字で入力してください。',
          'input'
        );
  
        return;
      }
  
      if (name.toLowerCase() === email.toLowerCase() ||
          /[^\s＠@]+[＠@][^\s＠@]+[.。．][^\s＠@]+/.test(name)) {
        error('公開ニックネームにはメールアドレスを使わないでください。', 'input');
        setNameMode(false, true);
        return;
      }

      data.set('username', name);
      data.set('email', email);
  
      loading(true);
  
      const uncertain =
        '登録結果を確認できませんでした。再登録の前に、ログインをお試しください。';
  
      try {
        const wasGuest =
          (await sessionState()) === false;
  
        track('registration_submit');
  
        const { r, body } = await request(
          endpoint,
          {
            method: 'POST',
            body: data
          },
          30000
        );
  
        if (!r.ok) {
          const msg =
            body?.message || body?.detail;
  
          const fallback =
            r.status === 422
              ? '入力内容をご確認ください。'
              : r.status === 503
                ? '混み合っています。10秒ほど待ってからお試しください。'
                : '登録処理に失敗しました。時間をおいてお試しください。';
  
          error(
            typeof msg === 'string' && msg.trim()
              ? msg
              : fallback,
  
            'http_' + r.status
          );
  
          return;
        }
  
        // main.pyでは新規登録成功時に
        // HTTP 201とJSONを返す。
        if (
          r.status !== 201 ||
          r.redirected ||
          body?.success === false ||
          typeof body?.message !== 'string' ||
          !body.message.trim()
        ) {
          error(
            uncertain,
            'unexpected_response'
          );
  
          return;
        }
  
        await finish(wasGuest);
  
      } catch {
        if (completed) {
          loading(false);
  
          error(
            '登録は完了しました。ログインして続きをお読みください。',
            'navigation'
          );
  
        } else {
          error(
            uncertain,
            'network'
          );
        }
  
      } finally {
        if (!completed) {
          loading(false);
        }
      }
    });
  
    init();
  });
