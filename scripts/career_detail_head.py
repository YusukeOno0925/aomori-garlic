"""初期HTMLの見出しを公開済みの運営2記事に限って設定する。"""
import logging
import re
from contextlib import closing
from html import escape
from pathlib import Path

from fastapi.responses import FileResponse, HTMLResponse

_LOG = logging.getLogger(__name__)
_FILE = Path("Career_detail.html")
# 記事名、当時の勤務先、迷いの冒頭、公開条件が合致する場合だけ使う。
# 本人の回答、職歴、学歴、リクエスト文字列から紹介文を生成しない。
_CARDS = {
    ("17", "3"): (
        "居心地の良い職場を離れ、収入と経験の幅を求めてコンサルへ転職",
        "日立製作所",
        "最も迷ったのは、非常に居心地の良い職場を離れてまで、収入を優先してよいのかということです。",
        "日立製作所からコンサルへ。収入を上げたい気持ちと、一緒に働く人に恵まれた職場を離れる不安。転職を決める前に何を大切にしたのかをたどります。",
    ),
    ("25", "5"): (
        "自動車メーカーのエンジニアからコンサルへ｜社内異動と迷い、成長を求めた転職",
        "国内大手自動車メーカー",
        "社内の企画部門への異動か、コンサルへの転職か。",
        "自動車メーカーで開発を担当し、次は何を作るかを決める仕事に関わりたい。社内公募とコンサルへの転職を比べたエンジニアの体験談です。",
    ),
}


def _card(key, connect):
    # career_detail._decision と同じ本人・職歴の公開条件を維持する。
    # 当時の社名の一致も必要なので、職歴の紐付かない記事には適用しない。
    uid, did = key
    with closing(connect()) as db, closing(db.cursor(dictionary=True)) as cursor:
        cursor.execute(
            """
            SELECT cd.user_id, cd.id, cd.title, cd.dilemma_text,
                   je.company_name, je.is_private
            FROM career_decisions cd
            INNER JOIN users u ON u.id = cd.user_id
            INNER JOIN job_experiences je ON je.id = cd.job_experience_id
                AND je.user_id = cd.user_id AND je.is_private = 0
            WHERE cd.user_id = %s AND cd.id = %s
            LIMIT 2
            """,
            (int(uid), int(did)),
        )
        rows = cursor.fetchall()
    if len(rows) != 1:
        return None
    item = rows[0]
    if (str(item.get("user_id")) != uid or str(item.get("id")) != did
            or item.get("is_private") != 0):
        return None
    title, company, dilemma, summary = _CARDS[key]
    text = item.get("dilemma_text")
    if (item.get("title") != title or item.get("company_name") != company
            or not isinstance(text, str) or not text.strip().startswith(dilemma)):
        return None
    if len(title) + len(company) <= 41 and company not in title:
        title += "｜選択当時の勤務先：" + company
    canonical = "https://www.imnormal.jp/Career_detail.html?id={}&decision_id={}".format(uid, did)
    return title + "｜Career GPS", summary, canonical


def _render(src, title, summary, canonical):
    head, end, body = src.partition("</head>")
    if not end:
        return None

    def put(pattern, value, attribute=False):
        nonlocal head
        content = escape(value, quote=True)
        if attribute:
            content = ' href="' + content + '"'
        head, count = re.subn(pattern, lambda m: m[1] + content + m[2], head)
        if count != 1:
            raise ValueError("unexpected detail template")

    put(r'(<title id="career-detail-page-title">)[^<]*(</title>)', title)
    for name, value in (("meta-description", summary), ("og-description", summary),
                        ("og-url", canonical), ("og-title", title)):
        put(r'(<meta\s+id="career-detail-' + name + r'"[^<>]*?\bcontent=")[^"]*(")', value)
    put(r'(<link\s+id="career-detail-canonical"\s+rel="canonical")\s*(>)',
        canonical, attribute=True)
    return head + end + body


def detail_response(params, connect):
    # FastAPI runs this synchronous route off the event loop.
    ids, decisions = params.getlist("id"), params.getlist("decision_id")
    key = (ids[0], decisions[0]) if len(ids) == len(decisions) == 1 else None
    if key not in _CARDS:
        return FileResponse(_FILE)
    headers = {"Cache-Control": "private, no-store"}
    try:
        card = _card(key, connect)
        if card:
            html = _render(_FILE.read_bytes().decode("utf-8"), *card)
            if html:
                return HTMLResponse(html, headers=headers)
    except Exception as exc:
        _LOG.warning("Detail preview skipped (%s)", type(exc).__name__)
    return FileResponse(_FILE, headers=headers)
