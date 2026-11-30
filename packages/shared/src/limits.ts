/**
 * 前端输入上限与时间窗口。
 * 与 server/app/constants.py 语义对齐；跨语言无法共享代码，改数值时两边和契约文档一起改。
 */
export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 2000;
export const NOTE_MAX = 500;
export const LOCATION_MAX = 2000;
export const PERSONAL_LOCATION_MAX = 200;
export const DISPLAY_NAME_MAX = 50;
export const TEAM_NAME_MAX = 50;
export const TEAM_DESCRIPTION_MAX = 2000;
export const DOCUMENT_TITLE_MAX = 100;
export const DOCUMENT_CONTENT_MAX = 100_000;
export const MESSAGE_MAX = 2000;
export const AI_MESSAGE_MAX = 4000;
export const SHEET_COLUMN_TITLE_MAX = 50;
export const SEARCH_MAX = 100;

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const UPLOAD_MAX_BYTES = 20 * 1024 * 1024;

export const MAX_RANGE_DAYS = 92;
export const TASK_HORIZON_DAYS = 30;
export const AVAILABILITY_RANGE_DAYS = 31;

export const PAGE_SIZE = 20;
export const MESSAGE_PAGE_SIZE = 50;
