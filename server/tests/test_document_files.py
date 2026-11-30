"""RESOURCE-2：文件上传/下载/校验/配额/权限（ADR-008）。"""

import json as jsonlib

import pytest

from app.config import get_settings
from app.models import TeamDocumentFile
from app.security import create_access_token

PDF = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n1 0 obj<<>>endobj\n"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32
DOCX = b"PK\x03\x04" + b"0" * 64


def headers(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.username)}"}


@pytest.fixture()
def workspace(user_factory, team_factory, team_member_factory):
    owner, member, outsider = [user_factory() for _ in range(3)]
    team = team_factory(owner=owner)
    other = team_factory(owner=outsider)
    team_member_factory(team=team, user=member)
    return team, other, owner, member, outsider


def upload(client, team_id, user, filename, data):
    return client.post(
        f"/api/v1/teams/{team_id}/documents/files",
        headers=headers(user),
        files={"file": (filename, data, "application/octet-stream")},
    )


def test_upload_download_and_delete_file(client, db, workspace, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, owner, member, _ = workspace
    created = upload(client, team.id, member, "员工手册.pdf", PDF)
    assert created.status_code == 201, created.text
    doc = created.json()
    assert doc["kind"] == "file" and doc["title"] == "员工手册.pdf"
    assert doc["file"] == {
        "filename": "员工手册.pdf",
        "mime": "application/pdf",
        "size": len(PDF),
        "inline": True,
    }
    assert doc["content"] == ""

    url = f"/api/v1/teams/{team.id}/documents/{doc['id']}/download"
    inline = client.get(url + "?inline=1", headers=headers(owner))
    assert inline.status_code == 200
    assert inline.content == PDF
    assert inline.headers["content-disposition"].startswith("inline")
    assert inline.headers["x-content-type-options"] == "nosniff"
    attachment = client.get(url, headers=headers(owner))
    assert attachment.headers["content-disposition"].startswith("attachment")

    removed = client.delete(
        f"/api/v1/teams/{team.id}/documents/{doc['id']}?version=1", headers=headers(owner)
    )
    assert removed.status_code == 204
    assert client.get(url, headers=headers(owner)).status_code == 404
    db.expire_all()
    assert db.get(TeamDocumentFile, doc["id"]) is None
    # 团队目录仍在，但文件已删除。
    assert [item for item in tmp_path.rglob("*") if item.is_file()] == []


def test_non_previewable_types_are_forced_to_attachment(client, workspace, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, owner, member, _ = workspace
    doc = upload(client, team.id, member, "说明.docx", DOCX).json()
    response = client.get(
        f"/api/v1/teams/{team.id}/documents/{doc['id']}/download?inline=1",
        headers=headers(owner),
    )
    assert response.status_code == 200
    assert response.headers["content-disposition"].startswith("attachment")


@pytest.mark.parametrize(
    ("filename", "data", "status", "code"),
    [
        ("旧格式.doc", b"\xd0\xcf\x11\xe0", 415, "UNSUPPORTED_MEDIA_TYPE"),
        ("脚本.exe", b"MZ\x90\x00", 415, "UNSUPPORTED_MEDIA_TYPE"),
        ("员工手册.pdf", PNG, 422, "UNPROCESSABLE_ENTITY"),
        ("空文件.txt", b"", 422, "UNPROCESSABLE_ENTITY"),
        ("二进制.md", b"abc\x00def", 422, "UNPROCESSABLE_ENTITY"),
    ],
)
def test_upload_rejects_bad_types(
    client, workspace, tmp_path, monkeypatch, filename, data, status, code
):
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, _, member, _ = workspace
    response = upload(client, team.id, member, filename, data)
    assert response.status_code == status, response.text
    assert response.json()["code"] == code
    assert [item for item in tmp_path.rglob("*") if item.is_file()] == []


def test_upload_enforces_size_and_team_quota(client, workspace, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    # 单文件上限 96 字节、团队总量 200 字节：两个 64 字节文件放得下，第三个超量。
    monkeypatch.setattr(get_settings(), "max_upload_bytes", 96)
    monkeypatch.setattr(get_settings(), "max_team_files_bytes", 200)
    team, _, _, member, _ = workspace
    payload = b"%PDF-1.4\n" + b"0" * 60
    assert upload(client, team.id, member, "大文件.pdf", payload + b"0" * 40).status_code == 413
    assert upload(client, team.id, member, "第一个.pdf", payload).status_code == 201
    assert upload(client, team.id, member, "第二个.pdf", payload).status_code == 201
    second = upload(client, team.id, member, "第三个.pdf", payload)
    assert second.status_code == 422
    assert second.json()["code"] == "QUOTA_EXCEEDED"


def test_file_access_is_team_scoped(client, workspace, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, other, owner, member, outsider = workspace
    doc = upload(client, team.id, member, "手册.pdf", PDF).json()
    url = f"/api/v1/teams/{team.id}/documents/{doc['id']}/download"
    assert client.get(url, headers=headers(outsider)).status_code == 404
    other_url = f"/api/v1/teams/{other.id}/documents/{doc['id']}/download"
    assert client.get(other_url, headers=headers(outsider)).status_code == 404
    assert upload(client, other.id, outsider, "x.pdf", PDF).status_code == 201


def test_file_resource_cannot_be_edited_as_document(client, workspace, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, owner, member, _ = workspace
    doc = upload(client, team.id, member, "手册.pdf", PDF).json()
    patched = client.patch(
        f"/api/v1/teams/{team.id}/documents/{doc['id']}",
        headers=headers(owner),
        json={"title": "改名", "content": "", "version": 1},
    )
    assert patched.status_code == 422
    created = client.post(
        f"/api/v1/teams/{team.id}/documents",
        headers=headers(owner),
        json={"title": "伪造文件", "content": "", "kind": "file"},
    )
    assert created.status_code == 422


def test_spreadsheet_create_and_validate(client, workspace):
    team, _, owner, _, _ = workspace
    base = f"/api/v1/teams/{team.id}/documents"
    sheet = '{"columns":[{"id":"c1","title":"任务"}],"rows":[{"id":"r1","cells":{"c1":"写文档"}}]}'
    created = client.post(
        base,
        headers=headers(owner),
        json={"title": "计划表", "content": sheet, "kind": "spreadsheet"},
    )
    assert created.status_code == 201, created.text
    assert created.json()["kind"] == "spreadsheet"
    bad = client.post(
        base, headers=headers(owner), json={"title": "坏表", "content": "{", "kind": "spreadsheet"}
    )
    assert bad.status_code == 422
    too_many = {
        "columns": [{"id": f"c{i}", "title": str(i)} for i in range(21)],
        "rows": [],
    }
    overflow = client.post(
        base,
        headers=headers(owner),
        json={"title": "太宽", "content": jsonlib.dumps(too_many), "kind": "spreadsheet"},
    )
    assert overflow.status_code == 422


def test_image_with_wrong_magic_is_rejected(client, workspace, tmp_path, monkeypatch):
    """被改名成 .png 的非图片文件必须拒绝，否则前端会渲染成破图。"""
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, _, member, _ = workspace
    response = upload(client, team.id, member, "假图片.png", b"not-a-real-png")
    assert response.status_code == 422
    assert response.json()["code"] == "UNPROCESSABLE_ENTITY"
    assert [item for item in tmp_path.rglob("*") if item.is_file()] == []


def test_download_response_declares_content_type(client, workspace, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, owner, member, _ = workspace
    doc = upload(client, team.id, member, "照片.png", PNG).json()
    response = client.get(
        f"/api/v1/teams/{team.id}/documents/{doc['id']}/download?inline=1",
        headers=headers(owner),
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.headers["content-disposition"].startswith("inline")


def test_download_accepts_token_query_for_image_tags(client, workspace, tmp_path, monkeypatch):
    """ADR-009：<img>/<object> 不能带 Authorization 头，下载支持 ?token=。"""
    from app.security import create_access_token

    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, owner, member, outsider = workspace
    doc = upload(client, team.id, member, "照片.png", PNG).json()
    url = f"/api/v1/teams/{team.id}/documents/{doc['id']}/download?inline=1"
    token = create_access_token(owner.id, owner.username)
    with_token = client.get(f"{url}&token={token}")
    assert with_token.status_code == 200
    assert with_token.headers["content-type"] == "image/png"
    # 非成员带令牌仍 404；无任何凭据 401；坏令牌 401。
    outsider_token = create_access_token(outsider.id, outsider.username)
    assert client.get(f"{url}&token={outsider_token}").status_code == 404
    assert client.get(url).status_code == 401
    assert client.get(f"{url}&token=broken").status_code == 401


@pytest.mark.parametrize("filename", ["照片.jpeg", "照片.JPEG", "photo.jpg"])
def test_jpeg_extensions_preview_inline(client, workspace, tmp_path, monkeypatch, filename):
    """.jpeg 与 .jpg 同属 JPEG：都能上传并允许内联预览。"""
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, owner, member, _ = workspace
    jpeg = b"\xff\xd8\xff\xe0" + b"0" * 32
    created = upload(client, team.id, member, filename, jpeg)
    assert created.status_code == 201, created.text
    doc = created.json()
    assert doc["file"]["mime"] == "image/jpeg"
    assert doc["file"]["inline"] is True
    response = client.get(
        f"/api/v1/teams/{team.id}/documents/{doc['id']}/download?inline=1",
        headers=headers(owner),
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/jpeg"
    assert response.headers["content-disposition"].startswith("inline")


def test_image_extension_must_match_content(client, workspace, tmp_path, monkeypatch):
    """PNG 内容改成 .jpg 上传要被拒绝，避免预览时 MIME 与内容不符。"""
    monkeypatch.setattr(get_settings(), "files_dir", str(tmp_path))
    team, _, _, member, _ = workspace
    response = upload(client, team.id, member, "伪装.jpg", PNG)
    assert response.status_code == 422
    assert response.json()["code"] == "UNPROCESSABLE_ENTITY"
