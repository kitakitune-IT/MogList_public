# MoguLis Local API

Base URL: `http://127.0.0.1:<settingsのapiPort>/api/v1`（既定port: `3000`）

Electron Main内部で動作するローカルFastify APIです。`127.0.0.1` のみにbindされ、Electronが起動している間だけ利用できます。Rendererの実APIクライアントは主にAxiosを使用します。

## Endpoint一覧

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Backend状態とstorage recovery情報の取得 |
| GET | `/tasks` | タスク一覧の検索・絞り込み・ページング |
| POST | `/tasks` | タスク作成 |
| GET | `/tasks/status-summary` | マスコット用タスク状態サマリー |
| GET | `/tasks/:taskId` | タスク詳細取得 |
| PATCH | `/tasks/:taskId` | タスク内容更新 |
| DELETE | `/tasks/:taskId` | タスク削除 |
| PATCH | `/tasks/:taskId/status` | 完了・未完了状態更新 |
| POST | `/assignment-analyses` | 画像・PDF・textから課題を解析 |
| POST | `/assignment-analyses/:analysisId/retry` | 保存済みsourceで再解析 |
| GET | `/assignment-analyses/:analysisId/image` | 保存済み画像取得 |
| GET | `/assignment-analyses/:analysisId/source` | 保存済み解析source取得 |
| GET | `/settings/gemini-api-key` | Gemini API key設定状態取得 |
| PUT | `/settings/gemini-api-key` | Gemini API key保存・更新 |
| DELETE | `/settings/gemini-api-key` | Gemini API key削除 |
| GET | `/settings/api-port` | 再起動後に使用するローカルAPI port取得 |
| PUT | `/settings/api-port` | ローカルAPI port保存（1024～65535の整数） |
| POST | `/settings/api-port/reset` | ローカルAPI portを3000へ戻す |

## 共通事項

### JSONエラー形式

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "入力内容を確認してください。",
    "details": {
      "issues": [
        { "path": "title", "message": "String must contain at least 1 character(s)" }
      ]
    }
  }
}
```

`details` は任意です。エラー時に入力本文、画像/PDFのBase64、Gemini生レスポンス、API key、絶対パスは返しません。

### 主なerror codeとHTTP status

| HTTP | Code | Meaning |
|---:|---|---|
| 401 | `API_KEY_INVALID` | Gemini API keyが無効 |
| 404 | `NOT_FOUND` | Task、analysis、またはAPI pathが存在しない |
| 409 | `API_KEY_NOT_CONFIGURED` | Gemini API key未設定 |
| 413 | `FILE_TOO_LARGE` | fileまたはrequest bodyが上限超過 |
| 422 | `VALIDATION_ERROR` | body、query、params、Content-Type、signature等が不正 |
| 422 | `UNSUPPORTED_FILE_TYPE` | 未対応MIME |
| 422 | `INVALID_IMAGE` | 空画像または画像magic number不一致 |
| 422 | `ASSIGNMENT_NOT_FOUND` | 課題または提出物を検出できない |
| 429 | `AI_RATE_LIMITED` | Gemini rate limit |
| 500 | `AI_ANALYSIS_FAILED` | その他のGemini解析失敗 |
| 500 | `STORAGE_READ_FAILED` | ローカルstorage読込失敗 |
| 500 | `STORAGE_WRITE_FAILED` | ローカルstorage書込失敗 |
| 500 | `API_KEY_STORAGE_UNAVAILABLE` | safeStorage暗号化を利用できない |
| 500 | `API_KEY_STORAGE_READ_FAILED` | 保存API keyの読込・復号失敗 |
| 500 | `API_KEY_STORAGE_WRITE_FAILED` | API key保存失敗 |
| 500 | `UNKNOWN_ERROR` | 未分類Backend error |
| 502 | `ANALYSIS_RESPONSE_INVALID` | Gemini JSONまたはstructured output不正 |
| 503 | `AI_SERVICE_UNAVAILABLE` | Gemini service unavailable |
| 504 | `AI_TIMEOUT` | Gemini timeout |

不正JSONは `422 VALIDATION_ERROR`、未対応Content-Typeは `422 VALIDATION_ERROR` です。

## Health

### `GET /health`

- Purpose: Backendの稼働状態、version、storage recovery通知を取得
- Content-Type: request bodyなし / response `application/json`
- Request: なし
- Success: `200 OK`

```json
{
  "status": "ok",
  "version": "0.1.0",
  "mode": "live",
  "checkedAt": "2026-08-07T08:00:00.000Z",
  "storageRecoveries": [
    {
      "dataType": "tasks",
      "recovered": true,
      "recoveredAt": "2026-08-07T07:59:00.000Z",
      "recoveryDataAvailable": true
    }
  ]
}
```

`storageRecoveries` は空配列の場合があります。`dataType` は `tasks | settings | analyses` です。

## Tasks

### Task response

```json
{
  "id": "00000000-0000-4000-8000-000000000001",
  "title": "レポート課題",
  "subject": "情報",
  "deadline": "2026-08-08T23:59:00+09:00",
  "submissionMethod": "LMS",
  "description": "第1章を提出する",
  "status": "incomplete",
  "sourceImageUrl": null,
  "sourceImageName": null,
  "analysisId": null,
  "confidence": null,
  "calendarSync": { "status": "not_synced" },
  "createdAt": "2026-08-07T08:00:00.000Z",
  "updatedAt": "2026-08-07T08:00:00.000Z"
}
```

`status` は `incomplete | completed`、`deadline` はtimezone offset付きISO datetimeです。

### `GET /tasks`

- Purpose: タスク一覧取得
- Content-Type: request bodyなし / response `application/json`
- Success: `200 OK`
- Errors: `422 VALIDATION_ERROR`、storage errors

Query parameters:

| Name | Type | Default | Values / Notes |
|---|---|---|---|
| `filter` | string | `all` | `all`, `incomplete`, `completed`, `overdue`, `today`, `thisWeek` |
| `sort` | string | `deadlineAsc` | `deadlineAsc`, `createdAtDesc`, `subject` |
| `search` | string | omitted | title、subject、descriptionのcase-insensitive部分一致 |
| `page` | integer >= 1 | `1` | 1始まり |
| `pageSize` | integer >= 1 | `50` | 返却件数 |

```json
{
  "tasks": [],
  "total": 0,
  "page": 1,
  "pageSize": 50
}
```

`overdue` は未完了かつ `deadline < now` です。

### `POST /tasks`

- Purpose: タスク作成。statusは常に `incomplete`
- Content-Type: `application/json`
- Success: `201 Created` + Task response
- Errors: `422 VALIDATION_ERROR`、storage errors

```json
{
  "title": "レポート課題",
  "deadline": "2026-08-08T23:59:00+09:00",
  "subject": "情報",
  "submissionMethod": "LMS",
  "description": "第1章を提出する",
  "sourceImageUrl": "http://127.0.0.1:3000/api/v1/assignment-analyses/ANALYSIS_ID/image",
  "sourceImageName": "report.png",
  "analysisId": "ANALYSIS_ID"
}
```

Required: `title`（trim後1〜100文字）、`deadline`。その他は任意です。未知のpropertyは拒否します。

### `GET /tasks/status-summary`

- Purpose: マスコット表示用の最終状態をBackendで判定
- Content-Type: request bodyなし / response `application/json`
- Request parameters: なし
- Success: `200 OK`
- Errors: storage errors

```json
{
  "status": "urgent",
  "counts": {
    "incomplete": 4,
    "dueWithin24Hours": 1
  }
}
```

状態定義:

| Status | Definition |
|---|---|
| `empty` | 未完了0件 |
| `few` | 未完了1〜3件 |
| `many` | 未完了4件以上 |
| `urgent` | `now <= deadline <= now + 24h` の未完了が1件以上 |

優先順位は `urgent > many > few > empty` です。完了済みは両countに含めず、期限切れ・null・不正deadlineはurgentに含めません。現在のTask作成・保存schemaではdeadlineは必須ですが、summary計算はnullを防御的に除外します。

Repositoryをrequestごとに読み、新しいsummary cacheは持ちません。Task CRUD成功後に再取得すれば保存済み最新状態を返します。個別Task、ID、title、deadline一覧は返しません。

このresponse型はBackendローカルです。Frontend側では次の型を追加してください。

```ts
type TaskStatusSummary = {
  status: 'empty' | 'few' | 'many' | 'urgent'
  counts: { incomplete: number; dueWithin24Hours: number }
}
```

### `GET /tasks/:taskId`

- Purpose: UUID指定のTask詳細取得
- Content-Type: request bodyなし / response `application/json`
- Success: `200 OK` + Task response
- Errors: `404 NOT_FOUND`、`422 VALIDATION_ERROR`（UUID不正）、storage errors

### `PATCH /tasks/:taskId`

- Purpose: Task内容の部分更新
- Content-Type: `application/json`
- Success: `200 OK` + 更新後Task
- Errors: `404 NOT_FOUND`、`422 VALIDATION_ERROR`、storage errors

更新可能: `title`, `subject`, `deadline`, `submissionMethod`, `description`, `sourceImageUrl`, `sourceImageName`, `analysisId`。任意項目の `null` は値のクリアです。`status` はこのendpointでは更新できません。

```json
{
  "deadline": "2026-08-08T17:00:00+09:00",
  "description": null
}
```

### `DELETE /tasks/:taskId`

- Purpose: Task削除
- Content-Type: request bodyなし
- Success: `204 No Content`
- Errors: `404 NOT_FOUND`、`422 VALIDATION_ERROR`、storage errors

### `PATCH /tasks/:taskId/status`

- Purpose: 完了・未完了状態だけを更新
- Content-Type: `application/json`
- Success: `200 OK` + 更新後Task
- Errors: `404 NOT_FOUND`、`422 VALIDATION_ERROR`、storage errors

```json
{ "status": "completed" }
```

## Assignment analyses

### AssignmentAnalysis response

```json
{
  "id": "00000000-0000-4000-8000-000000000002",
  "status": "completed",
  "sourceImageUrl": "http://127.0.0.1:3000/api/v1/assignment-analyses/ANALYSIS_ID/image",
  "createdAt": "2026-08-07T08:00:00.000Z",
  "result": {
    "title": "レポート課題",
    "subject": "情報",
    "deadline": "2026-08-08T23:59:00+09:00",
    "deadlineCandidates": [],
    "submissionMethod": "LMS",
    "description": "第1章を提出する",
    "overallConfidence": "high",
    "fieldConfidence": {
      "title": "high",
      "subject": "high",
      "deadline": "high",
      "submissionMethod": "medium",
      "description": "high"
    },
    "ambiguousFields": [],
    "duplicateCandidates": []
  },
  "error": null
}
```

`status` は `processing | completed | failed`。失敗時は `result: null`、`error` に共通error情報が入ります。

### `POST /assignment-analyses`

- Purpose: 画像、PDF、またはコピーtextから課題を一件解析
- Success: `200 OK` + AssignmentAnalysis response
- Errors: validation/file errors、Gemini errors、storage errors、`ASSIGNMENT_NOT_FOUND`

一度のrequestでsourceは一つだけです。

画像（legacy）:

- Content-Type: `multipart/form-data`
- field: `image`
- MIME: `image/png`, `image/jpeg`, `image/webp`
- 最大: 10MB

画像（推奨）:

- Content-Type: `multipart/form-data`
- field: `file`
- MIME: `image/png`, `image/jpeg`, `image/webp`
- 最大: 10MB

PDF:

- Content-Type: `multipart/form-data`
- field: `file`
- MIME: `application/pdf`
- 最大: 10MB
- 先頭 `%PDF-` signature必須

Text:

- Content-Type: `application/json`
- 最大: 100,000文字

```json
{ "text": "課題本文\n提出期限：2026/08/08 23:59" }
```

画像はmagic numberも検証します。空file、複数source、空白だけのtext、未知propertyは拒否します。

### `POST /assignment-analyses/:analysisId/retry`

- Purpose: 保存済み画像・PDF・textで再解析。analysisIdは維持
- Content-Type: bodyなし
- Success: `200 OK` + AssignmentAnalysis response
- Errors: `404 NOT_FOUND`、`422 VALIDATION_ERROR`（UUID不正）、Gemini/storage errors、`ASSIGNMENT_NOT_FOUND`

### `GET /assignment-analyses/:analysisId/image`

- Purpose: 保存済み画像を取得
- Content-Type: request bodyなし / responseは保存画像MIME
- Success: `200 OK`
- Errors: `404 NOT_FOUND`、`422 VALIDATION_ERROR`、storage errors
- Notes: response headerは `Cache-Control: private, no-store`。PDF/text analysisには使用できません。

### `GET /assignment-analyses/:analysisId/source`

- Purpose: 保存済み解析sourceをnative MIMEで取得
- Content-Type: request bodyなし / responseは保存source MIME
- Success: `200 OK`
- Errors: `404 NOT_FOUND`、`422 VALIDATION_ERROR`、storage errors
- Notes: response headerは `Cache-Control: private, no-store`。

画像analysisの `sourceImageUrl` は `/image`、PDF/text analysisでは実在する `/source` URLです。field名は後方互換のため `sourceImageUrl` のままですが、PDF/text URLを `<img>` へ渡さないでください。

## Gemini API key settings

API keyのraw値はどのresponseにも含みません。保存時はElectron safeStorage相当の暗号化providerを使用し、statusでは末尾4文字だけをmask表示します。

### `GET /settings/gemini-api-key`

- Purpose: API key設定状態取得
- Content-Type: request bodyなし / response `application/json`
- Success: `200 OK`
- Errors: API key storage errors

```json
{
  "configured": true,
  "maskedKey": "••••••••7890",
  "updatedAt": "2026-08-07T08:00:00.000Z"
}
```

未設定時は `configured: false`, `maskedKey: null`, `updatedAt: null` です。

### `PUT /settings/gemini-api-key`

- Purpose: API key保存または置換
- Content-Type: `application/json`
- Success: `200 OK` + 設定状態
- Errors: `422 VALIDATION_ERROR`、API key storage errors

```json
{ "apiKey": "your-gemini-api-key" }
```

trim後16〜512文字。改行・制御文字・未知propertyは禁止です。

### `DELETE /settings/gemini-api-key`

- Purpose: API key削除
- Content-Type: request bodyなし
- Success: `204 No Content`
- Errors: API key storage errors

## ローカルAPIと永続化について

- Local APIであり、外部公開用ではありません。
- lifecycleは `127.0.0.1` とsettingsの`apiPort`（既定3000）でlistenします。
- Originなし、packaged Rendererの`null` origin、設定済みdevelopment Renderer originを許可します。
- Task、settings、analysis metadataはversion付きJSONへ保存されますが、storage versionはHTTP API versionとは別です。
- Task status summaryはFrontend cacheではなく、Backend Repositoryの保存済み状態からrequestごとに計算します。
- API key raw値、ローカル絶対パス、保存file名などの内部情報を公開responseへ含めません。
