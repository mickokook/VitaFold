import json
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

import asyncpg

from .config import DATABASE_URL

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS libraries (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  document JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS versions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  jd TEXT NOT NULL DEFAULT '',
  document JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS versions_user_updated ON versions(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS revisions (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS revisions_version_created ON revisions(version_id, created_at DESC);
ALTER TABLE versions ADD COLUMN IF NOT EXISTS current_branch_id TEXT;
ALTER TABLE revisions ADD COLUMN IF NOT EXISTS branch_id TEXT;
ALTER TABLE revisions ADD COLUMN IF NOT EXISTS parent_id TEXT;
ALTER TABLE revisions ADD COLUMN IF NOT EXISTS merge_parent_id TEXT;
CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  head_revision_id TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(version_id, name)
);
CREATE INDEX IF NOT EXISTS branches_version ON branches(version_id, is_default DESC, name);
INSERT INTO branches (id, version_id, user_id, name, is_default)
  SELECT 'branch-main-' || id, id, user_id, 'main', true FROM versions
  ON CONFLICT (version_id, name) DO NOTHING;
UPDATE revisions SET branch_id = 'branch-main-' || version_id WHERE branch_id IS NULL;
WITH ordered_revisions AS (
  SELECT id, LAG(id) OVER (PARTITION BY branch_id ORDER BY created_at, id) AS previous_id
  FROM revisions
)
UPDATE revisions SET parent_id = ordered_revisions.previous_id
FROM ordered_revisions
WHERE revisions.id = ordered_revisions.id AND revisions.parent_id IS NULL;
UPDATE versions SET current_branch_id = 'branch-main-' || id WHERE current_branch_id IS NULL;
UPDATE branches SET head_revision_id = (
  SELECT revisions.id FROM revisions
  WHERE revisions.version_id = branches.version_id AND revisions.branch_id = branches.id
  ORDER BY revisions.created_at DESC LIMIT 1
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  size BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ai_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  base_url TEXT NOT NULL,
  api_key_encrypted TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
"""


class DatabasePool:
    """连接池惰性代理：模块级导入在应用启动后才可用。"""

    _pool: asyncpg.Pool | None = None

    def __getattr__(self, name: str):
        if self._pool is None:
            raise RuntimeError("数据库连接池尚未初始化")
        return getattr(self._pool, name)


pool = DatabasePool()


async def init_pool() -> None:
    pool._pool = await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=10)


async def close_pool() -> None:
    if pool._pool is not None:
        await pool._pool.close()
        pool._pool = None


def json_param(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


async def init_database() -> None:
    await pool.execute(SCHEMA_SQL)


@asynccontextmanager
async def transaction() -> AsyncIterator[asyncpg.Connection]:
    assert pool._pool is not None
    async with pool._pool.acquire() as connection:
        async with connection.transaction():
            yield connection
