# 免費雲端部署：Cloud Run + Neon PostgreSQL + Cloud Storage

- 日期：2026-12-10
- 狀態：完成（PR #5）

## 背景

原本規劃部署到 Fly.io（每月約 US$2.5）。俊廷希望用免費方案，並指定資料庫改用 PostgreSQL。

## 決策

- 執行環境：Google Cloud Run（`us-central1`），用免費額度，閒置時縮到 0。
- 資料庫：Neon 免費 PostgreSQL（AWS US East 2），免綁卡。Supabase 免費版閒置一週會暫停，所以不選。
- 照片：Cloud Run 沒有持久化磁碟，改存 Google Cloud Storage `us-central1`（免費 5GB）。用 JSON API 加 metadata server token 直接呼叫，不引入 GCS SDK。
- 全部放美國機房：Cloud Run 對外流量只有北美有 1GB 免費額度，GCS 也只有美國區免費。代價是從台灣連線每次操作大約多 0.2 秒。
- 已評估但不採用：Render 免費版沒有持久化磁碟；GCE e2-micro 的對外 IPv4 每月約 US$3.65；Oracle Always Free 需要自己維護主機。
- 資料庫驅動用 `pgx/v5`，`store` 的 `DB`／`Tx` 包裝把 `?` 轉成 `$n`；照片走 `blob` 介面，本機資料夾與 GCS 各一種實作。

## 風險

- Neon 免費方案每月有 100 CU 小時上限，單人使用遠低於上限；超過時資料庫會暫停到下個月。
- 既有的 SQLite 資料沒有搬移工具（尚未正式上線，所以沒有資料要搬）。
