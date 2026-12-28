// 公開項目の表示用メモ。認証・閲覧可否は常にサーバーで判定する。
(() => {
    'use strict';

    const args = new URLSearchParams(location.search);
    const single = key => args.getAll(key).length === 1 ? args.get(key) : '';
    const positive = value => /^[1-9]\d{0,19}$/.test(value);
    const cleanTheme = value => /^[a-z0-9_-]{1,64}$/i.test(value || '') ? value : '';

    // 遷移先はサイト内の固定ページだけ。クエリの値をURLとして使わない。
    const entries = new Map([
        ['home_header', 'browse'],
        ['overview_header', 'browse'],
        ['home_similar', 'similar'],
        ['overview_similar', 'similar'],
        ['home_profile', 'profile'],
        ['mypage', 'profile']
    ]);
    const source = entries.has(single('from')) ? single('from') : '';
    const intent = entries.get(source);
    const overview = 'Career_overview.html';
    const target = intent === 'similar' ? 'Mypage.html?start=similar'
        : intent === 'profile' ? 'Mypage.html'
        : intent === 'browse' ? overview : '';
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
    const pair = single('id') === '25' && single('decision_id') === '5' &&
        single('compare') === 'consult';
    const key = pair ? 'imnormal:reading:consult:v1' : 'imnormal:reading:v1';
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
        if (!info) {
            if (!source) return '';
            if (auth) return (auth === 'login' ? 'Login' : 'Register') + '.html?from=' + source;
            if (resume) return target;
            return source.startsWith('overview_') ? overview : 'Home.html';
        }
        const { id, decision_id, theme } = info;
        const query = new URLSearchParams({ id, decision_id });
        if (theme) query.set('theme', theme);
        if (pair) query.set('compare', 'consult');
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
        prepare, context, requestedAnswer, source, intent, pair,
        question: key => questions.get(key) || '',
        authURL: (kind, via) => link(kind, '', via),
        destination: kind => link('', kind),
        backURL: () => link('', '')
    });
})();
// 登録とログインを切り替えても、最初に選んだ目的を引き継ぐ。
document.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('story-auth');
    if (!panel) return;

    const route = window.CareerReturn;
    const story = route?.context();
    if (!story && !route?.intent) return;

    const signup = !!document.getElementById('register-form');
    const action = signup ? '無料登録' : 'ログイン';
    const title = action + (route.pair ? 'して2人の答えを読む' : 'して続きを読む');
    const card = panel.parentElement;
    panel.querySelector('a').href = route.backURL();
    const other = card.querySelector('.register-login-link a, .login-register-link a');
    other.href = route.authURL(signup ? 'login' : 'register');
    other.textContent = signup ? 'ログイン' : '無料登録';
    if (!story) {
        const browse = route.intent === 'browse';
        const similar = route.intent === 'similar';
        panel.querySelector('a').textContent = route.source.startsWith('overview_')
            ? '← 体験談一覧に戻る' : '← ホームに戻る';
        panel.querySelector('h1').textContent = signup ? '無料会員登録' : 'ログイン';
        panel.querySelector('span').textContent = action + '後に開くページ';
        panel.querySelector('strong').textContent = browse ? '体験談一覧' : 'マイページ';
        panel.querySelector('p').textContent = browse
            ? '気になる体験談を選んで、転職の決め手やその後の振り返りを読めます。'
            : similar
                ? '学歴や職歴を追加すると、ホームで共通点のある人を探せます。'
                : 'プロフィールやこれまでの選択を、好きなときに編集できます。';
        document.body.classList.add('story-auth-page');
        panel.hidden = false;
        return;
    }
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

    if (route.pair) {
        panel.querySelector('a').textContent = '2人の読み比べに戻る';
        panel.querySelector('span').textContent = 'コンサル転職を選んだ2人の体験談';
        heading.hidden = false;
        heading.textContent = story.label || ({
            unexpected_result: '転職後に想定外だったことは？',
            result_text: '転職して、実際どうなった？',
            same_choice_answer: '今なら、同じ選択をする？'
        })[story.answer] || '転職したあと、どうなった？';
        panel.querySelector('p').textContent = action + '後に、選んだ質問への2人の回答を読み比べられます。';
    }
    card.querySelector('button[type="submit"]').textContent = title;
    document.body.classList.add('story-auth-page');
    panel.hidden = false;
});
