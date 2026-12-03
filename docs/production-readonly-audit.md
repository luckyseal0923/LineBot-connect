# 正式環境唯讀核對清單

本文件不包含任何金鑰或使用者紀錄。先在 Coolify 開啟負責 `linebot-next.wfhai.org` 的應用，核對資源名稱、Git 儲存庫、分支、最後成功部署的 commit、目前執行狀態及資料庫連結；勿展開或複製環境變數內容。確定正式服務後才進行後續動作。

2026-12-04 唯讀檢查：Coolify 的 `LINEBOT-Next-Draft` 網域設定將 `linebot-next.wfhai.org` 指向 web 服務；部署紀錄中最新成功項目是 `3f09ce3`，Git 來源為 `luckyseal0923/LineBot-connect` 的 `codex/linebot-notifications` 分支，設定的 commit 為 HEAD。首頁、`app.js` 與 `styles.css` 也和 `3f09ce3` 相符。Coolify 顯示容器 Running (no healthcheck)，這是平台狀態，不等於全面功能驗證。公開能力端點回 404，分支 HEAD 為 `715e751`，尚未顯示該版本部署成功。

資料庫仍未核對：Coolify 的容器終端一直顯示 connecting，頁面同時提示無法連接即時服務。`supabase-test` 服務的 DB 資源顯示 Running (healthy)，但尚未驗證它是接線站實際連線的資料庫，也不能由此判定 schema、遷移或備份狀態。其管理入口本次未能開啟。不得據此套用 migration。

補充唯讀檢查：本機未找到可直接用於此服務的資料庫連線環境設定；既有的臨時 SSH 金鑰驗證遭拒，未變更權限。Coolify 的 `supabase-test` 服務顯示資料庫有 data 與 config 兩個儲存卷；該服務的 Backups 頁顯示 0 個排程、0 次執行。這只說明該頁未列出 Coolify 備份，不代表沒有其他備份，也仍不能證實這是接線站實際資料庫。須由管理員核對實際資料庫目標及其他備份來源，並驗證還原。

使用者登入 `supabase-test` 後，以 SQL Editor 的 `postgres` 角色執行唯讀系統目錄查詢：PostgreSQL 版本 15.8；`linebot_private`、`integrations`、`integration_jobs` 存在；`revision`、`extra_recipient_ids`、`batch_id`、`deleted_at`、`integration_revision`、`encrypted_message`、`line_hash`、`bot_user_id` 等受檢欄位存在；`linebot_runtime` 存在並具有 integration_jobs 的 SELECT、INSERT、UPDATE 權限。`feedback_credentials`、`feedback_tokens`、`feedback_events`、`payload_kind` 與 `feedback_pending_idx` 不存在。以上未讀取業務資料，不等於完整遷移相容性或備份驗證，也不能單靠表名證實此資料庫就是正式容器連線目標。SQL Editor 自動建立了私人查詢 `Untitled query 908`，內容僅為最後一條結構查詢。

後續使用同一私人查詢做 `pg_stat_activity` 彙總：在 `supabase-test` 目前資料庫中有 1 條 `linebot_runtime`／`linebot_connection` 的連線，最新建立時間為 2026-12-04 00:13:35 臺灣時間；查詢時該連線為 idle。該角色與應用名稱符合接線站 `production-server.mjs`，構成連向此資料庫的強烈佐證，但無法單憑應用名稱排除其他同名程式，因此不能當成容器連線端點已直接核實。Coolify 的 supabase-test 備份頁仍只有 0 排程、0 執行的觀察，未發現其他備份或還原演練證據；不可因此聲稱沒有其他備份或已有可還原備份。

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

## 已確認差異與隔離測試

Coolify 最後成功部署 `3f09ce3`。從它到遠端分支 `715e751` 的唯一差異，是首頁頁尾新增使用者要求的聯絡資訊；Flex 隔離分支在其後另加入通知、回報及公告。最新成功部署與設定的 HEAD 是不同概念：設定中的 HEAD 目前指向較新的遠端分支，不能按 Redeploy 便假定只部署這次變更。

隔離測試使用 PGlite 建立舊版資料表、加入一筆原有排隊文字通知及另一個平台的資料，再執行 030；該通知保留且由新版以原文字型態送出，另一平台的測試資料未改變。這只證明測試 schema 的相容性，不代表正式資料庫 schema、真實 PostgreSQL 版本、鎖定時間或備份可用性已核對。

`030` 是新增私有表與預設為 `text` 的欄位；正式部署前須以具備適當權限的遷移角色核對是否已有相同物件、資料庫版本、DDL 權限、鎖等待及實際備份可還原。應保留目前版本的映像與部署設定，並驗證備份來源、時間與實際還原流程。服務使用 Compose，Coolify 的應用 Persistent Storage 空白不等於共用資料庫沒有資料卷或備份；須直接核對資料庫服務的實際儲存及備份。

## 回復限制——不可直接回退程式

舊版工作程序不認得 `payload_kind=flex`，若佇列中仍有新卡片任務，可能將序列化內容當純文字送給收件人。舊版也不處理新按鈕回報，卻可能對收到的 LINE webhook 回 200，使該回報無法依賴 LINE 重新投遞。因此任何回復到舊程式之前，必須先由負責人規劃並執行受控的停收、佇列排空或隔離、工作程序停機及 LINE webhook 保護；保留回報、憑證和資料表，勿直接刪除新表或直接回復整個共用資料庫。現有程式尚沒有完成這套自動無損回復機制，必須先驗證可執行的操作與回復窗口，不能承諾無中斷或零事件遺失。LINE 重送必須啟用，且只在有限期間內有效。

升級遇阻而尚未啟用新功能時，應先停在原部署、不更動資料。若升級已接收卡片或回報後出現故障，先保全目前佇列與事件狀態，依事先演練的程序處理；未核對和隔離新任務前不可啟動舊版工作程序。恢復資料庫備份前須評估其他平台與備份後新增的資料，不可將整個共用資料庫直接還原覆蓋。
