// ホームと一覧で共通の経歴表示。写真・手入力の見出しは不要。
window.CareerJourney = (() => {
  'use strict';

  const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');
  const yes = value => /^(1|true|yes)$/i.test(clean(value));
  const placeholder = /^(?:非公開|非開示|不明|なし|未設定|未入力|未登録|null|undefined|none|n\/a|[-ー―]+)(?:\s*(?:入学|入社))?$/i;

  // APIごとに label と stage、入学・入社の付与の有無が異なる。
  function allowed(item) {
    if (!item || typeof item !== 'object' || yes(item.is_private) || yes(item.hide_company) ||
        yes(item.company_is_private) || yes(item.hide_institution) ||
        ('is_public' in item && !yes(item.is_public))) return false;
    return true;
  }

  const labelsOf = item => [item.stage, item.label, item.name].map(clean).filter(Boolean);

  function visible(item) {
    if (!allowed(item)) return false;
    const labels = labelsOf(item);
    return labels.length > 0 && !labels.some(value => placeholder.test(value));
  }

  // サーバーが社名のみを伏せた入社記録に限定。非公開の学歴や行全体は対象外。
  // 別名フィールドに実名が混在する不整合な行も除外する。
  function maskedJob(item) {
    if (!allowed(item) || (item.type && item.type !== 'company')) return false;
    const labels = labelsOf(item);
    return labels.length > 0 &&
      labels.every(label => /^非公開(?:\s*入社)?$/.test(label)) &&
      (item.type === 'company' || labels.some(label => label.endsWith('入社')));
  }

  function normalize(stages) {
    const unique = new Map();
    for (const item of Array.isArray(stages) ? stages : []) {
      const masked = maskedJob(item);
      if (!masked && !visible(item)) continue;
      const value = masked ? '社名非公開 入社' : clean(item.stage) || clean(item.label) || clean(item.name);
      const suffix = value.match(/\s*(入社|入学)$/);
      const action = suffix?.[1] ||
        (item.type === 'company' ? '入社' : item.type === 'education' ? '入学' : '');
      const name = suffix ? value.slice(0, suffix.index).trim() : value;
      if (!name || placeholder.test(name)) continue;
      const raw = clean(item.year ?? item.startYear ?? item.start_year).normalize('NFKC');
      const year = raw.match(/^([1-9]\d{3})年?$/)?.[1] || '';
      unique.set(JSON.stringify([year, action, name]), { year, action, name, masked });
    }
    // 同じ年の前後関係は推測しない。年のない経歴は別に示す。
    return [...unique.values()].sort((a, b) => (+a.year || Infinity) - (+b.year || Infinity));
  }

  function select(stages, limit, hit) {
    const positions = new Set();
    const last = stages.length - 1;
    const add = index => {
      if (index >= 0 && positions.size < limit) positions.add(index);
    };
    // 一覧は検索語に一致する所属を優先。通常は最初と直近の経歴を残す。
    stages.forEach((stage, i) => { if (hit(stage)) add(i); });
    add(0);
    // 年のない所属が複数あっても、直近と分かる経歴を残す。
    const newest = stages.filter(stage => stage.year).length - 1;
    for (let i = newest; i >= 0 && positions.size < limit; i--) add(i);
    for (let i = last; i >= 0 && positions.size < limit; i--) add(i);
    return [...positions].sort((a, b) => a - b);
  }

  function element(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function render(source, { limit = 3, matches = () => false, milestone = '' } = {}) {
    const stages = normalize(source);
    if (!stages.length) return null;

    const hit = stage => !stage.masked && matches(stage.name);
    const positions = select(stages, limit, hit);
    const section = element('div', 'career-journey');
    const heading = element('div', 'cj-heading');
    heading.append(element('span', 'cj-label', '経歴'));
    if (positions.length < stages.length) {
      heading.append(element('span', 'cj-subset', `経歴${stages.length}件のうち${positions.length}件`));
    }
    section.append(heading);

    const dated = positions.filter(i => stages[i].year);
    const hasMatch = positions.some(i => hit(stages[i]));
    const long = dated.some(i => [...stages[i].name].length > 18);
    if (dated.length) {
      const line = element('ol', 'cj-line' + (long ? ' cj-long' : ''));
      line.setAttribute('aria-label', '経歴を古い順に表示');
      dated.forEach((index, n) => {
        const { year, action, name } = stages[index];
        const item = element('li', 'cj-point');
        if ([...name].length > 12) item.classList.add('cj-wide');
        if (hasMatch ? hit(stages[index]) : n === dated.length - 1) item.classList.add('cj-accent');
        if (dated[n + 1] > index + 1) item.classList.add('cj-gap');
        const date = element('span', 'cj-date', year + '年');
        if (action) date.append(element('span', 'cj-action', action));
        const dot = element('span', 'cj-dot');
        dot.setAttribute('aria-hidden', 'true');
        // 法人格などの短い語の途中では改行しない。表記そのものは変えない。
        const ending = name.match(/(株式会社|合同会社|有限会社|大学院)$/)?.[1];
        const place = element('span', 'cj-place', ending ? name.slice(0, -ending.length) : name);
        if (ending) place.append(element('span', 'cj-ending', ending));
        item.append(date, dot, place);
        line.append(item);
      });
      section.append(line);
    }

    for (const i of positions) {
      const { year, name, action } = stages[i];
      if (year) continue;
      const extra = element('p', 'cj-extra', '時期未記載');
      extra.append(element('span', hit(stages[i]) ? 'cj-accent' : '', [name, action].filter(Boolean).join(' ')));
      section.append(extra);
    }
    if (milestone) section.append(element('p', 'cj-extra', milestone));
    return section;
  }

  return Object.freeze({ visible, maskedJob, render });
})();
