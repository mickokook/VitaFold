import re

from fastapi import APIRouter, Depends, Request

from ..body import read_json
from ..db import json_param, pool, transaction
from ..deps import require_user, to_user, user_by_id
from ..errors import ApiError
from ..schemas import Validator, create_demo_library, validate_object
from ..security import hash_password, issue_token, verify_password
from ..utils import make_id

router = APIRouter()

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")


def _auth_body(v: Validator, data: dict, with_name: bool) -> dict:
    email = v.string(data, "email", (), max_len=300)
    password = v.string(data, "password", (), min_len=8, max_len=200)
    if email and not EMAIL_PATTERN.match(email):
        v.add(("email",), "Invalid email", "invalid_string")
    body = {"email": email.lower(), "password": password}
    if with_name:
        body["name"] = v.string(data, "name", (), max_len=120, default="")
    return body


@router.post("/auth/register")
async def register(request: Request):
    payload = await read_json(request)
    body = validate_object(payload, lambda v, data: _auth_body(v, data, True))
    if await pool.fetchrow("SELECT id FROM users WHERE email = $1", body["email"]) is not None:
        raise ApiError(409, "该邮箱已注册")
    user_id = make_id("user")
    password_hash = hash_password(body["password"])
    async with transaction() as conn:
        row = await conn.fetchrow(
            "INSERT INTO users (id, email, password_hash, name) VALUES ($1, $2, $3, $4) RETURNING *",
            user_id,
            body["email"],
            password_hash,
            body["name"],
        )
        await conn.execute(
            "INSERT INTO libraries (user_id, document) VALUES ($1, $2)",
            user_id,
            json_param(create_demo_library()),
        )
    user = to_user(row)
    return {"token": issue_token(user["id"], user["email"]), "user": user}


@router.post("/auth/login")
async def login(request: Request):
    payload = await read_json(request)
    body = validate_object(payload, lambda v, data: _auth_body(v, data, False))
    row = await pool.fetchrow("SELECT * FROM users WHERE email = $1", body["email"])
    if row is None or not verify_password(body["password"], row["password_hash"]):
        raise ApiError(401, "邮箱或密码不正确")
    user = to_user(row)
    return {"token": issue_token(user["id"], user["email"]), "user": user}


protected = APIRouter(dependencies=[Depends(require_user)])


@protected.get("/auth/me")
async def me(user_id: str = Depends(require_user)):
    return {"user": await user_by_id(user_id)}
