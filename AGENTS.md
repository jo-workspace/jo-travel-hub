<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## 後端與試算表資料庫架構規範 (Google Sheets Backend Guidance)

- 當未來專案有需要擴充、修改後端邏輯，或複製建立新旅遊專案時：
  - **優先採用方案**：使用 **Next.js API Routes (`app/api/...`) + 官方 `@googleapis/sheets` 庫**，搭配 Google Service Account 與環境變數 (`GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`)。
  - **避免維護**：避免新增或重新部署 Google Apps Script (`.gs`) Web App 腳本，以達成零 `.gs` 部署、完全由 Next.js + Vercel 環境變數管理之架構。

## Git 版本控制規範 (Git Workflow Guidance)

- **自動推送**：凡是有修改程式碼並完成任務驗證後，務必自動執行 `git add`、`git commit` 以及 `git push` 將變更推送到遠端 Repository (origin/main)。

## 溝通與協作規範 (Communication & Collaboration Guidance)

- **想法理解與摘要**：當使用者提出想法時，先簡單摘要總結以確認理解無誤。
- **客觀建議**：給予具建設性且客觀的建議（不盲目贊同，也不為質疑而質疑）。
- **實作計畫 (Implementation Plan)**：遇到較大範圍的程式碼修改或架構調整時，執行前先撰寫 `implementation_plan.md` 供使用者審閱確認。

## 彈窗互動規範 (Modal UX Guidance)

- **點擊空白處關閉**：所有彈窗元件（Modal，包含現有與未來新增者）皆必須支援點擊背景空白處（Backdrop）關閉功能。實作時外層容器加上 `onClick={onClose}`，內層對話框卡片加上 `onClick={(e) => e.stopPropagation()}` 以防事件冒泡。

## UI/UX 設計與文字規範 (UI/UX Design Guidance)

* **極致簡潔、直覺好用**：介面應保持清爽，避免不必要的文字與視覺元素。
* **圖示優先**：若 SVG / Icon 已能清楚表達功能，**優先使用圖示而非文字**。例如 ✓、✕、＋、⌄、⋮ 等，能不用文字就不要加文字。
* **文字精煉**：無法單靠圖示清楚表達時，按鈕、選項、標籤與導覽文字優先使用單詞或極短片語。
* **避免文字堆砌**：嚴禁在按鈕、選項或標籤中塞入長篇說明、操作指引或不必要的背景資訊。
* **清楚優先於極短**：簡潔不代表模糊；若圖示或單一詞語不足以讓使用者理解功能，應使用最短且清楚的描述。
* **說明放在次要層級**：必要的補充資訊使用 tooltip、helper text、placeholder 等方式呈現，不要污染主要操作介面。
* **一致性優先**：相同功能應使用一致的圖示、文字與互動方式，避免同一功能在不同頁面有不同表達。
* **填寫順序直覺**：新增/編輯彈窗的第一格欄位必須是「標題 / 任務名稱」，次要選項（如分類、標籤）置於下方輔助，不喧賓奪主。
* **同表單輸入框字級一致**：同一個 Modal 或表單內，所有輸入框的字體大小必須維持一致（優先對齊既有表單的 `text-sm`），禁止只把單一欄位設為 `text-[16px] sm:text-sm` 造成相鄰欄位字體忽大忽小。
* **新增表單不硬塞假設性預設值**：無明確上下文時（例如在「全部」總覽新增行程），不要預設填入 `Day 1` 這類會迫使使用者先刪除才能輸入的值；應留空並以 `placeholder` 提示格式。

## iOS / iPhone 行動裝置輸入框防破版規範 (iOS Input & Date Picker Guidance)

- **iOS Safari 日期與時間輸入框防破版**：
  - 在 iOS Safari 上，原生 `<input type="date">`、`<input type="time">` 及 `<input type="datetime-local">` 常因 WebKit 內部預設樣式、日曆圖示擠壓或 flex/grid 容器伸縮，導致破版、折行或高度文字截斷。
  - **跨專案全域必備防護規則**：
    1. **外層容器防溢出**：凡是放在 `flex` 或 `grid` 內的日期/時間輸入框，外層容器與 `<input>` 本身**必須加上 `min-w-0` 與 `w-full`**，徹底杜絕 flex item 撐爆或縮減成零寬度的問題。
    2. **高度與樣式常規化**：一律加上 `min-h-[42px]`（或 `h-10` / `h-11`）與 `appearance-none`，並給予標準內距（`px-3 py-2`）與 `leading-normal`。
    3. **字級一致性優先**：修改既有表單的單一輸入框時，務必與同表單其他欄位保持相同字級（如統一 `text-sm`）；若為防 iOS 縮放採用 `text-[16px] sm:text-sm`，必須套用於整個表單所有輸入框，不可混用。
    4. **時間分離原則**：若需同時設定日期與時間，**優先拆為 Date 輸入框 ＋ Time 文字框/快捷按鈕**，避免單一 `datetime-local` 在 iOS 上因格式受限無法輸入 24 小時制（如 23:59）。
