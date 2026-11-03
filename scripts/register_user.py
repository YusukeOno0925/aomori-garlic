import hashlib
import logging

import mysql.connector
from passlib.context import CryptContext

from config import db_host, db_user, db_password, db_name, db_port


logger = logging.getLogger(__name__)

pwd_context = CryptContext(
    schemes=["bcrypt"],
    deprecated="auto",
    bcrypt__rounds=10,
)


class DuplicateRegistrationError(ValueError):
    pass


class RegistrationInputError(ValueError):
    pass


class RegistrationBusyError(RuntimeError):
    pass


def get_db_connection():
    return mysql.connector.connect(
        host=db_host,
        user=db_user,
        password=db_password,
        database=db_name,
        port=db_port,
    )


def get_password_hash(password):
    return pwd_context.hash(password)


def register_user_to_db(username: str, email: str, password: str):
    username = username.strip()
    email = email.strip()

    if not username or not email or not password:
        raise RegistrationInputError(
            "ユーザー名・メール・パスワードを入力してください。"
        )

    if len(username) > 255 or len(email) > 255:
        raise RegistrationInputError(
            "ユーザー名・メールは255文字以内で入力してください。"
        )

    lock_name = "imnormal.register." + hashlib.sha256(
        str(db_name).encode("utf-8")
    ).hexdigest()[:32]

    connection = get_db_connection()
    cursor = None
    locked = False

    try:
        cursor = connection.cursor(buffered=True)

        cursor.execute(
            "SELECT GET_LOCK(%s, %s)",
            (lock_name, 10),
        )
        result = cursor.fetchone()

        if not result or result[0] != 1:
            raise RegistrationBusyError(
                "登録処理が混み合っています。"
                "少し待ってからお試しください。"
            )

        locked = True

        cursor.execute(
            "SELECT 1 FROM users WHERE username = %s LIMIT 1",
            (username,),
        )

        if cursor.fetchone() is not None:
            raise DuplicateRegistrationError(
                "このユーザー名は既に使用されています。"
            )

        cursor.execute(
            """
            SELECT 1
            FROM users
            WHERE LOWER(TRIM(email)) = LOWER(%s)
            LIMIT 1
            """,
            (email,),
        )

        if cursor.fetchone() is not None:
            raise DuplicateRegistrationError(
                "このメールアドレスは登録済みです。"
                "ログインをご利用ください。"
            )

        hashed_password = get_password_hash(password)

        cursor.execute(
            """
            INSERT INTO users (username, email, password)
            VALUES (%s, %s, %s)
            """,
            (username, email, hashed_password),
        )

        connection.commit()

    except Exception as error:
        try:
            connection.rollback()
        except Exception:
            logger.warning(
                "登録処理のロールバックに失敗しました。"
            )

        if (
            isinstance(error, mysql.connector.IntegrityError)
            and error.errno == 1062
        ):
            raise DuplicateRegistrationError(
                "入力内容が既存の登録と重複しています。"
            ) from error

        raise

    finally:
        if cursor is not None:
            if locked:
                try:
                    cursor.execute(
                        "SELECT RELEASE_LOCK(%s)",
                        (lock_name,),
                    )
                    cursor.fetchone()
                except Exception:
                    logger.warning(
                        "登録処理のロック解放に失敗しました。"
                        "接続を終了します。"
                    )

            try:
                cursor.close()
            except Exception:
                logger.warning(
                    "登録処理のカーソル終了に失敗しました。"
                )

        try:
            connection.close()
        except Exception:
            logger.warning(
                "登録処理のDB接続終了に失敗しました。"
            )