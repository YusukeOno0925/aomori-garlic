// 公開項目の表示用メモ。認証・閲覧可否は常にサーバーで判定する。
(() => {
    'use strict';

    const args = new URLSearchParams(location.search);
    const single = key => args.getAll(key).length === 1 ? args.get(key) : '';
    const positive = value => /^[1-9]\d{0,19}$/.test(value);
    const cleanTheme = value => /^[a-z0-9_-]{1,64}$/i.test(value || '') ? value : '';
    const key = 'imnormal:reading:v1';
    // 公開済みの設問種別のみ。回答や入力した情報はリンクに入れない。
    const questions = new Map([
        ['final_reason', '最後の決め手は？'],
        ['result_text', '選んだあと、実際どうなった？'],
        ['unexpected_result', '想定外だったことは？'],
        ['learning_text', 'そこから何を学んだ？'],
        ['same_choice_answer', '今の振り返り'],
        ['advice_text', '当時の自分に何を伝えたい？']
    ]);
    const cleanAnswer = value => questions.has(value) ? value : '';
    const requestedAnswer = cleanAnswer(single('answer'));
    let active = null;

    function prepare({ id, decision_id, theme, name, title, label, answer }) {
        active = null;
        if (!positive(id) || !positive(decision_id)) return;
        active = {
            id: String(id),
            decision_id: String(decision_id),
            theme: cleanTheme(theme),
            answer: cleanAnswer(answer),
            name, title, label, at: Date.now()
        };
        // ストレージを使えない端末でもIDだけで元の体験談に戻れる。
        try { sessionStorage.setItem(key, JSON.stringify(active)); } catch {}
    }

    function context() {
        if (active) return active;
        const id = single('id');
        const decision_id = single('decision_id');
        if (single('from') !== 'career' || !positive(id) || !positive(decision_id)) {
            return null;
        }
        const info = { id, decision_id, theme: cleanTheme(single('theme')),
            answer: requestedAnswer, name: '', title: '', label: '' };
        try {
            const memo = JSON.parse(sessionStorage.getItem(key));
            if (memo?.id === id && memo.decision_id === decision_id &&
                Date.now() >= memo.at && Date.now() - memo.at < 30 * 60 * 1000) {
                for (const part of ['name', 'title', 'label']) {
                    if (part === 'label' && info.answer !== (memo.answer || '')) continue;
                    if (typeof memo[part] === 'string' && memo[part]) info[part] = memo[part];
                }
            }
        } catch {}
        return info;
    }

    function link(auth, resume, via) {
        const info = context();
        if (!info) return '';
        const { id, decision_id, theme } = info;
        const query = new URLSearchParams({ id, decision_id });
        if (theme) query.set('theme', theme);
        if (info.answer) query.set('answer', info.answer);
        if (auth) query.set('from', 'career');
        if (resume === 'register' || resume === 'login') query.set('resume', resume);
        if ((auth === 'login' && via === 'registered') ||
            (resume === 'login' && single('via') === 'registered')) {
            query.set('via', 'registered');
        }
        const page = auth ? (auth === 'login' ? 'Login' : 'Register') : 'Career_detail';
        return page + '.html?' + query;
    }

    window.CareerReturn = Object.freeze({
        prepare, context, requestedAnswer,
        question: key => questions.get(key) || '',
        authURL: (kind, via) => link(kind, '', via),
        destination: kind => link('', kind),
        backURL: () => link('', '')
    });
})();
// 体験談から来たときだけ、登録・ログインに再開位置を表示する。
document.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('story-auth');
    if (!panel) return;

    const route = window.CareerReturn;
    const story = route?.context();
    if (!story) return;

    const signup = !!document.getElementById('register-form');
    const action = signup ? '無料登録' : 'ログイン';
    const title = action + 'して続きを読む';
    const card = panel.parentElement;
    panel.querySelector('a').href = route.backURL();
    panel.querySelector('h1').textContent = title;
    panel.querySelector('span').textContent = story.name
        ? story.name + 'さんの体験談' : '読んでいた体験談';
    const heading = panel.querySelector('strong');
    heading.textContent = story.title || '';
    heading.hidden = !story.title;
    const question = story.label || route.question(story.answer);
    panel.querySelector('p').textContent = question
        ? action + '後は「' + question + '」の答えから読めます。'
        : action + '後に、同じ体験談に戻ります。';

    const other = card.querySelector('.register-login-link a, .login-register-link a');
    other.href = route.authURL(signup ? 'login' : 'register');
    other.textContent = signup ? 'ログイン' : '無料登録';
    card.querySelector('button[type="submit"]').textContent = title;
    document.body.classList.add('story-auth-page');
    panel.hidden = false;
});
