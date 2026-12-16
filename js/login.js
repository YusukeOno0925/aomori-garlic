document.addEventListener('DOMContentLoaded', () => {
    'use strict';
  
    const form = document.getElementById('login-form');
  
    const error = document.getElementById(
      'error-message'
    );
  
    const loading = document.getElementById(
      'loading-indicator'
    );
  
    const button = form?.querySelector(
      'button[type="submit"]'
    );
  
    if (!form || !error || !loading || !button) {
      return;
    }
  
    const idle = button.textContent.trim();
  
    let endpoint = '';
    let busy = false;
  
  
    // ============================================================
    // REGISTRATION COMPLETED NOTICE
    // ============================================================
  
    try {
      const key = 'imnormal:registered';
  
      const age =
        Date.now() -
        Number(sessionStorage.getItem(key));
  
      sessionStorage.removeItem(key);
  
      if (age >= 0 && age < 300000) {
        const notice = document.createElement('p');
  
        notice.setAttribute('role', 'status');
  
        notice.textContent =
          '登録は完了しました。登録したメールアドレスとパスワードでログインしてください。';
  
        form.before(notice);
      }
  
    } catch {}
  
  
    // ============================================================
    // ERROR MESSAGE
    // ============================================================
  
    function show(text) {
      error.textContent = text;
      error.style.display = 'block';
    }
  
  
    // ============================================================
    // LOADING
    // ============================================================
  
    function setBusy(value) {
      busy = value;
  
      button.disabled = value || !endpoint;
  
      button.textContent = value
        ? 'ログインしています…'
        : idle;
  
      button.setAttribute(
        'aria-busy',
        String(value)
      );
  
      loading.style.display = value
        ? 'flex'
        : 'none';
    }
  
  
    // ============================================================
    // REQUEST
    // ============================================================
  
    async function request(url, options = {}) {
      const controller = new AbortController();
  
      const timer = setTimeout(
        () => controller.abort(),
        15000
      );
  
      try {
        const r = await fetch(url, {
          cache: 'no-store',
          credentials: 'include',
          ...options,
          signal: controller.signal
        });
  
        const body = r.redirected
          ? null
          : await r.json().catch(() => null);
  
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
      error.style.display = 'none';
  
      try {
        const { r, body } = await request(
          '/get-environment'
        );
  
        if (!r.ok || !body?.base_url?.trim()) {
          throw Error();
        }
  
        endpoint =
          body.base_url.trim().replace(/\/$/, '') +
          '/login/';
  
        button.disabled = false;
  
      } catch {
        show(
          'ログイン画面の準備に失敗しました。再読み込みしてください。'
        );
      }
    }
  
  
    // ============================================================
    // INPUT
    // ============================================================
  
    form.addEventListener('input', () => {
      if (endpoint) {
        error.style.display = 'none';
      }
    });
  
  
    // ============================================================
    // LOGIN
    // ============================================================
  
    form.addEventListener('submit', async event => {
      event.preventDefault();
  
      if (
        busy ||
        !endpoint ||
        !form.reportValidity()
      ) {
        return;
      }
  
      const data = new FormData(form);
  
      const fields = new URLSearchParams({
        email: String(
          data.get('email') || ''
        ).trim(),
  
        password: String(
          data.get('password') || ''
        )
      });
  
      error.style.display = 'none';
  
      setBusy(true);
  
      let leaving = false;
  
      try {
        const { r, body } = await request(
          endpoint,
          {
            method: 'POST',
            body: fields
          }
        );
  
        if (!r.ok) {
          const msg =
            body?.detail || body?.message;
  
          show(
            typeof msg === 'string' && msg.trim()
              ? msg
              : 'ログインに失敗しました。入力内容をご確認ください。'
          );
  
          return;
        }
  
        // main.pyのログイン成功時は
        // 303でHome.htmlへリダイレクトされる。
        const home = new URL(
          '/Home.html',
          new URL(endpoint, location.href)
        );
  
        if (!r.redirected || r.url !== home.href) {
          show(
            'ログイン結果を確認できませんでした。再読み込みしてお試しください。'
          );
  
          return;
        }
  
        const check = await request(
          '/check-login-status/'
        );
  
        if (
          !check.r.ok ||
          check.body?.is_logged_in !== true
        ) {
          show(
            'ログイン状態を確認できませんでした。Cookieの設定をご確認ください。'
          );
  
          return;
        }
  
        location.replace(
          window.CareerReturn?.destination('login') ||
          '/Home.html'
        );
  
        leaving = true;
  
      } catch {
        show(
          '通信を確認できませんでした。時間をおいてお試しください。'
        );
  
      } finally {
        if (!leaving) {
          setBusy(false);
        }
      }
    });
  
    init();
  });