"""C4：除 204、二进制下载和健康检查外，所有 HTTP 端点必须有 response_model。"""

from fastapi.routing import APIRoute

from app.main import app


def _walk(routes):
    for route in routes:
        if isinstance(route, APIRoute):
            yield route
        elif type(route).__name__ == "_IncludedRouter":
            yield from _walk(route.original_router.routes)


def _is_binary_or_no_content(route: APIRoute) -> bool:
    if route.status_code in (204, 304):
        return True
    if route.path == "/health":
        return True
    if route.path.endswith("/download"):
        return True
    return "/avatar/" in route.path


def test_every_json_endpoint_declares_a_response_model() -> None:
    missing = [
        f"{sorted(route.methods)} {route.path} -> {route.status_code}"
        for route in _walk(app.routes)
        if route.response_model is None and not _is_binary_or_no_content(route)
    ]
    assert not missing, "以下 JSON 端点缺少 response_model：\n" + "\n".join(missing)


def test_from_aliases_keep_the_public_field_name() -> None:
    from app.schemas_personal import AgendaOut
    from app.schemas_work import AvailabilityOut, DependencyEdgeOut

    availability = AvailabilityOut.model_validate({"from": "a", "to": "b", "members": []})
    agenda = AgendaOut.model_validate({"from": "a", "to": "b", "events": [], "tasks": []})
    edge = DependencyEdgeOut.model_validate({"from": 1, "to": 2})

    assert availability.model_dump(by_alias=True)["from"] == "a"
    assert agenda.model_dump(by_alias=True)["from"] == "a"
    assert edge.model_dump(by_alias=True) == {"from": 1, "to": 2}
