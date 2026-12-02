import { UPLOAD_MAX_BYTES } from "@teamsync/shared";
import { expect, it } from "vitest";

import { validateUploadFile } from "./uploads";

function fileNamed(name: string, size = 1) {
  const file = new File(["x"], name, { type: "application/octet-stream" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

it("接受白名单内的扩展名（不区分大小写）", () => {
  expect(validateUploadFile(fileNamed("员工手册.PDF"))).toBeNull();
  expect(validateUploadFile(fileNamed("说明.md"))).toBeNull();
});

it("拒绝白名单外的扩展名与无扩展名文件", () => {
  expect(validateUploadFile(fileNamed("病毒.exe"))).toContain("不支持该文件类型");
  expect(validateUploadFile(fileNamed("README"))).toContain("不支持该文件类型");
});

it("拒绝超过 20 MB 的文件", () => {
  expect(validateUploadFile(fileNamed("大文件.pdf", UPLOAD_MAX_BYTES + 1))).toContain("不能超过 20 MB");
  expect(validateUploadFile(fileNamed("边界.pdf", UPLOAD_MAX_BYTES))).toBeNull();
});
