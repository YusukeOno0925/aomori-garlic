window.CareerStory = (() => {
    'use strict';
  
    function publicText(value) {
      if (typeof value !== 'string') return '';
  
      const s = value.trim().replace(/\s+/g, ' ');
  
      if (/^(null|undefined|none|n\/a)$/i.test(s)) {
        return '';
      }
  
      if (
        /[<>@]|非公開|未設定|非開示|匿名希望|^(不明|なし|その他|未登録|未入力|[-ー―]+)$/.test(s)
      ) {
        return '';
      }
  
      return s;
    }
  
    function title(d = {}) {
      const original = publicText(d.title);
  
      if (original) return original;
  
      const source = [
        d.dilemma_text,
        d.trigger_text,
        d.priority_text
      ].find(v => publicText(v));
  
      if (!source) {
        return (
          publicText(d.decision_type) || 'キャリア'
        ) + 'の体験談';
      }
  
      const line = source
        .split(/[。！？\n]/)
        .map(publicText)
        .find(Boolean);
  
      const chars = [...(line || publicText(source))];
  
      return chars.length > 36
        ? chars.slice(0, 35).join('') + '…'
        : chars.join('');
    }
  
    // 出所の記録と一致する公開事例だけを区別する。IDの範囲、会社名や記入量では判定しない。
    const examples = new Map([
        ['225/259', 'tokyo_stride'], ['225/260', 'tokyo_stride'], ['225/261', 'tokyo_stride'],
        ['225/262', 'tokyo_stride'], ['227/263', 'mika_canvas'], ['228/264', 'blueprint_days'],
        ['230/266', 'mellow_canvas'], ['231/267', 'urban_scope'], ['232/268', 'soft_window'],
        ['233/269', 'green_route'], ['234/270', 'clear_note'], ['235/271', 'north_signal'],
        ['236/272', 'bright_lens'], ['237/273', 'deep_stride'], ['238/274', 'calm_field']
    ]);
    const operators = new Map([['17/3', 'aomori_garlic'], ['25/5', 'BcCC']]);
    function source(id, decision, name) {
        const key = String(id) + '/' + String(decision);
        if (name && examples.get(key) === name) return 'example';
        if (name && operators.get(key) === name) return 'operator';
        if (key === '25/275' && name === 'BcCC') return 'team';
        return 'unknown';
    }
    function attribution(origin) {
        return origin === 'operator' ? '運営メンバーの体験談'
            : origin === 'team' ? '運営メンバーの投稿'
            : origin === 'example' ? '参考例（サンプル）' : '';
    }

    // 旧版の詳細JSがブラウザに残っていても
    // 個別投稿の分岐を選ばない。
    return Object.freeze({
      version: 4, source, attribution,
      title,
      key: () => ''
    });
  })();