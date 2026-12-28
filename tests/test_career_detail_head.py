"""Exercise the actual preview SELECT with synthetic, in-memory data."""
import sqlite3
import unittest
from html.parser import HTMLParser
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi.responses import FileResponse, HTMLResponse
from starlette.datastructures import QueryParams

from scripts import career_detail_head as head


TEMPLATE = Path(__file__).resolve().parents[1] / "Career_detail.html"
PRIVATE = "DO_NOT_RENDER_PRIVATE_DATA"


class HeadParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = {}
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self.in_title = True
            self.tags.setdefault("title", []).append("")
        elif tag == "meta":
            key = attrs.get("property") or attrs.get("name")
            self.tags.setdefault(key, []).append(attrs.get("content"))
        elif tag == "link" and attrs.get("rel") == "canonical":
            self.tags.setdefault("canonical", []).append(attrs.get("href"))

    def handle_data(self, data):
        if self.in_title:
            self.tags["title"][-1] += data

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False


class PreviewTest(unittest.TestCase):
    def setUp(self):
        template = patch.object(head, "_FILE", TEMPLATE)
        template.start()
        self.addCleanup(template.stop)

        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE users(id INTEGER, username TEXT);
            CREATE TABLE job_experiences(id INTEGER, user_id INTEGER,
                                         company_name TEXT, is_private INTEGER);
            CREATE TABLE career_decisions(id INTEGER, user_id INTEGER,
                job_experience_id INTEGER, title TEXT, dilemma_text TEXT, result_text TEXT);
        """)
        for key, (title, company, dilemma, _) in head._CARDS.items():
            uid, did = map(int, key)
            self.db.execute("INSERT INTO users VALUES (?, ?)", (uid, PRIVATE))
            self.db.execute("INSERT INTO job_experiences VALUES (?, ?, ?, 0)",
                            (uid + 10, uid, company))
            self.db.execute("INSERT INTO career_decisions VALUES (?, ?, ?, ?, ?, ?)",
                            (did, uid, uid + 10, title, dilemma + PRIVATE, PRIVATE))
        # An unrelated story by the same author must never be selected.
        self.db.execute("INSERT INTO career_decisions VALUES (999, 17, 27, ?, ?, ?)",
                        (PRIVATE, PRIVATE, PRIVATE))

    def request(self, params, uid, did):
        # Mirror the driver's %s placeholders and dictionary cursor.
        cursor = Mock()

        def execute(sql, args):
            rows = self.db.execute(sql.replace("%s", "?"), args)
            cursor.fetchall.return_value = [dict(row) for row in rows]

        cursor.execute.side_effect = execute
        db = Mock()
        db.cursor.return_value = cursor
        connect = Mock(return_value=db)
        reads = []

        def authorizer(action, table, column, *_):
            if action == sqlite3.SQLITE_READ:
                reads.append((table, column))
            if action in (sqlite3.SQLITE_READ, sqlite3.SQLITE_SELECT):
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY

        self.db.set_authorizer(authorizer)
        try:
            response = head.detail_response(params, connect)
        finally:
            self.db.set_authorizer(None)
        connect.assert_called_once_with()
        db.cursor.assert_called_once_with(dictionary=True)
        cursor.execute.assert_called_once()
        self.assertEqual(cursor.execute.call_args[0][1], (uid, did))
        cursor.fetchall.assert_called_once_with()
        cursor.close.assert_called_once_with()
        db.close.assert_called_once_with()
        self.assertIn(("job_experiences", "is_private"), reads)
        self.assertNotIn(("career_decisions", "result_text"), reads)
        self.assertNotIn(("users", "username"), reads)
        return response

    def check_original(self, response):
        self.assertIsInstance(response, FileResponse)
        self.assertEqual(Path(response.path), TEMPLATE)

    def test_article_head_only(self):
        original = TEMPLATE.read_bytes().split(b"</head>", 1)[1]
        for key in [("17", "3"), ("25", "5")]:
            uid, did = key
            with self.subTest(key=key):
                query = "id={}&decision_id={}".format(uid, did)
                params = QueryParams("utm_source=note&" + query + "&answer=result_text&resume=login")
                response = self.request(params, int(uid), int(did))
                self.assertIsInstance(response, HTMLResponse)
                self.assertEqual(response.headers["cache-control"], "private, no-store")
                self.assertEqual(response.body.split(b"</head>", 1)[1], original)
                self.assertNotIn(PRIVATE.encode(), response.body)
                title, company, _, summary = head._CARDS[key]
                if uid == "17":
                    title += "｜選択当時の勤務先：" + company
                title += "｜Career GPS"
                canonical = "https://www.imnormal.jp/Career_detail.html?" + query
                parser = HeadParser()
                parser.feed(response.body.decode())
                parser.close()
                for tag, value in (("title", title), ("og:title", title),
                                   ("description", summary), ("og:description", summary),
                                   ("og:url", canonical), ("canonical", canonical)):
                    self.assertEqual(parser.tags[tag], [value])

    def test_unapproved_or_ambiguous_ids_do_not_query_database(self):
        for query in ("", "id=17", "decision_id=3", "id=17&decision_id=5",
                      "id=17&id=17&decision_id=3", "id=25&decision_id=3&decision_id=5",
                      "id=017&decision_id=3", "id=17&decision_id=3x", "id=&decision_id="):
            with self.subTest(query=query):
                load = Mock()
                self.check_original(head.detail_response(QueryParams(query), load))
                load.assert_not_called()

    def test_scope_visibility_and_editorial_changes(self):
        params = QueryParams("id=17&decision_id=3")
        for change in (
            "DELETE FROM users WHERE id=17",
            "DELETE FROM career_decisions WHERE id=3",
            "UPDATE career_decisions SET user_id=25 WHERE id=3",
            "UPDATE career_decisions SET id=33 WHERE id=3",
            "UPDATE career_decisions SET job_experience_id=NULL WHERE id=3",
            "UPDATE job_experiences SET user_id=25 WHERE id=27",
            "UPDATE job_experiences SET is_private=1 WHERE id=27",
            "UPDATE job_experiences SET is_private=NULL WHERE id=27",
            "UPDATE job_experiences SET company_name='非公開' WHERE id=27",
            "UPDATE career_decisions SET title='changed' WHERE id=3",
            "UPDATE career_decisions SET dilemma_text='changed' WHERE id=3",
            "UPDATE career_decisions SET dilemma_text=NULL WHERE id=3",
            "INSERT INTO career_decisions SELECT * FROM career_decisions WHERE id=3",
        ):
            with self.subTest(change=change):
                self.db.execute("SAVEPOINT edit")
                try:
                    self.db.execute(change)
                    response = self.request(params, 17, 3)
                    self.check_original(response)
                    self.assertIn("no-store", response.headers["cache-control"])
                finally:
                    self.db.execute("ROLLBACK TO edit")
                    self.db.execute("RELEASE edit")

    def test_database_failures(self):
        params = QueryParams("id=25&decision_id=5")
        for step in ("connect", "cursor", "execute", "fetchall"):
            with self.subTest(step=step), patch.object(head, "_LOG") as log:
                connect = Mock()
                db = connect.return_value
                cursor = db.cursor.return_value
                failing = {"connect": connect, "cursor": db.cursor,
                           "execute": cursor.execute, "fetchall": cursor.fetchall}[step]
                failing.side_effect = RuntimeError(PRIVATE)
                self.check_original(head.detail_response(params, connect))
                failing.assert_called_once()
                if step != "connect":
                    db.close.assert_called_once_with()
                if step in ("execute", "fetchall"):
                    cursor.close.assert_called_once_with()
                self.assertNotIn(PRIVATE, str(log.mock_calls))

    def test_incompatible_template(self):
        params = QueryParams("id=25&decision_id=5")
        with patch.object(Path, "read_bytes", return_value=b"<head></head><body></body>"), \
                patch.object(head, "_LOG"):
            self.check_original(self.request(params, 25, 5))
