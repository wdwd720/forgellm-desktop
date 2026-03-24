const { app, BrowserWindow } = require('electron');

app.whenReady().then(() => {
  const win = new BrowserWindow({
    webPreferences: {
      webviewTag: true,
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  win.loadURL('data:text/html,' + encodeURIComponent(`
    <html>
      <body style="display:flex; flex-direction:column; height: 100vh; margin: 0;">
        <h1>Test Webviews</h1>
        <div style="flex: 1; display:flex;">
          <webview id="ex" src="https://example.com" style="flex:1; border: 2px solid red;"></webview>
          <webview id="yt" src="https://youtube.com" style="flex:1; border: 2px solid blue;"></webview>
        </div>
        <script>
          const ex = document.getElementById('ex');
          const yt = document.getElementById('yt');
          ex.addEventListener('dom-ready', () => console.log('EX DOM READY'));
          yt.addEventListener('dom-ready', () => console.log('YT DOM READY'));
          ex.addEventListener('did-fail-load', (e) => console.log('EX FAIL', e.errorCode));
          yt.addEventListener('did-fail-load', (e) => console.log('YT FAIL', e.errorCode));
        </script>
      </body>
    </html>
  `));

  win.webContents.on('console-message', (e, level, message) => {
    console.log('[Test Log]:', message);
    if (message === 'YT DOM READY') {
      setTimeout(() => app.quit(), 2000);
    }
  });
});
