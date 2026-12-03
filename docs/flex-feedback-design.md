# 卡片通知與按鈕回報 API v1

各平台可用標題、摘要、標籤與按鈕組成卡片。請先查詢正式站能力，再使用既有串接發送。既有純文字通知和 LINE webhook 使用原網址。

## 不發送通知的能力檢查

`GET https://linebot-next.wfhai.org/api/v1/capabilities` 不需憑證、不建立訊息，支援時回 `{"apiVersion":1,"flex":{"version":1,"enabled":true},"feedback":{"version":1,"enabled":true}}`。工作台必須同時確認 HTTP 200、格式和兩項 enabled；舊版若回 404、無欄位或網路失敗，一律視為未知／未開放，不要以送卡片方式探測。

## 發送

`POST {既有事件專屬私人 Webhook URL}`，`Content-Type: application/json`：

```json
{
  "eventId": "source-event-20261204-001",
  "card": {"title":"公告標題","summary":"公告摘要","date":"2026-12-04","tags":["教育","公告"],"url":"https://example.org/article"},
  "feedback": {"reference":"source-item-123","choices":[{"id":"like","label":"喜歡"},{"id":"dislike","label":"不喜歡"}]},
  "shareText": "公告標題 https://example.org/article"
}
```

`eventId` 必填，1–128 個 ASCII 英文、數字及 `._:-`；`reference` 是 1–128 個同樣允許字元的外部項目 ID，勿放個資或密鑰。`card.title`（最多 120 字）和 `summary`（最多 600 字）必填；`date`、最多 8 個 `tags`、`url` 可省略。`url` 必須為 HTTPS 且不能含帳密。`feedback` 可省略；最多兩個不重複 `choices`，每個 `id` 最多 40 個前述 ASCII 字元、`label` 最多 20 字。`shareText` 可省略，URL 編碼後最多 900 字元。每次卡片送出皆應帶穩定且唯一的 eventId；相同 eventId 與內容重送會回原紀錄，不同內容會回 409。

私人網址可接受 `Idempotency-Key` 標頭，優先於 eventId。亦可用既有 `POST /api/v1/send` 與 `Authorization: Bearer <串接金鑰>` 和必填 `Idempotency-Key`，body 不帶 eventId。既有文字格式、沒有 JSON 的私人 Webhook 預設通知保持原有行為。多收件人由串接設定決定，不接受外部傳入 LINE ID。

排隊成功回 HTTP 202：`{"messageId":"通知識別碼","status":"queued","createdAt":"時間"}`；多個收件人時會包含 `deliveries`，既有最終狀態回應保持不變。400 格式錯、401 憑證錯、403 停用、409 重複鍵內容不同、422 無有效收件者、429 限流、503 暫不可用。失敗或逾時後以原 eventId 重送；accepted 僅代表 LINE 已受理。加密排隊資料、延遲與既有 LINE 重試鍵機制沿用原邏輯。

## 讀取並確認回報

收到獲授權的一對一按鈕事件後，接線站先寫入資料庫，再使用該事件的 LINE reply token 回覆「已收到並記錄你的回報，謝謝！」。這則訊息確認接線站已收件；外部平台可稍後透過下列 API 讀取並確認。若 LINE 暫時無法發送確認，已記錄的回報仍可讀取。LINE 重送相同事件時沿用同一個單次 reply token。

使用獨立的**回報金鑰**，不是原本的私人發送 Webhook 網址，也不是舊 `lbc_` 發送金鑰。功能部署後，須由具正式服務管理權限的負責人執行後端管理程序產生，經安全管道放入工作台伺服器的秘密設定。現有僅持有私人發送網址的工作台無法自行產生或讀取回報金鑰；不可放進瀏覽器、LINE 訊息、日誌或聊天。

經負責人授權並確認帳號及串接 ID 後，在服務的 Linux 容器內、以既有受限資料庫環境及專屬使用者執行：

```text
node feedback-key-cli.mjs issue <帳號 UUID> <串接 UUID> /已存在的私有目錄/feedback-key
```

目錄須由執行帳號擁有且權限不開放給其他人（0700）；輸出檔不可已存在，建立為 0600。程式不印金鑰，須透過合適的秘密管理流程將檔案內容安全配置至工作台後端。要撤銷時使用 `node feedback-key-cli.mjs revoke <帳號 UUID> <串接 UUID>`。換發須選擇另一個不存在的輸出檔；工作台切換時舊金鑰立即失效。若程序回報結果不確定，應先確認目標檔和服務狀態，不要重複換發或把內容貼到對話。此操作需正式服務的後端管理權限，目前尚未在正式環境執行。

* `GET /api/v1/feedback`，`Authorization: Bearer <回報金鑰>`：回傳至多 100 筆未確認事件，按建立時間及 ID 排序。
* `POST /api/v1/feedback/{事件 id}/ack`，同一 `Authorization`：完成自身資料庫交易後確認；可重複呼叫，回 `{"acknowledged":true}`。

跨串接事件 ack 回 404。回報金鑰只具讀取及確認回報的權限，不能發送通知；原私人 Webhook URL 仍只能發送。獨立換發或撤銷回報金鑰不影響發送網址；更換後舊回報金鑰立即失效，待確認事件由新金鑰繼續讀取。停用原串接會暫停回報存取；撤銷原串接亦會撤銷其回報金鑰。回報金鑰不能單獨繞過停用狀態。

```json
{"events":[{"id":"回報事件識別碼","reference":"source-item-123","choice":"like","occurredAt":"2026-12-04T10:00:00.000Z","createdAt":"2026-12-04T10:00:01.000Z","messageId":"原通知識別碼"}]}
```

同一事件在 ack 前會重複出現。呼叫方須以 `id` 去重，將業務更新及該 ID 一起存入自身資料庫，成功後再 ack；確認回應遺失可重送。未確認事件目前不自動刪除，應由營運制定容量告警、保存與清理政策；不可宣稱永久不會丟失。LINE 重送需在 LINE Developers 開啟且重送時間有限。

按鈕 token 綁定通知、收件者、Bot、帳號、串接與版本，有效期 30 天。LINE 簽章與 Bot destination 驗證後，僅允許原本已配對、仍啟用的個人收件者回報；群組來源、其他使用者代按、串接停用或重設後的舊按鈕不記錄。按鈕資料不含私密網址或金鑰。分享按鈕使用 LINE URL scheme，讓使用者選擇對象，分享文字與網址而非完整 Flex 卡片；不主動向群組或 OpenChat 發送。

**目前僅支援 LINE 一對一對話回報。** 即使群組事件帶有已配對使用者的 `userId`，其 `source.type` 為 `group` 或 `room` 時也不建立回報；HTTP 200 僅代表 webhook 已接收，不代表產生有效回報。已授權私人審稿群組目前也不例外；群組授權、群組與使用者身分核對、成員變更及權限撤銷尚未設計或驗收，不能將此 API 當作群組回報功能使用。

## 上線前必要事項

遷移 030 的初始狀態會暫停接收新卡片。先部署新版並確認舊工作程序已結束，從正式能力端點確認 `flex.enabled=false`、`feedback.enabled=true`，再由資料庫管理者執行 `UPDATE linebot_private.flex_release_settings SET accept_new_cards=true WHERE singleton AND NOT accept_new_cards RETURNING accept_new_cards;`。再次查能力端點確認兩項均已開啟。若需暫停，將同一欄位設為 false。新版會繼續送出已排隊的通知並處理已發出的按鈕。已有卡片排隊或有效按鈕時，保留能處理 Flex 的版本運行。

1. 唯讀核對 Coolify 正式容器的 commit、設定及 `linebot_private` 的現有 migrations、角色權限與備份／還原；首頁與遠端 HEAD 不一致，不得直接以 HEAD 覆蓋。
2. 人工審核 `db/030_flex_feedback.sql`、容量及營運保留政策；此 migration 加入私有資料表及一個有預設值的佇列欄位。先在同版本的獨立資料庫測試升級與回復，再排定正式套用。程式偵測不到 migration 時關閉卡片及回報能力，既有文字路徑仍可使用。
3. 完整回歸測試，使用獨立 LINE Bot 與兩個隔離帳號驗證實際卡片、簽章、授權收件人、重送／ack、LINE 重送及手機分享，核對日誌不含憑證。測試 OpenChat 行為不能推定一般群組同樣可用。
4. 由授權的服務管理人員以後端管理程序另行產生回報金鑰，安全配置至工作台伺服器。現有只有私人 Webhook 的工作台尚無讀取憑證；新金鑰不需換發私人 Webhook，但需實際部署後才能產生。驗證發送網址無法讀取回報、回報金鑰無法發送、跨串接無法讀取與確認。
