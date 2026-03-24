import { ArrowLeft, ArrowRight, Globe, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useDesktopEnvironment } from '@/app/environment/desktop';
import { useForgeStore } from '@/app/store/forge-store';

import { Button } from '@/components/ui/button';
import { ScreenHeader } from '@/components/ui/screen-header';

export const BrowserPage = () => {
  const environment = useDesktopEnvironment();
  const browserSession = useForgeStore((state) => state.browserSession);
  const navigateBrowser = useForgeStore((state) => state.navigateBrowser);
  const updateBrowserSession = useForgeStore((state) => state.updateBrowserSession);

  const webviewContainerRef = useRef<HTMLDivElement>(null);
  const webviewRef = useRef<any>(null);
  const [urlInput, setUrlInput] = useState(browserSession.url || '');
  const [webviewReady, setWebviewReady] = useState(false);



  useEffect(() => {
    setUrlInput(browserSession.url || '');
  }, [browserSession.url]);

  const handleNavigate = useCallback((targetUrl?: string) => {
    const raw = (targetUrl || urlInput).trim();
    if (!raw) return;
    const url = raw.startsWith('http') ? raw : `https://${raw}`;
    navigateBrowser(url);
    setUrlInput(url);
  }, [urlInput, navigateBrowser]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleNavigate();
  };

  // Mount webview element imperatively to avoid React prop issues
  useEffect(() => {
    if (!environment.isElectron || !webviewContainerRef.current) return;

    // Create the webview element imperatively
    const wv = document.createElement('webview') as any;
    wv.style.width = '100%';
    wv.style.height = '100%';
    wv.style.display = 'flex';
    wv.setAttribute('partition', 'persist:forge-browser');

    webviewContainerRef.current.innerHTML = '';
    webviewContainerRef.current.appendChild(wv);
    webviewRef.current = wv;

    const onDomReady = () => {
      console.log('[Browser] dom-ready fired');
      setWebviewReady(true);
    };
    const onStartLoading = () => {
      console.log('[Browser] did-start-loading fired');
      updateBrowserSession({ isLoading: true });
    };
    const onStopLoading = () => {
      console.log('[Browser] did-stop-loading fired', wv.getURL?.());
      updateBrowserSession({
        isLoading: false,
        title: wv.getTitle?.() || '',
        url: wv.getURL?.() || '',
      });
      setUrlInput(wv.getURL?.() || '');
    };
    const onPageTitleUpdated = (e: any) => {
      console.log('[Browser] page-title-updated fired', e.title);
      updateBrowserSession({ title: e.title || '' });
    };
    const onDidFailLoad = (e: any) => {
      console.error('[Browser] did-fail-load fired', { errorCode: e.errorCode, errorDescription: e.errorDescription, validatedURL: e.validatedURL, isMainFrame: e.isMainFrame });
    };
    const onConsoleMessage = (e: any) => {
      console.log(`[Browser Console msg type ${e.level}]:`, e.message);
    };

    wv.addEventListener('dom-ready', onDomReady);
    wv.addEventListener('did-start-loading', onStartLoading);
    wv.addEventListener('did-stop-loading', onStopLoading);
    wv.addEventListener('page-title-updated', onPageTitleUpdated);
    wv.addEventListener('did-fail-load', onDidFailLoad);
    wv.addEventListener('console-message', onConsoleMessage);

    // Load initial URL if one exists
    if (browserSession.url) {
      console.log('[Browser] Loading initial URL:', browserSession.url);
      wv.src = browserSession.url;
    } else {
      console.log('[Browser] No initial URL to load');
    }


    return () => {
      wv.removeEventListener('dom-ready', onDomReady);
      wv.removeEventListener('did-start-loading', onStartLoading);
      wv.removeEventListener('did-stop-loading', onStopLoading);
      wv.removeEventListener('page-title-updated', onPageTitleUpdated);
      webviewRef.current = null;
      setWebviewReady(false);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environment.isElectron]);

  // Navigate webview when session URL changes
  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv || !environment.isElectron || !browserSession.url) return;
    try {
      const currentUrl = wv.getURL ? wv.getURL() : wv.src || '';
      if (currentUrl !== browserSession.url) {
        wv.src = browserSession.url;
      }
    } catch {
      // Fallback
      wv.src = browserSession.url;
    }
  }, [browserSession.url, environment.isElectron, webviewReady]);

  const handleGoBack = () => {
    const wv = webviewRef.current;
    if (wv?.canGoBack?.()) wv.goBack();
  };

  const handleGoForward = () => {
    const wv = webviewRef.current;
    if (wv?.canGoForward?.()) wv.goForward();
  };

  const handleRefresh = () => {
    const wv = webviewRef.current;
    if (wv?.reload) wv.reload();
  };

  const showWebview = Boolean(browserSession.url) && environment.isElectron;
  const showEmptyState = !browserSession.url;
  const showPreview = Boolean(browserSession.url) && !environment.isElectron;

  return (
    <div style={{ height: 'calc(100vh - var(--titlebar-height, 38px) - 52px)', margin: '-1.5rem -2rem', display: 'flex', flexDirection: 'column' }}>
      {/* Header + URL bar */}
      <div className="px-8 py-4 border-b border-[var(--border-subtle)] shrink-0">
        <ScreenHeader title="Browser" />

        <div className="mt-3 flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={handleGoBack} disabled={!environment.isElectron}>
            <ArrowLeft className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" onClick={handleGoForward} disabled={!environment.isElectron}>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="sm" onClick={handleRefresh} disabled={!environment.isElectron}>
            {browserSession.isLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
          </Button>

          <div className="flex flex-1 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-0)] px-3 py-1.5">
            <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            <input
              className="flex-1 bg-transparent text-[0.82rem] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
              placeholder="Enter URL..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={handleKeyDown}
            />
            {browserSession.isLoading && (
              <Loader2 className="h-3 w-3 animate-spin text-[var(--accent-primary)]" />
            )}
          </div>

          <Button variant="primary" size="sm" onClick={() => handleNavigate()}>
            Go
          </Button>
        </div>

        {browserSession.title && (
          <div className="mt-1.5 text-[0.74rem] text-[var(--text-muted)] truncate">
            {browserSession.title}
          </div>
        )}
      </div>

      {/* Browser viewport */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative', background: showEmptyState ? 'var(--surface-0)' : '#fff' }}>
        {showEmptyState && (
          <div className="flex h-full flex-col items-center justify-center gap-4">
            <Globe className="h-12 w-12 text-[var(--text-muted)] opacity-30" />
            <div className="text-center">
              <div className="text-[0.88rem] font-medium text-[var(--text-secondary)]">Embedded Browser</div>
              <div className="mt-1 max-w-[300px] text-[0.78rem] text-[var(--text-muted)] leading-relaxed">
                This is a secondary embedded browser for manual browsing. Assistant-driven browser actions open in your default browser on your device.
              </div>
            </div>
          </div>
        )}

        <div
          ref={webviewContainerRef}
          style={{
            position: 'absolute',
            inset: 0,
            visibility: showWebview ? 'visible' : 'hidden',
            pointerEvents: showWebview ? 'auto' : 'none',
          }}
        />

        {showPreview && (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <Globe className="h-10 w-10 text-[var(--accent-primary)] opacity-40" />
            <div className="text-center">
              <div className="text-[0.86rem] font-medium text-[var(--text-secondary)]">Browser Preview</div>
              <div className="mt-1 text-[0.78rem] text-[var(--text-muted)]">
                Navigated to: <span className="font-medium text-[var(--accent-primary)]">{browserSession.url}</span>
              </div>
              <div className="mt-2 text-[0.74rem] text-[var(--text-muted)]">
                Full browser rendering is available in the Electron desktop app.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
