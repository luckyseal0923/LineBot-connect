# 卡片通知與按鈕回報：隔離版 API 契約

此契約只適用本隔離分支，尚未部署或在真實 LINE 環境驗收。沿用目前純文字通知及 LINE webhook，不開放任意 LINE Flex JSON 或自訂回呼網址。可用標題、摘要、標籤與按鈕表達不同平台的內容。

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

已擁有私人 Webhook URL 的後端可使用以下方式（網址具讀寫權限，應當作密鑰，不能放入瀏覽器、LINE 訊息、日誌或聊天）：

* `GET {私人 Webhook URL}/feedback`：回傳至多 100 筆未確認事件，按建立時間及 ID 排序。
* `POST {私人 Webhook URL}/feedback/{事件 id}/ack`：完成自身資料庫交易後確認；可重複呼叫，回 `{"acknowledged":true}`。

另可使用 `GET /api/v1/feedback` 和 `POST /api/v1/feedback/{事件 id}/ack`，使用 `Authorization: Bearer <串接金鑰>`。不要同時使用兩種憑證當成兩個獨立消費者；它們共享該串接的待確認佇列。跨串接事件 ack 回 404；憑證旋轉後舊網址與金鑰失效，重新取得新憑證才能繼續讀取。

```json
{"events":[{"id":"回報事件識別碼","reference":"source-item-123","choice":"like","occurredAt":"2026-12-04T10:00:00.000Z","createdAt":"2026-12-04T10:00:01.000Z","messageId":"原通知識別碼"}]}
```

同一事件在 ack 前會重複出現。呼叫方須以 `id` 去重，將業務更新及該 ID 一起存入自身資料庫，成功後再 ack；確認回應遺失可重送。未確認事件目前不自動刪除，應由營運制定容量告警、保存與清理政策；不可宣稱永久不會丟失。LINE 重送需在 LINE Developers 開啟且重送時間有限。

按鈕 token 綁定通知、收件者、Bot、帳號、串接與版本，有效期 30 天。LINE 簽章與 Bot destination 驗證後，僅允許原本已配對、仍啟用的個人收件者回報；群組來源、其他使用者代按、串接停用或重設後的舊按鈕不記錄。按鈕資料不含私密網址或金鑰。分享按鈕使用 LINE URL scheme，讓使用者選擇對象，分享文字與網址而非完整 Flex 卡片；不主動向群組或 OpenChat 發送。

## 上線前必要事項

1. 唯讀核對 Coolify 正式容器的 commit、設定及 `linebot_private` 的現有 migrations、角色權限與備份／還原；首頁與遠端 HEAD 不一致，不得直接以 HEAD 覆蓋。
2. 人工審核 `db/030_flex_feedback.sql`、容量及營運保留政策；此 migration 加入私有資料表及一個有預設值的佇列欄位。先在同版本的獨立資料庫測試升級與回復，再排定正式套用。程式偵測不到 migration 時關閉卡片及回報能力，既有文字路徑仍可使用。
3. 完整回歸測試，使用獨立 LINE Bot 與兩個隔離帳號驗證實際卡片、簽章、授權收件人、重送／ack、LINE 重送及手機分享，核對日誌不含憑證。測試 OpenChat 行為不能推定一般群組同樣可用。
4. 私人 Webhook 原本僅具發送權限，升級後持有者也可讀取與確認該串接回報；須先確認現有憑證分發範圍與此權限變更是否合適。若不可接受，應改用獨立讀取憑證，而不是上線此行為。
