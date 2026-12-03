# 正式環境唯讀核對清單

本文件不包含任何金鑰或使用者紀錄。先在 Coolify 開啟負責 `linebot-next.wfhai.org` 的應用，核對資源名稱、Git 儲存庫、分支、最後成功部署的 commit、目前執行狀態及資料庫連結；勿展開或複製環境變數內容。確定正式服務後才進行後續動作。

截至本次公開唯讀檢查，首頁、`app.js` 與 `styles.css` 曾和 Git `3f09ce3` 的對應內容一致；這不能證明後端、容器或資料庫版本。公開能力端點回 404；遠端分支 HEAD 為 `715e751`。兩個 commit 不等同目前執行中的後端版本。

## 資料庫唯讀結構核對

由具有授權的資料庫管理人員在確認的接線站資料庫中執行下列唯讀 SQL；只回傳物件存在與權限狀態，不查使用者、通知、設定值或憑證。若不允許 SQL editor 使用交易指令，依平台安全方式只執行兩條 SELECT。

```sql
BEGIN READ ONLY;
SELECT
  to_regclass('linebot_private.integrations') IS NOT NULL AS integrations_present,
  to_regclass('linebot_private.integration_jobs') IS NOT NULL AS jobs_present,
  to_regclass('linebot_private.feedback_credentials') IS NOT NULL AS feedback_credentials_present,
  to_regclass('linebot_private.feedback_tokens') IS NOT NULL AS feedback_tokens_present,
  to_regclass('linebot_private.feedback_events') IS NOT NULL AS feedback_events_present,
  EXISTS (SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'linebot_private' AND table_name = 'integration_jobs'
            AND column_name = 'payload_kind') AS payload_kind_present;
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='linebot_private' AND table_name='integrations' AND column_name='revision') AS integration_revision_present,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='linebot_private' AND table_name='integrations' AND column_name='extra_recipient_ids') AS recipient_list_present,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='linebot_private' AND table_name='integration_jobs' AND column_name='batch_id') AS batch_id_present;
ROLLBACK;
```

`information_schema` 可能因查詢者權限不足而看不到欄位，回 false 不足以證明不存在，需由資料庫負責人確認。還須檢查既有 schema、角色有效權限、約束、部署主機上的 migrations 紀錄及可還原備份，不能只根據以上布林值套用 migration。特別核對 030 編號是否已被正式環境其他遷移使用。

## 升級前條件

1. 取得正式部署 commit 與資料庫架構清單，將隔離分支變更重新比對到該版本，不覆蓋尚未核對的更新。
2. 在獨立的相同 schema 測試 `db/030_flex_feedback.sql`、文字發送、卡片、簽章／收件人隔離、重送與回報確認，以及備份與回復。確認資料庫變更不影響共用資料庫中其他服務。
3. 與負責人確認備份、回復方式、低流量時段、回報資料容量與保存政策；準備僅限測試 Bot 的實際 LINE 驗收。
4. 上線後先看 `/health` 與 `/api/v1/capabilities`，再以測試事件驗證既有文字及新卡片流程。任何有真實收件者的發送皆須避免重複。
