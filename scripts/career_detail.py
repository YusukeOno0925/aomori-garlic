import smtplib
import ssl
from datetime import date as _date, datetime
from email.message import EmailMessage
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .register_user import get_db_connection
from .auth import User, get_current_user
from .email_config import MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM, MAIL_SERVER, MAIL_PORT
from config import environment, local_base_url, production_base_url


router = APIRouter()
CAREER_TALK_ADMIN_EMAIL = "imnormal0901@gmail.com"


def _get_career_talk_base_url():
    base_url = local_base_url if environment == "development" else production_base_url
    return str(base_url).rstrip("/")


def _send_career_talk_email(subject, recipient, body, label):
    if not recipient:
        return

    try:
        message = EmailMessage()
        message["Subject"] = subject
        message["From"] = MAIL_FROM
        message["To"] = recipient
        message.set_content(body)
        ssl_context = ssl.create_default_context()
        with smtplib.SMTP(MAIL_SERVER, MAIL_PORT, timeout=10) as server:
            server.ehlo()
            server.starttls(context=ssl_context)
            server.ehlo()
            server.login(MAIL_USERNAME, MAIL_PASSWORD)
            server.send_message(message)
        print(f"Career Talk email sent ({label}):", recipient)
    except Exception as error:
        # 通知が失敗しても、保存済みの申込は成功扱いとする。
        print(f"Career Talk email error ({label}):", error)


class CareerTalkRequestCreate(BaseModel):
    host_user_id: int
    decision_id: Optional[int] = None
    requester_name: str
    requester_email: str
    question_text: str
    preferred_schedule_text: Optional[str] = None


class CareerTalkHostUpdate(BaseModel):
    is_active: bool
    price_yen: int = 3000
    duration_minutes: int = 30
    host_message: Optional[str] = None


def _normalize_date(value):
    if value is None or value == "" or value == "0000-00-00":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, _date):
        return value
    try:
        return datetime.strptime(str(value), "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return None


def _endyear_label(value):
    day = _normalize_date(value)
    return day.year if day else "現時点"


def _date_to_iso(value):
    day = _normalize_date(value)
    return day.isoformat() if day else None


# 公開情報は許可した項目だけを返す。会員専用の本文は認証済みの経路に限定する。
_PUBLIC_DECISION_FIELDS = (
    "id", "job_experience_id", "role_history_id", "title", "decision_type",
    "company_name", "department", "position", "trigger_text", "dilemma_text",
    "priority_text",
)
_MEMBER_FIELDS = (
    "final_reason", "result_text", "unexpected_result", "learning_text",
    "same_choice_answer", "same_choice_reason", "advice_text",
)
_EXPERIENCE_FIELDS = (
    "start_reason", "first_job_feedback", "transition_type", "transition_story",
    "reason_for_job_change", "job_experience_feedback", "proudest_achievement",
    "failure_experience", "lesson_learned", "concerns",
)
_RESPONSE_HEADERS = {
    "Cache-Control": "private, no-store",
    "Vary": "Cookie, Authorization",
}


def _has_text(value):
    return value is not None and str(value).strip().lower() not in {
        "", "null", "none", "undefined", "n/a",
    }


def _decision(row, visible_jobs, *, member):
    item = {field: row.get(field) for field in _PUBLIC_DECISION_FIELDS}
    item["occurred_at"] = _date_to_iso(row.get("occurred_at"))
    if row.get("job_experience_id") not in visible_jobs:
        item.update(
            company_name="非公開" if row.get("job_experience_id") else None,
            department=None, position=None, role_history_id=None,
        )

    item["available_sections"] = [k for k in _MEMBER_FIELDS if _has_text(row.get(k))]
    if member:
        item.update({k: row.get(k) for k in _MEMBER_FIELDS})
    return item


def _value_or_na(value):
    return value if value is not None else "N/A"


def _company(job, roles):
    start = _normalize_date(job["work_start_period"])
    public = job["is_private"] == 0
    return {
        "id": job["id"],
        "name": job["company_name"] if public else "非公開",
        "position": job["position"] if public else None,
        "job_category": job["job_category"] if public else None,
        "startYear": start.year if start else None,
        "endYear": _endyear_label(job["work_end_period"]),
        "salary": _value_or_na(job["salary"]) if public else "N/A",
        "satisfaction_level": _value_or_na(job["satisfaction_level"]) if public else "N/A",
        "roles": roles if public else [],
    }


def _role(role):
    return {
        "id": role["id"],
        "department": role["department"],
        "position": role["position"],
        "job_category": role["job_category"],
        "job_sub_category": role["job_sub_category"],
        "start_period": _date_to_iso(role["start_period"]),
        "end_period": _date_to_iso(role["end_period"]),
        "salary": _value_or_na(role["salary_range"]),
        "satisfaction_level": _value_or_na(role["satisfaction_level"]),
        "display_order": role["display_order"],
    }


def _latest_category(jobs):
    if not jobs:
        return None
    latest = max(
        jobs,
        key=lambda job: (
            _normalize_date(job["work_end_period"]) is None,
            _normalize_date(job["work_end_period"]) or _date.max,
            _normalize_date(job["work_start_period"]) or _date.min,
        ),
    )
    return latest["job_category"] if latest["is_private"] == 0 else None


@router.get("/career-detail/{career_id}")
async def get_career_detail(career_id: int):
    # Cookie の有無にかかわらず公開用レスポンスを固定する。
    return _load_career_detail(career_id, member=False)


@router.get("/career-detail/{career_id}/member")
async def get_member_career_detail(
    career_id: int, current_user: User = Depends(get_current_user)
):
    if current_user is None or not current_user.id:
        raise HTTPException(status_code=401, detail="ログインが必要です。")
    return _load_career_detail(career_id, member=True)


def _load_career_detail(career_id, *, member):
    db = get_db_connection()
    cursor = None
    try:
        cursor = db.cursor(dictionary=True)
        # 旧形式の本文は会員表示時だけ読み出す。
        if member:
            cursor.execute(
                """
                SELECT u.id, u.username, u.birthdate,
                       c.start_reason, c.first_job_feedback,
                       t.transition_type, t.transition_story,
                       t.reason_for_job_change, t.job_experience_feedback,
                       a.proudest_achievement, a.failure_experience,
                       a.lesson_learned, a.concerns
                FROM users u
                LEFT JOIN career_start_point c ON u.id = c.user_id
                LEFT JOIN career_transitions t ON u.id = t.user_id
                LEFT JOIN career_achievements a ON u.id = a.user_id
                WHERE u.id = %s LIMIT 1
                """, (career_id,),
            )
        else:
            cursor.execute(
                """
                SELECT u.id, u.username, u.birthdate
                FROM users u WHERE u.id = %s LIMIT 1
                """, (career_id,),
            )
        user_data = cursor.fetchone()
        if not user_data:
            raise HTTPException(status_code=404, detail="Career not found")

        cursor.execute(
            """
            SELECT j.id, j.user_id, j.company_name, j.position, j.job_category,
                   j.salary, j.satisfaction_level, j.work_start_period,
                   j.work_end_period, j.is_private
            FROM job_experiences j WHERE j.user_id = %s
            """, (career_id,),
        )
        jobs = cursor.fetchall()
        visible_jobs = {job["id"] for job in jobs if job["is_private"] == 0}
        cursor.execute(
            """
            SELECT rh.id, rh.job_experience_id, rh.department, rh.position,
                   rh.job_category, rh.job_sub_category,
                   rh.start_period, rh.end_period,
                   rh.salary_range, rh.satisfaction_level, rh.display_order
            FROM role_histories rh
            INNER JOIN job_experiences je ON je.id = rh.job_experience_id
            WHERE je.user_id = %s AND je.is_private = 0
            ORDER BY je.work_start_period ASC, rh.display_order ASC,
                     rh.start_period ASC, rh.id ASC
            """, (career_id,),
        )
        roles_by_company = {}
        for role in cursor.fetchall():
            job_id = role["job_experience_id"]
            if job_id in visible_jobs:
                roles_by_company.setdefault(job_id, []).append(_role(role))

        cursor.execute(
            """
            SELECT cd.id, cd.job_experience_id, cd.role_history_id,
                   cd.title, cd.decision_type, cd.occurred_at,
                   cd.trigger_text, cd.dilemma_text, cd.priority_text,
                   cd.final_reason, cd.result_text, cd.unexpected_result,
                   cd.learning_text, cd.same_choice_answer,
                   cd.same_choice_reason, cd.advice_text,
                   je.company_name, rh.department, rh.position
            FROM career_decisions cd
            LEFT JOIN job_experiences je ON je.id = cd.job_experience_id
                AND je.user_id = cd.user_id AND je.is_private = 0
            LEFT JOIN role_histories rh ON rh.id = cd.role_history_id
                AND rh.job_experience_id = je.id
            WHERE cd.user_id = %s
            ORDER BY CASE WHEN cd.occurred_at IS NULL THEN 1 ELSE 0 END,
                     cd.occurred_at DESC, cd.id DESC
            """, (career_id,),
        )
        decisions = [
            _decision(row, visible_jobs, member=member) for row in cursor.fetchall()
        ]

        cursor.execute(
            """
            SELECT is_active, price_yen, duration_minutes, host_message
            FROM career_talk_hosts WHERE user_id = %s AND is_active = 1 LIMIT 1
            """, (career_id,),
        )
        host = cursor.fetchone()
        birthdate = _normalize_date(user_data["birthdate"])
        age = "N/A"
        if birthdate:
            today = _date.today()
            age = today.year - birthdate.year - (
                (today.month, today.day) < (birthdate.month, birthdate.day)
            )

        ordered = sorted(
            jobs,
            key=lambda job: _normalize_date(job["work_start_period"]) or _date.min,
        )
        data = {
            "view_scope": "member" if member else "guest",
            "user_id": user_data["id"],
            "name": user_data["username"],
            "age": age,
            "profession": _latest_category(jobs),
            "career_decisions": decisions,
            "career_talk": {
                "enabled": True,
                "price_yen": host["price_yen"],
                "duration_minutes": host["duration_minutes"],
                "host_message": host["host_message"],
            } if host else {"enabled": False},
            "career_experiences": {
                k: user_data.get(k) for k in _EXPERIENCE_FIELDS
            } if member else {},
            "companies": [
                _company(job, roles_by_company.get(job["id"], [])) for job in ordered
            ],
        }
        return JSONResponse(content=jsonable_encoder(data), headers=_RESPONSE_HEADERS)
    finally:
        if cursor is not None:
            cursor.close()
        db.close()


# ============================================================
# Career Talk Request
# ============================================================

@router.post("/career-talk/request")
async def create_career_talk_request(
    payload: CareerTalkRequestCreate,
    background_tasks: BackgroundTasks
):
    requester_name = (payload.requester_name or "").strip()
    requester_email = (payload.requester_email or "").strip()
    question_text = (payload.question_text or "").strip()
    preferred_schedule_text = (payload.preferred_schedule_text or "").strip()

    if not requester_name:
        raise HTTPException(status_code=400, detail="お名前を入力してください。")

    if not requester_email or "@" not in requester_email or len(requester_email) > 255:
        raise HTTPException(
            status_code=400,
            detail="メールアドレスを確認してください。"
        )

    if not question_text:
        raise HTTPException(
            status_code=400,
            detail="聞いてみたいことを入力してください。"
        )

    if len(question_text) > 2000:
        raise HTTPException(
            status_code=400,
            detail="聞いてみたいことは2000文字以内で入力してください。"
        )

    if len(preferred_schedule_text) > 500:
        raise HTTPException(
            status_code=400,
            detail="希望日時は500文字以内で入力してください。"
        )

    db = get_db_connection()
    cursor = None

    try:
        cursor = db.cursor(dictionary=True)

        # Career Talk受付中か確認
        cursor.execute(
            """
            SELECT
                cth.user_id,
                cth.price_yen,
                cth.duration_minutes,
                u.username AS host_username,
                u.email AS host_email
            FROM career_talk_hosts cth
            INNER JOIN users u
                ON u.id = cth.user_id
            WHERE cth.user_id = %s
            AND cth.is_active = 1
            LIMIT 1
            """,
            (payload.host_user_id,)
        )
        host = cursor.fetchone()

        if not host:
            raise HTTPException(
                status_code=400,
                detail="現在このユーザーはCareer Talkを受け付けていません。"
            )

        # DecisionとHostの紐付け確認
        decision = None
        if payload.decision_id is not None:
            cursor.execute(
                """
                SELECT
                    id,
                    title,
                    decision_type
                FROM career_decisions
                WHERE id = %s
                AND user_id = %s
                LIMIT 1
                """,
                (payload.decision_id, payload.host_user_id)
            )
            decision = cursor.fetchone()

            if not decision:
                raise HTTPException(
                    status_code=400,
                    detail="対象のCareer Storyを確認できませんでした。"
                )

        # 価格・時間はクライアントから受け取らず、career_talk_hosts側の値を保存する。
        cursor.execute(
            """
            INSERT INTO career_talk_requests (
                host_user_id,
                decision_id,
                requester_user_id,
                requester_name,
                requester_email,
                question_text,
                preferred_schedule_text,
                price_yen,
                duration_minutes,
                status
            )
            VALUES (
                %s,
                %s,
                NULL,
                %s,
                %s,
                %s,
                %s,
                %s,
                %s,
                'requested'
            )
            """,
            (
                payload.host_user_id,
                payload.decision_id,
                requester_name,
                requester_email,
                question_text,
                preferred_schedule_text or None,
                host["price_yen"],
                host["duration_minutes"]
            )
        )
        request_id = cursor.lastrowid
        db.commit()

        # Career Talk メール通知。メール送信に失敗しても申込はDBに残す。
        try:
            base_url = _get_career_talk_base_url()
            story_title = (
                (decision.get("title") if decision else None)
                or (decision.get("decision_type") if decision else None)
                or "Career Story"
            )
            preferred_schedule = preferred_schedule_text or "未指定"
            story_url = ""
            if payload.decision_id is not None:
                story_url = (
                    f"{base_url}/Career_detail.html"
                    f"?id={payload.host_user_id}"
                    f"&decision_id={payload.decision_id}"
                )
            mypage_url = f"{base_url}/Mypage.html"

            # Talk提供者へ
            host_body = f"""\
{host.get("host_username") or "Career Talk提供者"} 様

Career Talkの新しい申込が届きました。

【申込者】
名前：{requester_name}
メールアドレス：{requester_email}

【対象Career Story】
{story_title}
{story_url}

【聞いてみたいこと】
{question_text}

【希望日時】
{preferred_schedule}

【Career Talk】
{host["duration_minutes"]}分 / {host["price_yen"]:,}円

MyPageから申込内容をご確認ください。
{mypage_url}

申込ID：{request_id}

Imnormal
"""
            background_tasks.add_task(
                _send_career_talk_email,
                subject="[Imnormal] Career Talkの申込が届きました",
                recipient=host.get("host_email"),
                body=host_body,
                label="host"
            )

            # Imnormal運営へ
            admin_body = f"""\
Career Talkの新しい申込がありました。

【Talk提供者】
ユーザーID：{payload.host_user_id}
ユーザー名：{host.get("host_username") or "未設定"}
メールアドレス：{host.get("host_email") or "未設定"}

【申込者】
名前：{requester_name}
メールアドレス：{requester_email}

【対象Career Story】
{story_title}
{story_url}

【聞いてみたいこと】
{question_text}

【希望日時】
{preferred_schedule}

【Career Talk】
{host["duration_minutes"]}分 / {host["price_yen"]:,}円

申込ID：{request_id}

Imnormal
"""
            background_tasks.add_task(
                _send_career_talk_email,
                subject="[Imnormal運営] Career Talkの新規申込",
                recipient=CAREER_TALK_ADMIN_EMAIL,
                body=admin_body,
                label="admin"
            )

            # 申込者へ自動返信
            requester_body = f"""\
{requester_name} 様

Career Talkのお申し込みを受け付けました。

現時点では、
日程・決済はまだ確定していません。

本人へ受付可否を確認後、
改めてご連絡いたします。

【対象Career Story】
{story_title}

【聞いてみたいこと】
{question_text}

【希望日時】
{preferred_schedule}

【Career Talk】
{host["duration_minutes"]}分 / {host["price_yen"]:,}円

申込ID：{request_id}

Imnormal
"""
            background_tasks.add_task(
                _send_career_talk_email,
                subject="[Imnormal] Career Talkのお申し込みを受け付けました",
                recipient=requester_email,
                body=requester_body,
                label="requester"
            )

        except Exception as email_error:
            # DB保存済みの申込は成功扱い。
            print("Career Talk notification error:", email_error)

        return {
            "success": True,
            "request_id": request_id,
            "status": "requested"
        }

    except HTTPException:
        db.rollback()
        raise
    except Exception as error:
        db.rollback()
        print("Career Talk request error:", error)
        raise HTTPException(
            status_code=500,
            detail="Career Talkの申込を保存できませんでした。"
        )
    finally:
        if cursor is not None:
            cursor.close()
        db.close()


# ============================================================
# Career Talk - My Settings
# ============================================================

@router.get("/career-talk/me")
async def get_my_career_talk_settings(
    current_user: User = Depends(get_current_user)
):
    if current_user.id is None:
        raise HTTPException(status_code=401, detail="ログインが必要です。")

    db = get_db_connection()
    cursor = None
    try:
        cursor = db.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT
                is_active,
                price_yen,
                duration_minutes,
                host_message
            FROM career_talk_hosts
            WHERE user_id = %s
            LIMIT 1
            """,
            (current_user.id,)
        )
        host = cursor.fetchone()

        if not host:
            return {
                "enabled": False,
                "price_yen": 3000,
                "duration_minutes": 30,
                "host_message": ""
            }

        return {
            "enabled": bool(host["is_active"]),
            "price_yen": host["price_yen"],
            "duration_minutes": host["duration_minutes"],
            "host_message": host["host_message"] or ""
        }

    finally:
        if cursor is not None:
            cursor.close()
        db.close()


# ============================================================
# Career Talk - Save My Settings
# ============================================================

@router.post("/career-talk/me")
async def save_my_career_talk_settings(
    payload: CareerTalkHostUpdate,
    current_user: User = Depends(get_current_user)
):
    if current_user.id is None:
        raise HTTPException(status_code=401, detail="ログインが必要です。")

    if payload.price_yen < 0 or payload.price_yen > 100000:
        raise HTTPException(
            status_code=400,
            detail="料金を確認してください。"
        )

    if payload.duration_minutes not in (30, 45, 60):
        raise HTTPException(
            status_code=400,
            detail="時間を確認してください。"
        )

    host_message = (payload.host_message or "").strip()
    if len(host_message) > 500:
        raise HTTPException(
            status_code=400,
            detail="話せることは500文字以内で入力してください。"
        )

    db = get_db_connection()
    cursor = None
    try:
        cursor = db.cursor()
        cursor.execute(
            """
            INSERT INTO career_talk_hosts (
                user_id,
                is_active,
                price_yen,
                duration_minutes,
                host_message
            )
            VALUES (
                %s, %s, %s, %s, %s
            )
            ON DUPLICATE KEY UPDATE
                is_active = VALUES(is_active),
                price_yen = VALUES(price_yen),
                duration_minutes = VALUES(duration_minutes),
                host_message = VALUES(host_message)
            """,
            (
                current_user.id,
                1 if payload.is_active else 0,
                payload.price_yen,
                payload.duration_minutes,
                host_message or None
            )
        )
        db.commit()
        return {
            "success": True,
            "enabled": payload.is_active,
            "price_yen": payload.price_yen,
            "duration_minutes": payload.duration_minutes,
            "host_message": host_message
        }

    except HTTPException:
        db.rollback()
        raise
    except Exception as error:
        db.rollback()
        print("Career Talk settings save error:", error)
        raise HTTPException(
            status_code=500,
            detail="Career Talkの設定を保存できませんでした。"
        )
    finally:
        if cursor is not None:
            cursor.close()
        db.close()


# ============================================================
# Career Talk - My Requests
# ============================================================

@router.get("/career-talk/me/requests")
async def get_my_career_talk_requests(
    current_user: User = Depends(get_current_user)
):
    if current_user.id is None:
        raise HTTPException(status_code=401, detail="ログインが必要です。")

    db = get_db_connection()
    cursor = None
    try:
        cursor = db.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT
                ctr.id, ctr.decision_id,
                ctr.requester_name, ctr.requester_email,
                ctr.question_text,
                ctr.preferred_schedule_text,
                ctr.price_yen, ctr.duration_minutes,
                ctr.status,
                ctr.created_at,
                cd.title AS decision_title,
                cd.decision_type
            FROM career_talk_requests ctr
            LEFT JOIN career_decisions cd
                ON cd.id = ctr.decision_id
                AND cd.user_id = ctr.host_user_id
            WHERE ctr.host_user_id = %s
            ORDER BY
                ctr.created_at DESC,
                ctr.id DESC
            """,
            (current_user.id,)
        )
        requests = cursor.fetchall()
        for request in requests:
            created_at = request.get("created_at")
            if created_at is not None:
                request["created_at"] = created_at.isoformat()

        return {
            "count": len(requests),
            "requests": requests
        }

    finally:
        if cursor is not None:
            cursor.close()
        db.close()