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
  
    // 旧版の詳細JSがブラウザに残っていても
    // 個別投稿の分岐を選ばない。
    return Object.freeze({
      version: 4,
      title,
      key: () => ''
    });
  })();