import logging

import os
from dotenv import load_dotenv
from fastapi import FastAPI, Form, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.security import OAuth2PasswordRequestForm
from datetime import timedelta
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from scripts.register_user import (
    register_user_to_db,
    get_db_connection,
    DuplicateRegistrationError,
    RegistrationInputError,
    RegistrationBusyError,
)
from scripts.get_user_info import router as get_user_info_router
from scripts.update_user_info import router as update_user_info_router
from scripts.auth import authenticate_user, create_access_token, get_current_user, ACCESS_TOKEN_EXPIRE_MINUTES, get_token_from_request
from fastapi.responses import JSONResponse
from scripts.email_config import fast_mail, EmailSchema
from scripts.recent_stories import router as recent_stories_router
from scripts.popular_stories import router as popular_stories_router
from scripts.similar_stories import router as similar_stories_router
from scripts.career_overview import router as career_overview_router
from scripts.career_detail import router as career_detail_router
from scripts.career_detail_head import detail_response
from scripts.board import router as board_router
from scripts.reply_routes import router as reply_router
from scripts.comments import router as comments_router
from scripts.online_status import router as online_status_router
from scripts.online_status import update_last_active  # ミドルウェア関数をインポート
from scripts.password_reset import router as password_reset_router
from scripts.auth import router as auth_router
from scripts.career_path import router as career_path_router
from scripts.announcements import router as announcements_router
from scripts.metrics import router as metrics_router
from scripts.career_decisions import router as career_decisions_router
from scripts.career_ai import router as career_ai_router
from scripts.career_story_previews import router as career_story_previews_router
from scripts.career_stories_by_theme import router as career_stories_by_theme_router
from fastapi_mail import MessageSchema
from config import environment, local_base_url, production_base_url

# ロギングの設定
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

load_dotenv()

app = FastAPI()

# 静的ファイルの提供（html、css、jsなど）
app.mount("/css", StaticFiles(directory="css"), name="css")
app.mount("/js", StaticFiles(directory="js"), name="js")
app.mount("/images", StaticFiles(directory="images"), name="images")
app.mount("/data", StaticFiles(directory="data"), name="data")

# ルーターの登録
app.include_router(get_user_info_router)
app.include_router(update_user_info_router)
app.include_router(recent_stories_router)
app.include_router(popular_stories_router)
app.include_router(similar_stories_router)
app.include_router(career_overview_router)
app.include_router(career_detail_router)
app.include_router(board_router)
app.include_router(reply_router)
app.include_router(comments_router)
app.include_router(online_status_router)
app.include_router(auth_router)
app.include_router(password_reset_router)
app.include_router(career_path_router)
app.include_router(announcements_router)
app.include_router(metrics_router)
app.include_router(career_decisions_router)
app.include_router(career_ai_router)
app.include_router(career_story_previews_router)
app.include_router(career_stories_by_theme_router)

# CORSの設定
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        local_base_url if environment == "development" else production_base_url
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ミドルウェアをアプリケーションに追加
app.middleware("http")(update_last_active)

# トップページのルート
@app.get("/")
async def read_root():
    return FileResponse("Home.html")

@app.head("/")
async def read_root_head():
    return Response(status_code=200)

# ユーザー登録のエンドポイント
@app.post("/register/")
async def register_user(
    username: str = Form(...),
    email: str = Form(...),
    password: str = Form(...),
):
    username = username.strip()
    email = email.strip()

    try:
        await run_in_threadpool(
            register_user_to_db,
            username,
            email,
            password,
        )

    except DuplicateRegistrationError as error:
        return JSONResponse(
            {"message": str(error)},
            status_code=409,
        )

    except RegistrationInputError as error:
        return JSONResponse(
            {"message": str(error)},
            status_code=400,
        )

    except RegistrationBusyError as error:
        return JSONResponse(
            {"message": str(error)},
            status_code=503,
            headers={"Retry-After": "10"},
        )

    except Exception as error:
        logger.error(
            "新規登録でエラーが発生しました（%s）。",
            type(error).__name__,
        )

        return JSONResponse(
            {
                "message":
                    "サーバーエラーが発生しました。"
                    "時間をおいてお試しください。"
            },
            status_code=500,
        )

    # この時点でアカウントの登録は完了しています。
    response = JSONResponse(
        {"message": "登録が完了しました。"},
        status_code=201,
    )

    db = None

    try:
        db = get_db_connection()
        user = await authenticate_user(
            db,
            email,
            password,
        )

        if user:
            access_token = create_access_token(
                data={"sub": user.email},
                expires_delta=timedelta(
                    minutes=ACCESS_TOKEN_EXPIRE_MINUTES
                ),
            )

            response.set_cookie(
                key="access_token",
                value=access_token,
                httponly=True,
            )

    except Exception as error:
        logger.warning(
            "登録は完了しましたが、"
            "自動ログインに失敗しました（%s）。",
            type(error).__name__,
        )

    finally:
        if db is not None:
            try:
                db.close()
            except Exception:
                logger.warning(
                    "自動ログイン用のDB接続終了に失敗しました。"
                )

    return response

class EmailPasswordRequestForm:
    def __init__(self, email: str = Form(...), password: str = Form(...)):
        self.email = email
        self.password = password

# トークン取得のエンドポイント（ログイン処理）
@app.post("/login/")
async def login_for_access_token(form_data: EmailPasswordRequestForm = Depends()):
    db = get_db_connection()
    user = await authenticate_user(db, email=form_data.email, password=form_data.password)
    if not user:
        raise HTTPException(
            status_code=400,
            detail="メールアドレスまたはパスワードが正しくありません。",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.email}, expires_delta=access_token_expires
    )
    response = RedirectResponse(url="/Home.html", status_code=303)
    response.set_cookie(key="access_token", value=access_token, httponly=True)
    return response

@app.get("/check-login-status/")
async def check_login_status(current_user: dict = Depends(get_current_user)):
    # current_userが存在すればログインしている状態
    if current_user:
        return {"is_logged_in": True}
    else:
        raise HTTPException(status_code=401, detail="Not logged in")

@app.post("/send-contact/")
async def send_contact(name: str = Form(...), email: str = Form(...), message: str = Form(...)):
    email_data = EmailSchema(
        email=email,
        subject="お問い合わせ",
        message=f"名前: {name}\nメールアドレス: {email}\n\nメッセージ:\n{message}"
    )
    try:
        message = MessageSchema(
            subject=email_data.subject,
            recipients=["godyusuke.0205earth@gmail.com"],
            body=email_data.message,
            subtype="html"
        )
        await fast_mail.send_message(message)
        return {"message": "お問い合わせが送信されました"}
    except Exception as e:
        print(f"Error sending email: {e}")
        return {"message": "お問い合わせの送信に失敗しました"}


@app.post("/logout/")
async def logout():
    response = RedirectResponse(url="/Login.html", status_code=303)
    response.delete_cookie("access_token", path="/")
    return response


# ホームページのエンドポイント
@app.get("/Home.html")
async def home():
    return FileResponse("Home.html")

# ユーザー登録ページのエンドポイント
@app.get("/Register.html")
async def register():
    return FileResponse("Register.html")

# ログインページのエンドポイント
@app.get("/Login.html")
async def login():
    return FileResponse("Login.html")

# キャリア概要ページのエンドポイント
@app.get("/Career_overview.html")
async def career_overview():
    return FileResponse("Career_overview.html")

# キャリア詳細ページのエンドポイント
@app.get("/Career_detail.html")
def career_detail(request: Request):
    return detail_response(request.query_params, get_db_connection)

# キャリアパスページへのエンドポイント
@app.get("/Career_path.html")
async def career_path():
    return FileResponse("Career_path.html")

# お知らせページへのエンドポイント
@app.get("/Announcements.html")
async def announcements_page():
    return FileResponse("Announcements.html")

# コンタクトページへのエンドポイント
@app.get("/Contact.html")
async def contact():
    return FileResponse("Contact.html")

# マイページのエンドポイント
@app.get("/Mypage.html")
async def mypage(request: Request):
    try:
        # トークンをデバッグ用にログに出力
        token = await get_token_from_request(request)

        current_user = await get_current_user(token=token)

    except HTTPException as e:
        logger.error(f"認証エラー: {e.detail}")
        # 認証エラーが発生した場合、ログイン画面にリダイレクト
        return RedirectResponse(url="/Login.html")
    
    # 認証に成功した場合はマイページを表示
    return FileResponse("Mypage.html")

# 統計ページへのエンドポイント
@app.get("/Stats.html")
async def stats():
    return FileResponse("Stats.html")

# board.htmlを返すエンドポイント
@app.get("/Board.html")
async def board_page():
    return FileResponse("Board.html")

# Forgot_password.html のエンドポイントを追加
@app.get("/Forgot_password.html")
async def forgot_password():
    return FileResponse("Forgot_password.html")

# Reset_password.html のエンドポイントを追加
@app.get("/Reset_password.html")
async def reset_password():
    return FileResponse("Reset_password.html")


@app.get("/get-environment")
async def get_environment():
    base_url = local_base_url if environment == "development" else production_base_url
    return JSONResponse({"environment": environment, "base_url": base_url})

@app.get("/Career_decisions.html")
async def career_decisions_page():
    return FileResponse("Career_decisions.html")

@app.get("/Career_decision_edit.html")
async def career_decision_edit_page():
    return FileResponse("Career_decision_edit.html")

# 各ユーザのプロフィール回数の表示に用いる
@app.post("/increment-profile-view/{user_id}")
async def increment_profile_view(user_id: int):
    db = get_db_connection()  # データベース接続を取得
    try:
        cursor = db.cursor()
        
        # profile_viewsテーブルに挿入/更新
        cursor.execute("""
            INSERT INTO profile_views (user_id, view_count, last_viewed_at)
            VALUES (%s, 1, NOW())
            ON DUPLICATE KEY UPDATE view_count = view_count + 1, last_viewed_at = NOW()
        """, (user_id,))  # user_idに基づいてインクリメント処理
        
        db.commit()  # データベースの変更をコミット
        return {"message": "Profile view incremented"}
    
    except Exception as e:
        print(f"Error incrementing profile view: {e}")
        raise HTTPException(status_code=500, detail="Failed to increment profile view")
    
    finally:
        cursor.close()
        db.close()