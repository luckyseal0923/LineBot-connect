# 版本公告修改前後對照

## 首頁頁尾

修改前：

```html
  <footer class="site-footer">
    <p class="developer-credit">由 <strong>張智維</strong> 開發與維護</p>
    <nav class="public-footer-links" aria-label="接線站資訊">
      <a class="text-link" href="/about">關於接線站</a>
      <a class="text-link" href="/privacy">隱私權政策</a>
      <a class="text-link" href="/terms">服務條款</a>
    </nav>
    <p>手機：<a href="tel:0932542812">0932542812</a><br>
      電子郵件：<a href="mailto:chin.wei.chang0923@gmail.com">chin.wei.chang0923@gmail.com</a><br>
      歡迎大家有技術上的問題，歡迎來訊討論。</p>
  </footer>
```

修改後：

```html
  <footer class="site-footer">
    <p class="developer-credit">由 <strong>張智維</strong> 開發與維護</p>
    <nav class="public-footer-links" aria-label="接線站資訊">
      <a class="text-link" href="/about">關於接線站</a>
      <a class="text-link" href="/privacy">隱私權政策</a>
      <a class="text-link" href="/terms">服務條款</a>
      <a class="text-link" href="/updates">版本公告 · LINEBOT-261204-01</a>
    </nav>
    <p>手機：<a href="tel:0932542812">0932542812</a><br>
      電子郵件：<a href="mailto:chin.wei.chang0923@gmail.com">chin.wei.chang0923@gmail.com</a><br>
      歡迎大家有技術上的問題，歡迎來訊討論。</p>
  </footer>
```

## 公開資訊頁路由

修改前：

```js
 for (const page of ['about','privacy','terms']) files.set('/'+page,[page+'.html','text/html; charset=utf-8']);
```

修改後：

```js
 for (const page of ['about','privacy','terms','updates']) files.set('/'+page,[page+'.html','text/html; charset=utf-8']);
```

公告頁完整程式碼見 `public/updates.html`。LINEBOT-261204-01 首次提供公告入口。LINEBOT-261204-02 加入對話內的按鈕回覆，首頁頁尾顯示最新版本，公告頁保留兩筆歷史紀錄。
