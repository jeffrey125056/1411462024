# 《股神模擬器》MVP

免建置、免後端的 React 前端投資策略遊戲。直接以瀏覽器開啟 `index.html` 即可遊玩；React、Tailwind CSS、Chart.js 與 Lucide Icons 由 CDN 載入。

## 狀態管理設計

遊戲以 `app.js` 的單一 `GameState` 作為資料來源，React `useState` 更新互動狀態，`LocalStorage` 保存進度。瀏覽器重新載入後會載入存檔，遊戲速度則重設為暫停。

```text
GameState
├── tick / speed / settled / bankrupt       # 月度進度與流程
├── cash / prices / holdings                # 現金、報價、融資與融券部位
├── benchmark / stockHistory                # 個股及加權指數走勢資料
├── portfolioHistory / peakValue / maxDrawdown
├── annualRecords                           # 每年玩家與大盤報酬比較
├── trades / tradeCount / realized / tradeStats
│                                            # 最近交易、總交易次數、損益、持有期間與勝率
├── hasMarginCall / marginCallCount         # 強制平倉風控紀錄
├── pressure / regime / crashYears / news   # 心態壓力、市況與事件
└── selected / orderSide / quantity / leverage / showBenchmark
```

股票持倉使用股票代碼作為鍵值，分別保存股數、平均成本、融資負債、空單股數與成本。資產淨值以「現金 + 多單市值 - 融資負債 - 空單市值」計算；融券賣出款留在現金帳本，並依空單市值計算 150% 保證金需求。

## 遊戲規則

- 初始資金 100 萬元，最多 120 個月；可暫停或選擇 1×、2×、5× 自動推進，也可手動前進一個月。
- 內建八檔虛構股票、牛市/盤整/升息熊市/黑天鵝四種市況，以及兩次預定的系統性股災（大盤單月下跌 43%）。
- 支援現股買賣、1–3 倍融資買進、融券放空與回補。融資/融券維持率低於 25% 時強制平倉並登錄斷頭。
- 資產超過 2,000 萬元且委託金額偏大時，交易會增加流動性滑價。手續費按成交金額 0.1425% 計，最低 20 元；賣出另計 0.3% 證交稅。
- 持倉集中、高槓桿或大幅虧損會增加壓力值；壓力過高時快訊可能出現已標示為未證實的市場傳聞。
- 十年結束或破產時，依最終資產、跑贏大盤年度數、最大回撤與斷頭紀錄檢查股神門檻，並計算投資能力五維雷達圖與結局稱號。

## 執行與資料

無需安裝套件或啟動伺服器。所有行情都是瀏覽器端隨機生成的虛構資料，遊戲進度只存在本機 `LocalStorage`；使用 CDN 需要網路連線。

## 立即遊玩

[直接線上遊玩](https://jeffrey125056.github.io/1411462024/)：免建置、免後端的 React 前端投資策略遊戲。React、Tailwind CSS、Chart.js 與 Lucide Icons 由 CDN 載入。

此網站由 GitHub Pages 自動部署；第一次部署前，請在儲存庫的 **Settings → Pages** 將來源設為 **GitHub Actions**。
