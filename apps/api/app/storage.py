import os
import re
from pathlib import Path

from .config import LOCAL_STORAGE_DIR, S3

_local_directory = Path(os.path.abspath(LOCAL_STORAGE_DIR))

_s3_client = None
if S3["bucket"]:
    import boto3
    from botocore.config import Config

    _s3_client = boto3.client(
        "s3",
        endpoint_url=S3["endpoint"],
        region_name=S3["region"],
        aws_access_key_id=S3["access_key_id"],
        aws_secret_access_key=S3["secret_access_key"],
        config=Config(s3={"addressing_style": "path"}),
    )


async def init_storage() -> None:
    if _s3_client is None:
        _local_directory.mkdir(parents=True, exist_ok=True)
        return
    try:
        _s3_client.head_bucket(Bucket=S3["bucket"])
    except Exception:
        _s3_client.create_bucket(Bucket=S3["bucket"])


def _local_path(key: str) -> Path:
    safe_key = re.sub(r"[^a-zA-Z0-9._-]", "_", key)
    return _local_directory / safe_key


async def put_file(key: str, body: bytes, content_type: str) -> None:
    if _s3_client is not None:
        extra = {} if S3["endpoint"] else {"ServerSideEncryption": "AES256"}
        _s3_client.put_object(Bucket=S3["bucket"], Key=key, Body=body, ContentType=content_type, **extra)
        return
    path = _local_path(key)
    with open(path, "xb") as handle:
        handle.write(body)


async def get_file(key: str) -> bytes:
    if _s3_client is not None:
        response = _s3_client.get_object(Bucket=S3["bucket"], Key=key)
        return response["Body"].read()
    return _local_path(key).read_bytes()


async def delete_file(key: str) -> None:
    if _s3_client is not None:
        _s3_client.delete_object(Bucket=S3["bucket"], Key=key)
        return
    try:
        _local_path(key).unlink()
    except FileNotFoundError:
        pass
