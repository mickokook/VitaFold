class ApiError(Exception):
    """带状态码的业务错误，对应 Node 侧 statusCode 错误。"""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


class ValidationError(ApiError):
    """请求数据格式错误，对应 Fastify 的 ZodError 处理。"""

    def __init__(self, issues: list[dict]):
        super().__init__(400, "提交的数据格式不正确")
        self.issues = issues
