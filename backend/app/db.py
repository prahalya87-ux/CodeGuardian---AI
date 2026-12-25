import pymysql
from pymysql.cursors import DictCursor
from flask import current_app


def get_conn():
    c = current_app.config
    return pymysql.connect(
        host=c["DB_HOST"], port=c["DB_PORT"], user=c["DB_USER"],
        password=c["DB_PASSWORD"], database=c["DB_NAME"],
        cursorclass=DictCursor, autocommit=True, charset="utf8mb4",
    )


def query(sql, params=None, one=False):
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params or ())
            rows = cur.fetchall()
            return (rows[0] if rows else None) if one else rows
    finally:
        conn.close()


def execute(sql, params=None):
    """Runs INSERT/UPDATE/DELETE; returns last inserted id."""
    conn = get_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params or ())
            return cur.lastrowid
    finally:
        conn.close()
