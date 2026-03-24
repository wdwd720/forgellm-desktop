import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const viteEntry = path.resolve(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const vitePort = 41732;
const viteUrl = `http://127.0.0.1:${vitePort}`;
const taskPrompt = 'find a good YouTube video on training AI models and play it';
const shoppingTaskPrompt =
  'open amazon, find me Tektro E10.11 brake pads under 40 dollars, compare a few options, and buy it';
const toothpasteTaskPrompt = 'buy a toothpaste off amazon';
const bikeTaskPrompt = 'buy a bike off amazon';
const infoTaskPrompt = 'find how to fine tune a small language model';
const missingConstraintPrompt =
  'open amazon, find me brake pads for this ebike brake model under 40 dollars, and buy it';
const workspaceSnapshotKey = 'forge-browser-task-run-smoke-workspace-snapshot';
const workspaceDatasetFilesKey = 'forge-browser-task-run-smoke-workspace-dataset-files';
const workspaceBrowserRunFilesKey = 'forge-browser-task-run-smoke-workspace-browser-runs';
const workspaceBrowserSkillFilesKey = 'forge-browser-task-run-smoke-workspace-browser-skills';
const workspaceBrowserSkillHealthFilesKey = 'forge-browser-task-run-smoke-workspace-browser-skill-health';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const log = (message) => {
  process.stdout.write(`${message}\n`);
};

const getTaskIRStep = (taskIR, stepKey) => taskIR?.steps?.find((step) => step.stepKey === stepKey) ?? null;

const waitForHttp = async (url, timeoutMs, label) => {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'not ready';

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, {
        headers: {
          Connection: 'close',
        },
      });
      if (response.ok) {
        return;
      }
      lastError = `status ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }

    await wait(250);
  }

  throw new Error(`${label} did not become ready: ${lastError}`);
};

const spawnManagedNode = (args, env) =>
  spawn(process.execPath, args, {
    cwd: repoRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

const prefixStream = (stream, prefix) => {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed) {
        log(`[${prefix}] ${trimmed}`);
      }
    }
  });
};

const killChildTree = (child) =>
  new Promise((resolve) => {
    if (!child || child.exitCode !== null) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    child.once('exit', finish);

    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      killer.once('exit', finish);
      killer.once('error', () => {
        try {
          child.kill('SIGTERM');
        } catch {}
        setTimeout(finish, 1000);
      });
      return;
    }

    try {
      child.kill('SIGTERM');
    } catch {}
    setTimeout(finish, 1000);
  });

const launchSmokeBrowser = async () => {
  for (const channel of ['msedge', 'chrome']) {
    try {
      const browser = await chromium.launch({
        channel,
        headless: true,
      });
      return { browser, channel };
    } catch (error) {
      log(`[browser] ${channel} unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  throw new Error('Could not launch a Chromium-based browser. Install Edge or Chrome to run browser task run smokes.');
};

const injectSmokeBridge = async (context) => {
  await context.addInitScript(({ snapshotKey, datasetFilesKey, browserRunFilesKey, browserSkillFilesKey, browserSkillHealthFilesKey }) => {
    const smokeBrowserState = {
      pageTitle: 'YouTube',
      pageUrl: 'https://www.youtube.com',
      pageText: 'YouTube',
      pageReadyState: 'complete',
      pageCandidates: [],
      pageActionCandidates: [],
      selectedShoppingTitle: null,
      amazonNavigateFailuresRemaining: 0,
      amazonProductReadFailuresRemaining: 0,
      amazonSelectorAssertFailuresRemaining: 0,
      amazonAddToCartClickCount: 0,
      lastApprovedSideEffectSelector: null,
    };
    const smokeControl = {
      amazonNavigateMode: 'normal',
      amazonShoppingMode: 'normal',
      amazonProductReadMode: 'normal',
      amazonAddToCartMode: 'redirect-cart',
      amazonPdpActionMode: 'standard',
    };

    const writeSmokePage = (pageTitle, pageUrl, pageText, options = {}) => {
      smokeBrowserState.pageTitle = pageTitle;
      smokeBrowserState.pageUrl = pageUrl;
      smokeBrowserState.pageText = pageText;
      smokeBrowserState.pageReadyState =
        typeof options.readyState === 'string' && options.readyState ? options.readyState : 'complete';
      smokeBrowserState.pageCandidates = Array.isArray(options.resultCandidates) ? options.resultCandidates : [];
      smokeBrowserState.pageActionCandidates = Array.isArray(options.productPageActionCandidates)
        ? options.productPageActionCandidates
        : [];
      return {
        title: pageTitle,
        url: pageUrl,
        text: pageText,
        readyState: smokeBrowserState.pageReadyState,
        resultCandidates: smokeBrowserState.pageCandidates,
        productPageActionCandidates: smokeBrowserState.pageActionCandidates,
      };
    };

    const buildAmazonCandidate = ({
      text,
      href,
      selector,
      ordinal,
      candidateKind,
      priceText = null,
      contextText = null,
    }) => ({
      text,
      href,
      selector,
      ordinal,
      candidateKind,
      priceText,
      contextText,
    });

    const buildAmazonProductActionCandidate = ({
      kind,
      selector,
      visibleText,
      buyBoxRegion,
      confidence,
      disabled = false,
      blockedReason = null,
      href = null,
      controlId = null,
      controlName = null,
      containerHint = '#desktop_buybox',
      controlType = 'button',
      sourcePass = 'strict-buybox',
      buyBoxSignals = ['in_stock', 'quantity', 'seller_amazon', 'price_visible'],
    }) => ({
      kind,
      selector,
      href,
      visibleText,
      controlId,
      controlName,
      containerHint,
      confidence,
      disabled,
      blockedReason,
      buyBoxRegion,
      controlType,
      sourcePass,
      buyBoxSignals,
    });

    const getAmazonProductId = (href) => {
      const match = String(href || '').match(/\/(?:dp|gp\/product)\/([^/?]+)/i);
      return match?.[1] ?? 'SMOKE123';
    };

    const stripOrigin = (href) => String(href || '').replace(/^https?:\/\/[^/]+/i, '');

    const isTrustedAmazonProductHref = (href) =>
      /amazon\.com\/(?:dp|gp\/product)\//i.test(String(href || ''));

    const findMatchingCandidate = (selector) =>
      smokeBrowserState.pageCandidates.find((candidate) => {
        const hrefFragment = String(candidate?.href || '').replace(/^https?:\/\/[^/]+/i, '');
        return (
          (candidate?.selector && selector.includes(candidate.selector)) ||
          (hrefFragment && selector.includes(hrefFragment)) ||
          (candidate?.text && selector.toLowerCase().includes(String(candidate.text).toLowerCase()))
        );
      }) ?? null;

    const findMatchingProductActionCandidate = (selector) =>
      smokeBrowserState.pageActionCandidates.find((candidate) => {
        const hrefFragment = String(candidate?.href || '').replace(/^https?:\/\/[^/]+/i, '');
        return (
          (candidate?.selector && selector.includes(candidate.selector)) ||
          (hrefFragment && selector.includes(hrefFragment))
        );
      }) ?? null;

    const buildBridgeMeta = (page) => ({
      status: 'connected',
      kind: 'chrome',
      mode: 'browser-extension',
      sessionId: 'smoke-session',
      targetId: 'smoke-target',
      pageTitle: page.title,
      pageUrl: page.url,
      lastReadAt: new Date().toISOString(),
      lastError: null,
      connectedAt: new Date().toISOString(),
      contextLabel: 'Smoke browser bridge',
      usedFallback: false,
      diagnostics: ['browser-task-run smoke bridge'],
      profileName: null,
      profileDirectory: null,
      isManagedSession: false,
    });

    const buildBridgeOnlyResult = (page) => ({
      success: true,
      data: 'Success',
      meta: {
        browserBridge: buildBridgeMeta(page),
      },
    });

    const buildActionResult = (page) => ({
      success: true,
      data: 'Success',
      meta: {
        browserBridge: buildBridgeMeta(page),
        page,
      },
    });

    const buildYouTubeHomePage = (url = 'https://www.youtube.com') =>
      writeSmokePage('YouTube', url, 'YouTube\nHome\nSubscriptions');

    const buildYouTubeResultsPage = (url) =>
      writeSmokePage(
        'training ai models - YouTube',
        url,
        [
          'Filters',
          'Training AI Models Tutorial for Beginners',
          'Complete guide to training small AI models',
          'Fast AI models short',
        ].join('\n'),
      );

    const buildYouTubeWatchPage = (title) =>
      writeSmokePage(
        title,
        'https://www.youtube.com/watch?v=smoke123',
        `${title}\nWatch now\nPause\nBeginner guide to training AI models`,
      );

    const buildGoogleResultsPage = (url, title, text) => writeSmokePage(title, url, text);

    const buildAmazonHomePage = (url = 'https://www.amazon.com') =>
      writeSmokePage('Amazon.com', url, 'Amazon\nHello, sign in\nDepartments');

    const getAmazonShoppingCatalog = (url) => {
      const query = decodeURIComponent(String(url || '').match(/[?&]k=([^&]+)/i)?.[1] || '').toLowerCase();
      if (/\btoothpaste\b/.test(query)) {
        return {
          title: 'Fresh Mint Whitening Toothpaste 3 Pack',
          href: 'https://www.amazon.com/dp/TOOTH123',
          priceText: '$13.71',
          secondaryTitle: 'Sensitive Care Toothpaste Twin Pack',
          secondaryHref: 'https://www.amazon.com/dp/TOOTH456',
          secondaryPriceText: '$16.49',
        };
      }
      if (/\bbike\b/.test(query)) {
        return {
          title: 'City Commuter Bike with 7 Speeds',
          href: 'https://www.amazon.com/dp/BIKE123',
          priceText: '$329.99',
          secondaryTitle: 'Trail Hybrid Bike with Disc Brakes',
          secondaryHref: 'https://www.amazon.com/dp/BIKE456',
          secondaryPriceText: '$379.99',
        };
      }
      return {
        title: 'Tektro E10.11 organic brake pads pair',
        href: 'https://www.amazon.com/dp/SMOKE123',
        priceText: '$24.99',
        secondaryTitle: 'Tektro E10.11 ceramic brake pads premium',
        secondaryHref: 'https://www.amazon.com/dp/SMOKE456',
        secondaryPriceText: '$34.95',
      };
    };

    const buildAmazonResultsPage = (url) => {
      const catalog = getAmazonShoppingCatalog(url);
      if (smokeControl.amazonShoppingMode === 'junk-only') {
        return writeSmokePage(
          'Amazon.com: brake pads results',
          url,
          [
            'Amazon results',
            'Sponsored',
            'Overall Pick',
            'Best Seller',
            'Add to cart',
            'More Buying Choices',
            'Toys & Games',
            'Departments',
            'Filter by price',
          ].join('\n'),
          {
            resultCandidates: [
              buildAmazonCandidate({
                text: 'Sponsored',
                href: 'javascript:void(0)',
                selector: 'a[href*="void(0)"]',
                ordinal: 1,
                candidateKind: 'product',
                priceText: '$19.99',
                contextText: 'Sponsored Prime delivery $19.99',
              }),
              buildAmazonCandidate({
                text: 'Overall Pick',
                href: '#',
                selector: 'a[href="#"]',
                ordinal: 2,
                candidateKind: 'product',
                priceText: '$21.99',
                contextText: 'Overall Pick top choice $21.99',
              }),
              buildAmazonCandidate({
                text: 'Best Seller',
                href: 'https://www.amazon.com/s?k=brake+pads&ref=best-seller',
                selector: 'a[href*="best-seller"]',
                ordinal: 3,
                candidateKind: 'product',
                contextText: 'Best Seller brake pads department',
              }),
              buildAmazonCandidate({
                text: 'Add to cart',
                href: 'javascript:void(0)',
                selector: 'a[href*="void(0)"]',
                ordinal: 4,
                candidateKind: 'product',
                contextText: 'Add to cart Prime delivery',
              }),
              buildAmazonCandidate({
                text: 'More Buying Choices',
                href: 'https://www.amazon.com/gp/offer-listing/SMOKE123',
                selector: 'a[href*="/gp/offer-listing/SMOKE123"]',
                ordinal: 5,
                candidateKind: 'product',
                priceText: '$22.99',
                contextText: 'More Buying Choices from $22.99',
              }),
              buildAmazonCandidate({
                text: 'Toys & Games',
                href: 'https://www.amazon.com/b/toys-and-games',
                selector: 'a[href*="/b/toys-and-games"]',
                ordinal: 6,
                candidateKind: 'navigation',
                contextText: 'Departments Toys & Games',
              }),
            ],
          },
        );
      }

      if (smokeControl.amazonShoppingMode === 'navigation-only') {
        return writeSmokePage(
          'Amazon.com: brake pads results',
          url,
          [
            'Amazon results',
            'Toys & Games',
            'Bike Accessories',
            'Departments',
            'Filter by price',
            'Sponsored deals',
          ].join('\n'),
          {
            resultCandidates: [
              buildAmazonCandidate({
                text: 'Toys & Games',
                href: 'https://www.amazon.com/b/toys-and-games',
                selector: 'a[href*="/b/toys-and-games"]',
                ordinal: 1,
                candidateKind: 'navigation',
                contextText: 'Departments Toys & Games',
              }),
              buildAmazonCandidate({
                text: 'Bike Accessories',
                href: 'https://www.amazon.com/bike-accessories',
                selector: 'a[href*="/bike-accessories"]',
                ordinal: 2,
                candidateKind: 'navigation',
                contextText: 'Departments Bike Accessories',
              }),
              buildAmazonCandidate({
                text: 'Filter by price',
                href: 'https://www.amazon.com/s?k=brake+pads&rh=p_36%3A1000-4000',
                selector: 'a[href*="rh=p_36"]',
                ordinal: 3,
                candidateKind: 'filter',
                contextText: 'Filter by price Under $40',
              }),
            ],
          },
        );
      }

      return writeSmokePage(
        'Amazon.com: brake pads results',
        url,
        [
          'Amazon results',
          catalog.title,
          catalog.priceText,
          'Prime delivery',
          catalog.secondaryTitle,
          catalog.secondaryPriceText,
          'Prime delivery',
          'Toys & Games',
          'Departments',
          'Generic brake pad replacement kit',
          '$42.50',
          'Limited stock',
        ].join('\n'),
        {
          resultCandidates: [
            buildAmazonCandidate({
              text: 'Sponsored',
              href: 'javascript:void(0)',
              selector: 'a[href*="void(0)"]',
              ordinal: 1,
              candidateKind: 'product',
              priceText: '$19.99',
              contextText: 'Sponsored Prime delivery $19.99',
            }),
            buildAmazonCandidate({
              text: 'Overall Pick',
              href: '#',
              selector: 'a[href="#"]',
              ordinal: 2,
              candidateKind: 'product',
              priceText: '$21.99',
              contextText: 'Overall Pick top choice $21.99',
            }),
            buildAmazonCandidate({
              text: catalog.title,
              href: catalog.href,
              selector: `a[href*="${stripOrigin(catalog.href)}"]`,
              ordinal: 3,
              candidateKind: 'product',
              priceText: catalog.priceText,
              contextText: `${catalog.title} ${catalog.priceText} Prime delivery`,
            }),
            buildAmazonCandidate({
              text: catalog.secondaryTitle,
              href: catalog.secondaryHref,
              selector: `a[href*="${stripOrigin(catalog.secondaryHref)}"]`,
              ordinal: 4,
              candidateKind: 'product',
              priceText: catalog.secondaryPriceText,
              contextText: `${catalog.secondaryTitle} ${catalog.secondaryPriceText} Prime delivery`,
            }),
            buildAmazonCandidate({
              text: 'Best Seller',
              href: 'https://www.amazon.com/s?k=brake+pads&ref=best-seller',
              selector: 'a[href*="best-seller"]',
              ordinal: 5,
              candidateKind: 'product',
              contextText: 'Best Seller brake pads department',
            }),
            buildAmazonCandidate({
              text: 'Add to cart',
              href: 'javascript:void(0)',
              selector: 'a[href*="void(0)"]',
              ordinal: 6,
              candidateKind: 'product',
              contextText: 'Add to cart Prime delivery',
            }),
            buildAmazonCandidate({
              text: 'More Buying Choices',
              href: 'https://www.amazon.com/gp/offer-listing/SMOKE123',
              selector: 'a[href*="/gp/offer-listing/SMOKE123"]',
              ordinal: 7,
              candidateKind: 'product',
              priceText: '$22.99',
              contextText: 'More Buying Choices from $22.99',
            }),
            buildAmazonCandidate({
              text: 'Toys & Games',
              href: 'https://www.amazon.com/b/toys-and-games',
              selector: 'a[href*="/b/toys-and-games"]',
              ordinal: 8,
              candidateKind: 'navigation',
              contextText: 'Departments Toys & Games',
            }),
            buildAmazonCandidate({
              text: 'Filter by price',
              href: 'https://www.amazon.com/s?k=brake+pads&rh=p_36%3A1000-4000',
              selector: 'a[href*="rh=p_36"]',
              ordinal: 9,
              candidateKind: 'filter',
              contextText: 'Filter by price Under $40',
            }),
          ],
        },
      );
    };

    const buildAmazonProductPageActionCandidates = (mode = smokeControl.amazonPdpActionMode) => {
      if (mode === 'related-only') {
        return [
          buildAmazonProductActionCandidate({
            kind: 'add_to_cart',
            selector: '#add-all-to-cart-button',
            visibleText: 'Add all to Cart',
            buyBoxRegion: 'related_item',
            confidence: 0.22,
            blockedReason: 'related-item-region',
            containerHint: '#bundleV2_feature_div',
            buyBoxSignals: ['price_visible'],
          }),
        ];
      }

      if (mode === 'variant-required') {
        return [
          buildAmazonProductActionCandidate({
            kind: 'add_to_cart',
            selector: '#add-to-cart-button',
            visibleText: 'Add to Cart',
            controlId: 'add-to-cart-button',
            controlName: 'submit.add-to-cart',
            buyBoxRegion: 'primary',
            confidence: 0.94,
            disabled: true,
            blockedReason: 'control-disabled',
          }),
          buildAmazonProductActionCandidate({
            kind: 'buy_now',
            selector: '#buy-now-button',
            visibleText: 'Buy Now',
            controlId: 'buy-now-button',
            controlName: 'submit.buy-now',
            buyBoxRegion: 'primary',
            confidence: 0.82,
            disabled: true,
            blockedReason: 'control-disabled',
          }),
        ];
      }

      if (mode === 'button-no-href') {
        return [
          buildAmazonProductActionCandidate({
            kind: 'add_to_cart',
            selector: 'input[name="submit.add-to-cart"]',
            visibleText: 'Add to Cart',
            controlName: 'submit.add-to-cart',
            buyBoxRegion: 'unknown',
            confidence: 0.82,
            containerHint: '#centerCol buybox',
            controlType: 'input_submit',
            sourcePass: 'fallback-buybox',
            buyBoxSignals: ['in_stock', 'quantity', 'seller_amazon', 'price_visible', 'refund_or_return'],
          }),
          buildAmazonProductActionCandidate({
            kind: 'buy_now',
            selector: 'input[name="submit.buy-now"]',
            visibleText: 'Buy Now',
            controlName: 'submit.buy-now',
            buyBoxRegion: 'unknown',
            confidence: 0.74,
            containerHint: '#centerCol buybox',
            controlType: 'input_submit',
            sourcePass: 'fallback-buybox',
            buyBoxSignals: ['in_stock', 'quantity', 'seller_amazon', 'price_visible'],
          }),
        ];
      }

      if (mode === 'kind-missing') {
        return [
          buildAmazonProductActionCandidate({
            kind: 'unknown',
            selector: '#add-to-cart-button',
            visibleText: 'Add to Cart',
            controlId: 'add-to-cart-button',
            controlName: 'submit.add-to-cart',
            buyBoxRegion: 'primary',
            confidence: 0.78,
            blockedReason: 'unknown-action',
            controlType: 'button',
            sourcePass: 'strict-buybox',
            buyBoxSignals: ['in_stock', 'quantity', 'seller_amazon', 'price_visible'],
          }),
        ];
      }

      if (mode === 'sticky') {
        return [
          buildAmazonProductActionCandidate({
            kind: 'add_to_cart',
            selector: '#sticky-atc-button',
            visibleText: 'Add to Cart',
            controlId: 'sticky-atc-button',
            controlName: 'submit.add-to-cart',
            buyBoxRegion: 'sticky',
            confidence: 0.86,
            containerHint: '#sticky-buybox',
            controlType: 'button',
            sourcePass: 'fallback-buybox',
            buyBoxSignals: ['in_stock', 'price_visible'],
          }),
        ];
      }

      return [
        buildAmazonProductActionCandidate({
          kind: 'add_to_cart',
          selector: '#add-to-cart-button',
          visibleText: 'Add to Cart',
          controlId: 'add-to-cart-button',
          controlName: 'submit.add-to-cart',
          buyBoxRegion: 'primary',
          confidence: 0.98,
        }),
        buildAmazonProductActionCandidate({
          kind: 'buy_now',
          selector: '#buy-now-button',
          visibleText: 'Buy Now',
          controlId: 'buy-now-button',
          controlName: 'submit.buy-now',
          buyBoxRegion: 'primary',
          confidence: 0.89,
        }),
        buildAmazonProductActionCandidate({
          kind: 'add_to_cart',
          selector: '#add-all-to-cart-button',
          visibleText: 'Add all to Cart',
          buyBoxRegion: 'related_item',
          confidence: 0.18,
          blockedReason: 'related-item-region',
          containerHint: '#bundleV2_feature_div',
        }),
      ];
    };

    const buildAmazonProductPage = (title, href = 'https://www.amazon.com/dp/SMOKE123', priceText = '$24.99') => {
      smokeBrowserState.amazonProductReadFailuresRemaining =
        smokeControl.amazonProductReadMode === 'loading-once' ? 1 : 0;
      smokeBrowserState.amazonAddToCartClickCount = 0;
      smokeBrowserState.lastApprovedSideEffectSelector = null;
      const variantRequirementLines =
        smokeControl.amazonPdpActionMode === 'variant-required'
          ? ['Select size before Add to Cart', 'Choose your configuration']
          : [];
      return writeSmokePage(
        title,
        href,
        [
          title,
          `Price ${priceText}`,
          'In Stock',
          'Quantity 1',
          'Sold by Amazon.com',
          'Ships from Amazon.com',
          'FREE 30-day refund/replacement',
          ...variantRequirementLines,
          'Add to Cart',
          'Buy Now',
          'Prime delivery',
          'Cart 0',
        ].join('\n'),
        {
          productPageActionCandidates: buildAmazonProductPageActionCandidates(),
        },
      );
    };

    const buildAmazonCategoryPage = (title = 'Toys & Games') =>
      writeSmokePage(
        title,
        'https://www.amazon.com/b/toys-and-games',
        `${title}\nShop by department\nFeatured categories\nDeals and promotions`,
      );

    const buildAmazonCartPage = (title) =>
      writeSmokePage(
        'Amazon Cart',
        'https://www.amazon.com/gp/cart/view.html',
        `Shopping Cart\n${title}\nProceed to checkout\nCart subtotal`,
      );

    const buildAmazonInlineCartSuccessPage = (
      title,
      href,
      priceText = '$24.99',
    ) =>
      writeSmokePage(
        title,
        href,
        [
          title,
          `Price ${priceText}`,
          'Added to Cart',
          'Go to Cart',
          'Proceed to checkout',
          'Subtotal $13.71',
          'Quantity is 1',
          'Cart 1',
          'Prime delivery',
        ].join('\n'),
        {
          productPageActionCandidates: [
            buildAmazonProductActionCandidate({
              kind: 'go_to_cart',
              selector: '#sw-gtc a',
              visibleText: 'Go to Cart',
              href: 'https://www.amazon.com/gp/cart/view.html',
              buyBoxRegion: 'primary',
              confidence: 0.91,
              containerHint: '#sw-atc-confirmation',
            }),
            buildAmazonProductActionCandidate({
              kind: 'checkout',
              selector: '#sc-buy-box-ptc-button',
              visibleText: 'Proceed to checkout',
              buyBoxRegion: 'primary',
              confidence: 0.88,
              containerHint: '#sw-atc-confirmation',
            }),
          ],
        },
      );

    const buildExampleTargetPage = () =>
      writeSmokePage(
        'Example.com Return Policy',
        'https://example.com/policies/returns',
        [
          'Return policy',
          'Returns are accepted within 30 days of delivery.',
          'Items must be unused and in original packaging.',
          'Refunds are processed within 5 business days.',
        ].join('\n'),
      );

    globalThis.__browserTaskRunSmokeControl = smokeControl;
    globalThis.__browserTaskRunSmokeState = smokeBrowserState;
    globalThis.forgeDesktop = {
      platform: 'win32',
      versions: {
        electron: 'smoke',
        chrome: null,
        node: 'smoke',
      },
      windowControls: {
        minimize: async () => undefined,
        toggleMaximize: async () => false,
        close: async () => undefined,
        isMaximized: async () => false,
      },
      onWindowStateChange: () => () => undefined,
      workspace: {
        loadSnapshot: async () => {
          const raw = localStorage.getItem(snapshotKey);
          return raw ? JSON.parse(raw) : null;
        },
        saveSnapshot: async (snapshot) => {
          localStorage.setItem(snapshotKey, JSON.stringify(snapshot));
        },
        importFiles: async () => [],
        importFolder: async () => [],
        prepareSource: async () => ({
          prepStatus: 'Prepared',
          chunkCount: 1,
          lastPreparedAt: new Date().toISOString(),
        }),
        readPreparedSource: async (_workspace, sourceId) => ({
          sourceId,
          chunks: ['Smoke source chunk for browser task run durability checks.'],
        }),
        writeDatasetExport: async (_workspace, exportPayload) => {
          const exportedPath = `.forge/datasets/${exportPayload?.datasetId}.json`;
          const raw = localStorage.getItem(datasetFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            datasetFilesKey,
            JSON.stringify({
              ...existing,
              [exportedPath]: exportPayload,
            }),
          );
          return { exportedPath };
        },
        writeBrowserRunEvidenceBundle: async (_workspace, bundle) => {
          const evidencePath = `.forge/browser-runs/${bundle?.runId}.json`.replace(/\.json$/i, '/evidence.json');
          const summaryPath = bundle?.outcomeSummary ? `.forge/browser-runs/${bundle?.runId}/summary.json` : null;
          const raw = localStorage.getItem(browserRunFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            browserRunFilesKey,
            JSON.stringify({
              ...existing,
              [evidencePath]: bundle,
              ...(summaryPath ? { [summaryPath]: bundle.outcomeSummary } : {}),
            }),
          );
          return { evidencePath, summaryPath };
        },
        writeBrowserSkillPackage: async (_workspace, payload) => {
          const skillDir = `.forge/browser-skills/${String(payload?.skillId || '').replace(/[^A-Za-z0-9._-]/g, '-')}`;
          const manifestPath = `${skillDir}/manifest.json`;
          const templatePath = `${skillDir}/template.json`;
          const contractPath = `${skillDir}/contract.json`;
          const raw = localStorage.getItem(browserSkillFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            browserSkillFilesKey,
            JSON.stringify({
              ...existing,
              [manifestPath]: {
                ...payload?.manifest,
                artifactPaths: {
                  manifestPath,
                  templatePath,
                  contractPath,
                },
              },
              [templatePath]: payload?.template,
              [contractPath]: payload?.contract,
            }),
          );
          return { manifestPath, templatePath, contractPath };
        },
        verifyBrowserSkillPackageFiles: async (_workspace, manifestPath) => {
          const raw = localStorage.getItem(browserSkillFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          const skillDir = String(manifestPath || '').replace(/\/manifest\.json$/i, '');
          const templatePath = `${skillDir}/template.json`;
          const contractPath = `${skillDir}/contract.json`;
          return {
            manifestExists: Object.prototype.hasOwnProperty.call(existing, manifestPath),
            templateExists: Object.prototype.hasOwnProperty.call(existing, templatePath),
            contractExists: Object.prototype.hasOwnProperty.call(existing, contractPath),
          };
        },
        writeBrowserSkillHealthReport: async (_workspace, payload) => {
          const skillDir = `.forge/browser-skill-health/${String(payload?.skillId || '').replace(/[^A-Za-z0-9._-]/g, '-')}`;
          const historyKey = typeof payload?.historyKey === 'string' && payload.historyKey ? payload.historyKey : 'latest';
          const latestPath = `${skillDir}/latest.json`;
          const historyPath = `${skillDir}/history/${historyKey}.json`;
          const raw = localStorage.getItem(browserSkillHealthFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          localStorage.setItem(
            browserSkillHealthFilesKey,
            JSON.stringify({
              ...existing,
              [latestPath]: payload?.report,
              [historyPath]: payload?.report,
            }),
          );
          return { latestPath, historyPath };
        },
        verifyBrowserSkillHealthReportFiles: async (_workspace, latestPath, historyPath) => {
          const raw = localStorage.getItem(browserSkillHealthFilesKey);
          const existing = raw ? JSON.parse(raw) : {};
          return {
            latestExists: Object.prototype.hasOwnProperty.call(existing, latestPath),
            historyExists: Object.prototype.hasOwnProperty.call(existing, historyPath),
          };
        },
        normalizeBrowserIntent: async () => ({
          status: 'disabled',
          provider: null,
          model: null,
          reason: 'not-configured',
        }),
        executeAction: async (_workspace, type, payload) => {
          if (type === 'browser-go-to-url') {
            const url = String(payload?.url || '');
            const isAmazonUrl = /amazon\.com/i.test(url);
            const buildSignInPage = () =>
              buildActionResult(
                writeSmokePage(
                  'Amazon Sign-In',
                  'https://www.amazon.com/ap/signin',
                  'Amazon Sign-In\nSign in to continue\nEmail or mobile phone number',
                ),
              );

            if (isAmazonUrl && smokeControl.amazonNavigateMode === 'sign-in-wall') {
              return buildSignInPage();
            }

            if (
              isAmazonUrl &&
              smokeControl.amazonNavigateMode === 'sign-in-once' &&
              smokeBrowserState.amazonNavigateFailuresRemaining > 0
            ) {
              smokeBrowserState.amazonNavigateFailuresRemaining -= 1;
              return buildSignInPage();
            }

            const page = url.includes('google.com/search')
              ? /site(?::|%3A)example\.com/i.test(url)
                ? buildGoogleResultsPage(
                    url,
                    'return policy - Google Search',
                    'Google Search\nSearch results\nExample.com Return Policy\nCustomer support',
                  )
                : buildGoogleResultsPage(
                    url,
                    'how to fine tune a small language model - Google Search',
                    'Google Search\nSearch results\nHow to fine tune a small language model\nPeople also ask',
                  )
              : url.includes('youtube.com/results')
                ? buildYouTubeResultsPage(url)
                : /amazon\.com\/s\?/i.test(url)
                  ? buildAmazonResultsPage(url)
                  : /amazon\.com/i.test(url)
                    ? buildAmazonHomePage(url)
                    : /example\.com/i.test(url)
                      ? buildExampleTargetPage()
                      : buildYouTubeHomePage(url || 'https://www.youtube.com');

            if (/amazon\.com\/?$/i.test(url)) {
              if (smokeControl.amazonNavigateMode === 'stale') {
                return buildBridgeOnlyResult({ title: '', url: '', text: '' });
              }

              if (smokeControl.amazonNavigateMode === 'wrong-domain') {
                const wrongPage = writeSmokePage(
                  'Example Domain',
                  'https://www.example.com/',
                  'Example Domain\nThis domain is for use in illustrative examples.',
                );
                return buildActionResult(wrongPage);
              }
            }

            return buildActionResult(page);
          }

          if (type === 'browser-read-page') {
            if (
              /amazon\.com\/dp\//i.test(smokeBrowserState.pageUrl) &&
              smokeBrowserState.amazonProductReadFailuresRemaining > 0
            ) {
              smokeBrowserState.amazonProductReadFailuresRemaining -= 1;
              return {
                success: false,
                data: null,
                error: 'Failed to establish live content context for tab 7: Tab 7 is still loading.',
                meta: {
                  browserBridge: buildBridgeMeta({
                    title: smokeBrowserState.pageTitle,
                    url: smokeBrowserState.pageUrl,
                    text: smokeBrowserState.pageText,
                  }),
                },
              };
            }

            const page = writeSmokePage(
              smokeBrowserState.pageTitle,
              smokeBrowserState.pageUrl,
              smokeBrowserState.pageText,
              {
                readyState: smokeBrowserState.pageReadyState,
                resultCandidates: smokeBrowserState.pageCandidates,
                productPageActionCandidates: smokeBrowserState.pageActionCandidates,
              },
            );
            return buildActionResult(page);
          }

          if (type === 'browser-assert-selector') {
            const selector = String(payload?.selector || '');
            const matchedActionCandidate = findMatchingProductActionCandidate(selector);
            if (
              smokeControl.amazonPdpActionMode === 'selector-fail-once' &&
              smokeBrowserState.amazonSelectorAssertFailuresRemaining > 0
            ) {
              smokeBrowserState.amazonSelectorAssertFailuresRemaining -= 1;
              return {
                success: false,
                data: null,
                error: `Selector not available for trusted PDP action: ${selector}`,
                meta: {
                  browserBridge: buildBridgeMeta({
                    title: smokeBrowserState.pageTitle,
                    url: smokeBrowserState.pageUrl,
                    text: smokeBrowserState.pageText,
                  }),
                },
              };
            }
            return {
              success: Boolean(
                matchedActionCandidate &&
                  !matchedActionCandidate.disabled &&
                  matchedActionCandidate.buyBoxRegion !== 'related_item',
              ),
              data: matchedActionCandidate ? 'selector-present' : null,
              error:
                matchedActionCandidate && !matchedActionCandidate.disabled && matchedActionCandidate.buyBoxRegion !== 'related_item'
                  ? null
                  : `Selector not available for trusted PDP action: ${selector}`,
              meta: {
                browserBridge: buildBridgeMeta({
                  title: smokeBrowserState.pageTitle,
                  url: smokeBrowserState.pageUrl,
                  text: smokeBrowserState.pageText,
                }),
              },
            };
          }

          if (type === 'browser-click') {
            const selector = String(payload?.selector || '');
            const matchedCandidate = findMatchingCandidate(selector);
            const matchedActionCandidate = findMatchingProductActionCandidate(selector);
            const selectedTitle =
              matchedCandidate?.text ||
              selector.replace(/^text=/i, '').trim() ||
              'Training AI Models Tutorial for Beginners';
            let page = writeSmokePage(
              smokeBrowserState.pageTitle,
              smokeBrowserState.pageUrl,
              smokeBrowserState.pageText,
              {
                readyState: smokeBrowserState.pageReadyState,
                resultCandidates: smokeBrowserState.pageCandidates,
                productPageActionCandidates: smokeBrowserState.pageActionCandidates,
              },
            );

            if (
              /amazon\.com\/dp\//i.test(smokeBrowserState.pageUrl) &&
              matchedActionCandidate?.kind === 'add_to_cart' &&
              matchedActionCandidate.buyBoxRegion !== 'related_item' &&
              !matchedActionCandidate.disabled
            ) {
              smokeBrowserState.amazonAddToCartClickCount += 1;
              smokeBrowserState.lastApprovedSideEffectSelector = selector;
              if (smokeControl.amazonAddToCartMode === 'inline-success') {
                page = buildAmazonInlineCartSuccessPage(
                  smokeBrowserState.selectedShoppingTitle || 'Selected shopping item',
                  smokeBrowserState.pageUrl,
                );
              } else if (smokeControl.amazonAddToCartMode === 'inline-no-change') {
                page = writeSmokePage(
                  smokeBrowserState.pageTitle,
                  smokeBrowserState.pageUrl,
                  smokeBrowserState.pageText,
                  {
                    readyState: smokeBrowserState.pageReadyState,
                    resultCandidates: smokeBrowserState.pageCandidates,
                    productPageActionCandidates: smokeBrowserState.pageActionCandidates,
                  },
                );
              } else {
                page = buildAmazonCartPage(smokeBrowserState.selectedShoppingTitle || 'Selected shopping item');
              }
            } else if (/youtube\.com\/results/i.test(smokeBrowserState.pageUrl)) {
              page = buildYouTubeWatchPage(selectedTitle);
            } else if (/amazon\.com\/s\?/i.test(smokeBrowserState.pageUrl)) {
              if (
                (matchedCandidate?.candidateKind === 'product' &&
                  isTrustedAmazonProductHref(matchedCandidate?.href)) ||
                /\/dp\/|\/gp\/product\//i.test(selector)
              ) {
                smokeBrowserState.selectedShoppingTitle = selectedTitle;
                page = buildAmazonProductPage(
                  selectedTitle,
                  matchedCandidate?.href || `https://www.amazon.com/dp/${getAmazonProductId(selector)}`,
                  matchedCandidate?.priceText || '$24.99',
                );
              } else if (
                matchedCandidate?.candidateKind === 'navigation' ||
                matchedCandidate?.candidateKind === 'filter' ||
                /\/b\/|rh=p_36|bike-accessories/i.test(selector)
              ) {
                page = buildAmazonCategoryPage(selectedTitle);
              }
            } else if (/google\.com\/search/i.test(smokeBrowserState.pageUrl)) {
              page = /example\.com/i.test(smokeBrowserState.pageUrl) || /example/i.test(selectedTitle)
                ? buildExampleTargetPage()
                : writeSmokePage(
                    selectedTitle,
                    'https://example.com/articles/fine-tuning-small-models',
                    [
                      selectedTitle,
                      'Fine tuning small language models requires clear task data.',
                      'People also ask',
                    ].join('\n'),
                  );
            }

            return buildActionResult(page);
          }

          return buildActionResult(
            writeSmokePage(smokeBrowserState.pageTitle, smokeBrowserState.pageUrl, smokeBrowserState.pageText),
          );
        },
      },
    };
  }, {
    snapshotKey: workspaceSnapshotKey,
    datasetFilesKey: workspaceDatasetFilesKey,
    browserRunFilesKey: workspaceBrowserRunFilesKey,
    browserSkillFilesKey: workspaceBrowserSkillFilesKey,
    browserSkillHealthFilesKey: workspaceBrowserSkillHealthFilesKey,
  });
};

const runCreateAndCheckpointScenario = async (page) =>
  page.evaluate(async ({ prompt }) => {
    const { useForgeStore, assistantId, workspaceId, youtubeStepKinds, googleStepKinds } = await (async () => {
      const nowIso = new Date().toISOString();
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');
      const { compileBrowserOperatorTask } = await import('/src/lib/browser-intent.ts');

      const youtubeCompilation = compileBrowserOperatorTask(prompt);
      const googleCompilation = compileBrowserOperatorTask('search google for how to fine tune a small language model');

      useForgeStore.getState().completeOnboarding();
      const assistantId = useForgeStore.getState().createAssistant('Browser Task Run Smoke');
      useForgeStore.getState().updateAssistantIdentity(assistantId, {
        purpose: 'Protect checkpoint and resume for browser task runs.',
      });
      useForgeStore.getState().importWorkspaceSources([
        {
          id: 'browser-task-run-smoke-source',
          displayName: 'browser-task-run-smoke.md',
          kind: 'file',
          category: 'Text document',
          originalPath: 'browser-task-run-smoke.md',
          storedPath: 'C:/tmp/browser-task-run-smoke.md',
          importMode: 'Imported',
          importedAt: nowIso,
          modifiedAt: nowIso,
          sizeBytes: 128,
          itemCount: 1,
          status: 'Ready',
          prepStatus: 'Prepared',
          chunkCount: 1,
          lastPreparedAt: nowIso,
          errorReason: null,
        },
      ]);
      useForgeStore.getState().attachWorkspaceSource(assistantId, 'browser-task-run-smoke-source');
      useForgeStore.getState().runValidation(assistantId);
      useForgeStore.getState().activateAssistant(assistantId);

      return {
        useForgeStore,
        assistantId,
        workspaceId: useForgeStore.getState().workspace.id,
        youtubeStepKinds: youtubeCompilation?.steps.map((step) => step.kind) ?? [],
        googleStepKinds: googleCompilation?.steps.map((step) => step.kind) ?? [],
      };
    })();

    useForgeStore.getState().appendRunMessage(assistantId, prompt);

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) {
          return value;
        }
        await sleep(50);
      }
      throw new Error('browser task run smoke timed out waiting for state transition');
    };

    const firstAction = await waitFor(() => {
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === assistantId);
      const conversation = assistant?.runtime?.conversation ?? [];
      return [...conversation]
        .reverse()
        .find((message) => message.action?.payload?._operatorStepKey === 'navigate');
    }, 4000);

    const initialRun = await waitFor(() => {
      const runs = Object.values(useForgeStore.getState().browserTaskRuns);
      return runs.find((run) => run.assistantId === assistantId && run.prompt === prompt) ?? null;
    }, 4000);

    await useForgeStore.getState().resolveRunAction(assistantId, firstAction.id, true);

    const checkpointedRun = await waitFor(() => {
      const run = useForgeStore.getState().browserTaskRuns[initialRun.id];
      if (!run) {
        return null;
      }
      return run.lastCompletedStepKey === 'navigate' && run.currentStepKey === 'search-query' ? run : null;
    }, 5000);

    return {
      assistantId,
      workspaceId,
      runId: checkpointedRun.id,
      youtubeStepKinds,
      googleStepKinds,
      normalizedGoal: checkpointedRun.normalizedGoal,
      constraints: checkpointedRun.constraints,
      currentSubgoal: checkpointedRun.currentSubgoal,
      currentStepSuccessCriteria:
        checkpointedRun.steps.find((step) => step.key === checkpointedRun.currentStepKey)?.successCriteria ?? null,
      retrievedProjectExamples: checkpointedRun.retrievedProjectExamples,
      initialStepKey: initialRun.currentStepKey,
      checkpointedStepKey: checkpointedRun.currentStepKey,
      completedStepKey: checkpointedRun.lastCompletedStepKey,
      stepStatuses: checkpointedRun.steps.map((step) => ({
        key: step.key,
        kind: step.kind,
        status: step.status,
      })),
      hasPersistedState: Boolean(localStorage.getItem('forge-llm-desktop-mvp')),
    };
  }, { prompt: taskPrompt });

const runReloadAndResumeScenario = async (page, assistantId, runId) =>
  page.evaluate(async ({ targetAssistantId, targetRunId }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) {
          return value;
        }
        await sleep(50);
      }
      throw new Error('browser task run smoke timed out waiting for resume state');
    };

    const runBeforeResume = await waitFor(() => useForgeStore.getState().browserTaskRuns[targetRunId] ?? null, 4000);
    const conversationBefore = useForgeStore
      .getState()
      .assistants.find((item) => item.id === targetAssistantId)?.runtime?.conversation.length ?? 0;
    const hadInMemoryOperatorTaskBeforeResume = Boolean(useForgeStore.getState().browserOperatorTasks[targetRunId]);

    useForgeStore.getState().resumeBrowserTaskRun(targetAssistantId, targetRunId);

    const resumeOutcome = await waitFor(() => {
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
      const conversation = assistant?.runtime?.conversation ?? [];
      const latestAction = [...conversation].reverse().find((message) => message.action);
      if (!latestAction) {
        return null;
      }

      return {
        run: useForgeStore.getState().browserTaskRuns[targetRunId] ?? null,
        latestActionStepKey: latestAction.action?.payload?._operatorStepKey ?? null,
        latestActionType: latestAction.action?.type ?? null,
        latestActionStatus: latestAction.action?.status ?? null,
        conversationAfter: conversation.length,
      };
    }, 4000);

    return {
      runStatusBeforeResume: runBeforeResume.status,
      runCurrentStepBeforeResume: runBeforeResume.currentStepKey,
      hadInMemoryOperatorTaskBeforeResume,
      conversationBefore,
      conversationAfter: resumeOutcome.conversationAfter,
      runStatusAfterResume: resumeOutcome.run?.status ?? null,
      runCurrentStepAfterResume: resumeOutcome.run?.currentStepKey ?? null,
      latestActionStepKey: resumeOutcome.latestActionStepKey,
      latestActionType: resumeOutcome.latestActionType,
      latestActionStatus: resumeOutcome.latestActionStatus,
    };
  }, { targetAssistantId: assistantId, targetRunId: runId });

const runCompleteAfterResumeScenario = async (page, assistantId, runId, snapshotKey, datasetFilesKey) =>
  page.evaluate(async ({ targetAssistantId, targetRunId, targetSnapshotKey, targetDatasetFilesKey }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) {
          return value;
        }
        await sleep(50);
      }
      throw new Error('browser task run smoke timed out waiting for completion state');
    };

    const getLatestRequestedAction = () => {
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
      const conversation = assistant?.runtime?.conversation ?? [];
      return [...conversation].reverse().find(
        (message) =>
          message.action?.payload?._operatorTaskId === targetRunId && message.action?.status === 'Requested',
      );
    };

    const seenMessageIds = new Set();
    while (true) {
      const currentRun = useForgeStore.getState().browserTaskRuns[targetRunId];
      if (currentRun?.status === 'completed') {
        let completedState = null;
        try {
          completedState = await waitFor(() => {
            const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
            const runtimeArtifact =
              assistant?.runtime?.artifacts?.find(
                (artifact) => artifact.kind === 'browser-captured-result' && artifact.runId === targetRunId,
              ) ?? null;
            const rawSnapshot = localStorage.getItem(targetSnapshotKey);
            if (!runtimeArtifact || !rawSnapshot) {
              return null;
            }

            const snapshot = JSON.parse(rawSnapshot);
            const snapshotAssistant =
              snapshot?.assistants?.find?.((item) => item?.id === targetAssistantId) ?? null;
            const snapshotArtifact =
              snapshotAssistant?.runtime?.artifacts?.find?.(
                (artifact) => artifact?.kind === 'browser-captured-result' && artifact?.runId === targetRunId,
              ) ?? null;

            if (!snapshotArtifact) {
              return null;
            }

            return {
              runtimeArtifact,
              snapshotArtifact,
            };
          }, 15000);
        } catch {}

        const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
        const runtimeArtifacts = assistant?.runtime?.artifacts ?? [];
        const runtimeArtifact =
          runtimeArtifacts.find(
            (artifact) => artifact.kind === 'browser-captured-result' && artifact.runId === targetRunId,
          ) ?? null;
        const rawSnapshot = localStorage.getItem(targetSnapshotKey);
        const snapshot = rawSnapshot ? JSON.parse(rawSnapshot) : null;
        const snapshotAssistant =
          snapshot?.assistants?.find?.((item) => item?.id === targetAssistantId) ?? null;
        const snapshotArtifacts = snapshotAssistant?.runtime?.artifacts ?? [];
        const snapshotArtifact =
          snapshotArtifacts.find(
            (artifact) => artifact?.kind === 'browser-captured-result' && artifact?.runId === targetRunId,
          ) ?? null;

        if (currentRun.capturedArtifact?.id) {
          useForgeStore.getState().promoteBrowserArtifactToProjectExample(
            targetAssistantId,
            currentRun.capturedArtifact.id,
          );
          useForgeStore.getState().promoteBrowserArtifactToProjectExample(
            targetAssistantId,
            currentRun.capturedArtifact.id,
          );
        }

        const promotedState = await waitFor(() => {
          const promotedAssistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
          const projectExample =
            promotedAssistant?.projectData?.examples?.find(
              (example) => example.sourceArtifactId === currentRun.capturedArtifact?.id,
            ) ?? null;
          const promotedSnapshotRaw = localStorage.getItem(targetSnapshotKey);
          if (!projectExample || !promotedSnapshotRaw) {
            return null;
          }

          const promotedSnapshot = JSON.parse(promotedSnapshotRaw);
          const promotedSnapshotAssistant =
            promotedSnapshot?.assistants?.find?.((item) => item?.id === targetAssistantId) ?? null;
          const snapshotProjectExample =
            promotedSnapshotAssistant?.projectData?.examples?.find?.(
              (example) => example?.sourceArtifactId === currentRun.capturedArtifact?.id,
            ) ?? null;

          if (!snapshotProjectExample) {
            return null;
          }

          return {
            projectExample,
            snapshotProjectExample,
            duplicateCount:
              promotedAssistant?.projectData?.examples?.filter(
                (example) => example.sourceArtifactId === currentRun.capturedArtifact?.id,
              ).length ?? 0,
          };
        }, 5000);

        if (promotedState.projectExample?.id) {
          useForgeStore.getState().addProjectExampleToDefaultDataset(
            targetAssistantId,
            promotedState.projectExample.id,
          );
          useForgeStore.getState().addProjectExampleToDefaultDataset(
            targetAssistantId,
            promotedState.projectExample.id,
          );
        }

        const datasetState = await waitFor(() => {
          const datasetAssistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
          const dataset =
            datasetAssistant?.projectData?.datasets?.find(
              (item) => item.kind === 'training-example-dataset',
            ) ?? null;
          const datasetItem =
            dataset?.items?.find?.((item) => item.sourceExampleId === promotedState.projectExample?.id) ?? null;
          const datasetSnapshotRaw = localStorage.getItem(targetSnapshotKey);
          if (!dataset || !datasetItem || !datasetSnapshotRaw) {
            return null;
          }

          const datasetSnapshot = JSON.parse(datasetSnapshotRaw);
          const datasetSnapshotAssistant =
            datasetSnapshot?.assistants?.find?.((item) => item?.id === targetAssistantId) ?? null;
          const snapshotDataset =
            datasetSnapshotAssistant?.projectData?.datasets?.find?.(
              (item) => item?.kind === 'training-example-dataset',
            ) ?? null;
          const snapshotDatasetItem =
            snapshotDataset?.items?.find?.((item) => item?.sourceExampleId === promotedState.projectExample?.id) ??
            null;

          if (!snapshotDataset || !snapshotDatasetItem) {
            return null;
          }

          return {
            dataset,
            datasetItem,
            snapshotDataset,
            snapshotDatasetItem,
            duplicateCount:
              dataset?.items?.filter((item) => item.sourceExampleId === promotedState.projectExample?.id).length ?? 0,
          };
        }, 5000);

        await useForgeStore.getState().prepareDefaultDatasetExport(targetAssistantId);
        await useForgeStore.getState().prepareDefaultDatasetExport(targetAssistantId);

        const datasetExportState = await waitFor(() => {
          const datasetExportAssistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
          const datasetExport =
            datasetExportAssistant?.projectData?.datasetExports?.find?.(
              (item) => item?.datasetId === datasetState.dataset?.id,
            ) ?? null;
          const datasetExportSnapshotRaw = localStorage.getItem(targetSnapshotKey);
          const datasetFilesRaw = localStorage.getItem(targetDatasetFilesKey);
          if (!datasetExport || !datasetExportSnapshotRaw || !datasetFilesRaw) {
            return null;
          }

          const datasetExportSnapshot = JSON.parse(datasetExportSnapshotRaw);
          const datasetExportSnapshotAssistant =
            datasetExportSnapshot?.assistants?.find?.((item) => item?.id === targetAssistantId) ?? null;
          const snapshotDatasetExport =
            datasetExportSnapshotAssistant?.projectData?.datasetExports?.find?.(
              (item) => item?.datasetId === datasetState.dataset?.id,
            ) ?? null;
          const datasetFiles = JSON.parse(datasetFilesRaw);
          const exportedFile = datasetFiles?.[datasetExport.exportedPath] ?? null;

          if (!snapshotDatasetExport || !exportedFile) {
            return null;
          }

          return {
            datasetExport,
            snapshotDatasetExport,
            exportedFile,
            duplicateCount:
              datasetExportAssistant?.projectData?.datasetExports?.filter(
                (item) => item.datasetId === datasetState.dataset?.id,
              ).length ?? 0,
          };
        }, 5000);

        return {
          runId: currentRun.id,
          runStatus: currentRun.status,
          currentStepKey: currentRun.currentStepKey,
          lastCompletedStepKey: currentRun.lastCompletedStepKey,
          stepStatuses: currentRun.steps.map((step) => ({
            key: step.key,
            kind: step.kind,
            status: step.status,
            verificationNote: step.verificationNote,
          })),
          capturedArtifact: currentRun.capturedArtifact,
          runtimeArtifact: completedState?.runtimeArtifact ?? runtimeArtifact,
          snapshotArtifact: completedState?.snapshotArtifact ?? snapshotArtifact,
          projectExample: promotedState.projectExample,
          snapshotProjectExample: promotedState.snapshotProjectExample,
          duplicateProjectExampleCount: promotedState.duplicateCount,
          dataset: datasetState.dataset,
          datasetItem: datasetState.datasetItem,
          snapshotDataset: datasetState.snapshotDataset,
          snapshotDatasetItem: datasetState.snapshotDatasetItem,
          duplicateDatasetItemCount: datasetState.duplicateCount,
          datasetExport: datasetExportState.datasetExport,
          snapshotDatasetExport: datasetExportState.snapshotDatasetExport,
          exportedFile: datasetExportState.exportedFile,
          duplicateDatasetExportCount: datasetExportState.duplicateCount,
          runtimeArtifacts,
          snapshotArtifacts,
        };
      }

      const pendingMessage = await waitFor(() => {
        const latest = getLatestRequestedAction();
        return latest && !seenMessageIds.has(latest.id) ? latest : null;
      }, 5000);

      seenMessageIds.add(pendingMessage.id);
      const stepKey = pendingMessage.action?.payload?._operatorStepKey ?? null;
      await useForgeStore.getState().resolveRunAction(targetAssistantId, pendingMessage.id, true);

      await waitFor(() => {
        const run = useForgeStore.getState().browserTaskRuns[targetRunId];
        if (!run) {
          return null;
        }
        if (run.status === 'completed') {
          return run;
        }
        return run.currentStepKey !== stepKey ? run : null;
      }, 5000);
    }
  }, {
    targetAssistantId: assistantId,
    targetRunId: runId,
    targetSnapshotKey: snapshotKey,
    targetDatasetFilesKey: datasetFilesKey,
  });

const runReloadArtifactScenario = async (page) => {
  await page.getByText('Latest artifact').waitFor({ state: 'visible', timeout: 15000 });

  let restartUiReady = true;
  try {
    await page.getByText('Project examples: 1').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('Saved to project examples').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText(/Export file:/).first().waitFor({ state: 'visible', timeout: 15000 });
  } catch {
    restartUiReady = false;
  }

  const saveButton = page.getByRole('button', { name: 'Save as project example' });
  const addToDatasetButton = page.getByRole('button', { name: 'Add to dataset' });
  const prepareDatasetButton = page.getByRole('button', { name: 'Prepare dataset' });
  const saveButtonVisible = await saveButton.isVisible().catch(() => false);
  const hasSavedBadge = await page.getByText('Saved to project examples').isVisible().catch(() => false);
  const hasDatasetBadge = await page.getByText('Added to dataset').isVisible().catch(() => false);
  const hasPreparedDatasetBadge = await page.getByText('Prepared dataset').isVisible().catch(() => false);
  const projectExamplesText = (await page.getByText(/Project examples:/).first().textContent().catch(() => null))?.trim() ?? null;
  const datasetItemsText = (await page.getByText(/Dataset items:/).first().textContent().catch(() => null))?.trim() ?? null;
  const preparedRecordsText = (await page.getByText(/Records:/).first().textContent().catch(() => null))?.trim() ?? null;
  const exportFileText = (await page.getByText(/Export file:/).first().textContent().catch(() => null))?.trim() ?? null;
  restartUiReady =
    restartUiReady &&
    hasSavedBadge &&
    hasDatasetBadge &&
    hasPreparedDatasetBadge &&
    !saveButtonVisible &&
    !(await addToDatasetButton.isVisible().catch(() => false)) &&
    !(await prepareDatasetButton.isVisible().catch(() => false)) &&
    projectExamplesText === 'Project examples: 1' &&
    datasetItemsText === 'Dataset items: 1' &&
    preparedRecordsText === 'Records: 1' &&
    typeof exportFileText === 'string' &&
    exportFileText.startsWith('Export file: .forge/datasets/');

  return {
    restartUiReady,
    pageUrl: page.url(),
    hasSavedBadge,
    hasDatasetBadge,
    hasPreparedDatasetBadge,
    projectExamplesText,
    datasetItemsText,
    preparedRecordsText,
    exportFileText,
    saveButtonVisible,
    addToDatasetButtonVisible: await addToDatasetButton.isVisible().catch(() => false),
    prepareDatasetButtonVisible: await prepareDatasetButton.isVisible().catch(() => false),
  };
};

const runRunCardVisibilityScenario = async (page, assistantId) => {
  const readStoreState = async () =>
    page.evaluate(async ({ targetAssistantId }) => {
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId) ?? null;
      const latestRun =
        Object.values(useForgeStore.getState().browserTaskRuns)
          .filter((run) => run.assistantId === targetAssistantId && run.status !== 'cancelled')
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0] ?? null;

      return {
        latestRunId: latestRun?.id ?? null,
        artifactCount: assistant?.runtime?.artifacts?.length ?? 0,
        projectExampleCount: assistant?.projectData?.examples?.length ?? 0,
        datasetCount: assistant?.projectData?.datasets?.length ?? 0,
        datasetExportCount: assistant?.projectData?.datasetExports?.length ?? 0,
      };
    }, { targetAssistantId: assistantId });

  await page.getByText('Browser task', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await page.getByText('Relevant project examples', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await page.getByText('Latest artifact', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await page.getByText('Dataset export', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });

  const before = await readStoreState();

  await page.getByRole('button', { name: 'Collapse Browser task card' }).click();
  await page.getByText('Step progress').waitFor({ state: 'hidden', timeout: 15000 });
  await page.getByRole('button', { name: 'Expand Browser task card' }).click();
  await page.getByText('Step progress').waitFor({ state: 'visible', timeout: 15000 });

  await page.getByRole('button', { name: 'Hide Browser task card' }).click();
  await page.getByRole('button', { name: 'Hide Latest artifact card' }).click();
  await page.getByRole('button', { name: 'Hide Dataset export card' }).click();
  await page.getByRole('button', { name: 'Hide Relevant project examples card' }).click();

  await page.getByText('Hidden cards').waitFor({ state: 'visible', timeout: 15000 });
  await page.getByRole('button', { name: 'Restore Browser task card' }).waitFor({ state: 'visible', timeout: 15000 });

  const hiddenLabels = await page.getByText('Hidden cards').locator('..').textContent().catch(() => '');
  const afterHide = await readStoreState();

  await page.getByRole('button', { name: 'Restore Browser task card' }).click();
  await page.getByText('Browser task', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await page.getByRole('button', { name: 'Restore all' }).click();
  await page.getByText('Relevant project examples', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await page.getByText('Latest artifact', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await page.getByText('Dataset export', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });

  const afterRestore = await readStoreState();

  return {
    before,
    afterHide,
    afterRestore,
    hiddenLabels,
  };
};

const runRetrievedProjectExampleScenario = async (page, assistantId, prompt) =>
  page.evaluate(async ({ targetAssistantId, targetPrompt }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) {
          return value;
        }
        await sleep(50);
      }
      throw new Error('browser task run smoke timed out waiting for retrieved-example scenario');
    };

    const knownRunIds = new Set(Object.keys(useForgeStore.getState().browserTaskRuns));
    useForgeStore.getState().appendRunMessage(targetAssistantId, targetPrompt);

    const createdRun = await waitFor(() => {
      const runs = Object.values(useForgeStore.getState().browserTaskRuns)
        .filter((run) => run.assistantId === targetAssistantId && !knownRunIds.has(run.id))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      return runs[0] ?? null;
    }, 4000);

    const resolveStep = async (stepKey, expectedNextStepKey) => {
      const actionMessage = await waitFor(() => {
        const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
        const conversation = assistant?.runtime?.conversation ?? [];
        return (
          [...conversation]
            .reverse()
            .find(
              (message) =>
                message.action?.payload?._operatorTaskId === createdRun.id &&
                message.action?.payload?._operatorStepKey === stepKey &&
                message.action?.status === 'Requested',
            ) ?? null
        );
      }, 5000);

      await useForgeStore.getState().resolveRunAction(targetAssistantId, actionMessage.id, true);

      return waitFor(() => {
        const run = useForgeStore.getState().browserTaskRuns[createdRun.id];
        if (!run) {
          return null;
        }
        return run.currentStepKey === expectedNextStepKey ? run : null;
      }, 5000);
    };

    await resolveStep('navigate', 'search-query');
    await resolveStep('search-query', 'extract-results');
    const rankedRun = await resolveStep('extract-results', 'open-result');

    return {
      runId: createdRun.id,
      retrievedProjectExamples: createdRun.retrievedProjectExamples,
      retrievedProjectExamplesAt: createdRun.retrievedProjectExamplesAt,
      selectedResultText: rankedRun.selectedResultText,
      selectedResultReason: rankedRun.selectedResultReason,
      currentStepKey: rankedRun.currentStepKey,
    };
  }, { targetAssistantId: assistantId, targetPrompt: prompt });

const readRetrievedProjectExampleRun = async (page, runId) =>
  page.evaluate(async ({ targetRunId }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const run = useForgeStore.getState().browserTaskRuns[targetRunId] ?? null;
    if (!run) {
      return null;
    }

    return {
      runId: run.id,
      retrievedProjectExamples: run.retrievedProjectExamples,
      retrievedProjectExamplesAt: run.retrievedProjectExamplesAt,
      currentStepKey: run.currentStepKey,
    };
  }, { targetRunId: runId });

const setAmazonNavigateSmokeMode = async (page, mode) =>
  page.evaluate(({ nextMode }) => {
    if (!globalThis.__browserTaskRunSmokeControl) {
      throw new Error('browser task smoke control is not available');
    }

    globalThis.__browserTaskRunSmokeControl.amazonNavigateMode = nextMode;
    if (globalThis.__browserTaskRunSmokeState) {
      globalThis.__browserTaskRunSmokeState.amazonNavigateFailuresRemaining =
        nextMode === 'sign-in-once' ? 1 : 0;
    }
  }, { nextMode: mode });

const setAmazonShoppingSmokeMode = async (page, mode) =>
  page.evaluate(({ nextMode }) => {
    if (!globalThis.__browserTaskRunSmokeControl) {
      throw new Error('browser task smoke control is not available');
    }

    globalThis.__browserTaskRunSmokeControl.amazonShoppingMode = nextMode;
  }, { nextMode: mode });

const setAmazonProductReadSmokeMode = async (page, mode) =>
  page.evaluate(({ nextMode }) => {
    if (!globalThis.__browserTaskRunSmokeControl) {
      throw new Error('browser task smoke control is not available');
    }

    globalThis.__browserTaskRunSmokeControl.amazonProductReadMode = nextMode;
  }, { nextMode: mode });

const setAmazonAddToCartSmokeMode = async (page, mode) =>
  page.evaluate(({ nextMode }) => {
    if (!globalThis.__browserTaskRunSmokeControl) {
      throw new Error('browser task smoke control is not available');
    }

    globalThis.__browserTaskRunSmokeControl.amazonAddToCartMode = nextMode;
  }, { nextMode: mode });

const setAmazonPdpActionSmokeMode = async (page, mode) =>
  page.evaluate(({ nextMode }) => {
    if (!globalThis.__browserTaskRunSmokeControl) {
      throw new Error('browser task smoke control is not available');
    }

    globalThis.__browserTaskRunSmokeControl.amazonPdpActionMode = nextMode;
    if (globalThis.__browserTaskRunSmokeState) {
      globalThis.__browserTaskRunSmokeState.amazonSelectorAssertFailuresRemaining =
        nextMode === 'selector-fail-once' ? 1 : 0;
    }
  }, { nextMode: mode });

const runAmazonNavigateScenario = async (page, assistantId, mode) => {
  await setAmazonNavigateSmokeMode(page, mode);

  try {
    return await page.evaluate(async ({ targetAssistantId, targetPrompt }) => {
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const waitFor = async (predicate, timeoutMs) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const value = predicate();
          if (value) {
            return value;
          }
          await sleep(50);
        }
        throw new Error('browser task run smoke timed out waiting for amazon navigate scenario');
      };

      const getLatestRequestedAction = (runId) => {
        const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
        const conversation = assistant?.runtime?.conversation ?? [];
        return [...conversation].reverse().find(
          (message) =>
            message.action?.payload?._operatorTaskId === runId && message.action?.status === 'Requested',
        );
      };

      const knownRunIds = new Set(Object.keys(useForgeStore.getState().browserTaskRuns));
      useForgeStore.getState().appendRunMessage(targetAssistantId, targetPrompt);

      const createdRun = await waitFor(() => {
        const runs = Object.values(useForgeStore.getState().browserTaskRuns)
          .filter((run) => run.assistantId === targetAssistantId && !knownRunIds.has(run.id))
          .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
        return runs[0] ?? null;
      }, 4000);

      const seenMessageIds = new Set();
      let sawReadBack = false;

      while (true) {
        const currentRun = useForgeStore.getState().browserTaskRuns[createdRun.id];
        if (!currentRun) {
          throw new Error('amazon navigate run disappeared during smoke');
        }

        if (currentRun.status === 'failed' || currentRun.status === 'blocked') {
          return {
            runId: currentRun.id,
            status: currentRun.status,
            currentStepKey: currentRun.currentStepKey,
            lastCompletedStepKey: currentRun.lastCompletedStepKey,
            lastError: currentRun.lastError,
            sawReadBack,
            stepStatuses: currentRun.steps.map((step) => ({
              key: step.key,
              kind: step.kind,
              status: step.status,
              verificationNote: step.verificationNote,
            })),
          };
        }

        if (currentRun.currentStepKey === 'search-query' && currentRun.lastCompletedStepKey === 'navigate') {
          return {
            runId: currentRun.id,
            status: currentRun.status,
            currentStepKey: currentRun.currentStepKey,
            lastCompletedStepKey: currentRun.lastCompletedStepKey,
            lastError: currentRun.lastError,
            sawReadBack,
            stepStatuses: currentRun.steps.map((step) => ({
              key: step.key,
              kind: step.kind,
              status: step.status,
              verificationNote: step.verificationNote,
            })),
          };
        }

        const pendingMessage = await waitFor(() => {
          const latest = getLatestRequestedAction(createdRun.id);
          return latest && !seenMessageIds.has(latest.id) ? latest : null;
        }, 5000);

        seenMessageIds.add(pendingMessage.id);
        if (pendingMessage.action?.type === 'browser-read-page') {
          sawReadBack = true;
        }

        const stepKey = pendingMessage.action?.payload?._operatorStepKey ?? null;
        await useForgeStore.getState().resolveRunAction(targetAssistantId, pendingMessage.id, true);

        await waitFor(() => {
          const nextRun = useForgeStore.getState().browserTaskRuns[createdRun.id];
          if (!nextRun) {
            return null;
          }
          const latest = getLatestRequestedAction(createdRun.id);
          if (
            nextRun.status === 'failed' ||
            nextRun.status === 'blocked' ||
            (nextRun.currentStepKey === 'search-query' && nextRun.lastCompletedStepKey === 'navigate')
          ) {
            return nextRun;
          }
          if (latest && !seenMessageIds.has(latest.id)) {
            return nextRun;
          }
          return nextRun.currentStepKey !== stepKey ? nextRun : null;
        }, 5000);
      }
    }, { targetAssistantId: assistantId, targetPrompt: shoppingTaskPrompt });
  } finally {
    await setAmazonNavigateSmokeMode(page, 'normal');
  }
};

const runAutoCompleteBrowserTaskScenario = async (page, assistantId, prompt) =>
  page.evaluate(async ({ targetAssistantId, targetPrompt }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) {
          return value;
        }
        await sleep(50);
      }
      throw new Error('browser task run smoke timed out waiting for auto-complete scenario');
    };

    const getLatestRequestedAction = (runId) => {
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
      const conversation = assistant?.runtime?.conversation ?? [];
      return [...conversation].reverse().find(
        (message) =>
          message.action?.payload?._operatorTaskId === runId && message.action?.status === 'Requested',
      );
    };

    const summarizeTaskIR = (taskIR) =>
      taskIR
        ? {
            overallStatus: taskIR.overallStatus,
            steps: taskIR.steps.map((step) => ({
              stepKey: step.stepKey,
              effectType: step.effectType,
              commitState: step.commitState,
              verificationState: step.verificationState,
              requiresApproval: step.requiresApproval,
              failureCategory: step.failureCategory,
              actionSpec: step.actionSpec
                ? {
                    actionType: step.actionSpec.actionType,
                    selector: step.actionSpec.selector,
                    url: step.actionSpec.url,
                    targetDomain: step.actionSpec.targetDomain,
                    effectType: step.actionSpec.effectType,
                    source: step.actionSpec.source,
                    intendedOutcome: step.actionSpec.intendedOutcome,
                  }
                : null,
              preconditions: step.preconditions.map((condition) => ({
                kind: condition.kind,
                status: condition.status,
                reason: condition.reason,
              })),
              postconditions: step.postconditions.map((condition) => ({
                kind: condition.kind,
                status: condition.status,
                reason: condition.reason,
              })),
            })),
          }
        : null;

    const summarizeRun = (runId) => {
      const run = useForgeStore.getState().browserTaskRuns[runId] ?? null;
      if (!run) {
        return null;
      }

      return {
        status: run.status,
        currentStepKey: run.currentStepKey,
        lastCompletedStepKey: run.lastCompletedStepKey,
        lastError: run.lastError,
        selectedResultText: run.selectedResultText,
        finalSummary: run.finalSummary,
        stepStatuses: run.steps.map((step) => ({
          key: step.key,
          kind: step.kind,
          status: step.status,
          error: step.error,
        })),
      };
    };

    const knownRunIds = new Set(Object.keys(useForgeStore.getState().browserTaskRuns));
    useForgeStore.getState().appendRunMessage(targetAssistantId, targetPrompt);

    const createdRun = await waitFor(() => {
      const runs = Object.values(useForgeStore.getState().browserTaskRuns)
        .filter((run) => run.assistantId === targetAssistantId && !knownRunIds.has(run.id))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      return runs[0] ?? null;
    }, 4000);

    const seenMessageIds = new Set();

    while (true) {
      const currentRun = useForgeStore.getState().browserTaskRuns[createdRun.id];
      if (!currentRun) {
        throw new Error('browser task run disappeared during smoke');
      }

      if (currentRun.status === 'completed' || currentRun.status === 'blocked' || currentRun.status === 'failed') {
        return {
          runId: currentRun.id,
          status: currentRun.status,
          currentStepKey: currentRun.currentStepKey,
          lastCompletedStepKey: currentRun.lastCompletedStepKey,
          lastError: currentRun.lastError,
          lastObservationUrl: currentRun.lastObservation?.url ?? null,
          lastRecoveryNote: currentRun.lastRecoveryNote,
          finalSummary: currentRun.finalSummary,
          selectedResultText: currentRun.selectedResultText,
          selectedResultReason: currentRun.selectedResultReason,
          selectedResultTarget: currentRun.selectedResultTarget,
          constraints: currentRun.constraints,
          currentSubgoal: currentRun.currentSubgoal,
          stepKinds: currentRun.steps.map((step) => step.kind),
          stepStatuses: currentRun.steps.map((step) => ({
            key: step.key,
            kind: step.kind,
            status: step.status,
            verificationNote: step.verificationNote,
          })),
          pendingApprovalAction: currentRun.pendingApprovalAction,
          failureAttribution: currentRun.failureAttribution,
          outcomeSummary: currentRun.outcomeSummary,
          verifierResults: currentRun.verifierResults,
          evidenceBundlePath: currentRun.evidenceBundlePath,
          skillExecution: currentRun.skillExecution ?? null,
          taskIR: summarizeTaskIR(currentRun.taskIR),
          addToCartClickCount: globalThis.__browserTaskRunSmokeState
            ? globalThis.__browserTaskRunSmokeState.amazonAddToCartClickCount
            : null,
        };
      }

      let pendingMessage;
      try {
        pendingMessage = await waitFor(() => {
          const latest = getLatestRequestedAction(createdRun.id);
          return latest && !seenMessageIds.has(latest.id) ? latest : null;
        }, 5000);
      } catch (error) {
        throw new Error(
          `auto-complete run did not expose a requested action: ${JSON.stringify(summarizeRun(createdRun.id))}`,
        );
      }

      seenMessageIds.add(pendingMessage.id);
      const stepKey = pendingMessage.action?.payload?._operatorStepKey ?? null;
      await useForgeStore.getState().resolveRunAction(targetAssistantId, pendingMessage.id, true);

      try {
        await waitFor(() => {
          const nextRun = useForgeStore.getState().browserTaskRuns[createdRun.id];
          if (!nextRun) {
            return null;
          }
          const latest = getLatestRequestedAction(createdRun.id);
          if (nextRun.status === 'completed' || nextRun.status === 'blocked' || nextRun.status === 'failed') {
            return nextRun;
          }
          if (latest && !seenMessageIds.has(latest.id)) {
            return nextRun;
          }
          return nextRun.currentStepKey !== stepKey ? nextRun : null;
        }, 5000);
      } catch (error) {
        throw new Error(
          `auto-complete run did not advance after ${stepKey}: ${JSON.stringify(summarizeRun(createdRun.id))}`,
        );
      }
    }
  }, { targetAssistantId: assistantId, targetPrompt: prompt });

const compileBrowserSkillFromRun = async (page, assistantId, runId) =>
  page.evaluate(
    async ({ targetAssistantId, targetRunId, targetSnapshotKey, browserSkillFilesKey }) => {
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');
      await useForgeStore.getState().compileBrowserRunToSkill(targetAssistantId, targetRunId);

      const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId) ?? null;
      const run = useForgeStore.getState().browserTaskRuns[targetRunId] ?? null;
      const skill = assistant?.projectData.browserSkills.find((candidate) => candidate.sourceRunIds.includes(targetRunId)) ?? null;
      const rawSnapshot = localStorage.getItem(targetSnapshotKey);
      const snapshot = rawSnapshot ? JSON.parse(rawSnapshot) : null;
      const snapshotAssistant =
        snapshot?.assistants?.find?.((item) => item?.id === targetAssistantId) ??
        snapshot?.assistants?.find?.((item) => item.id === targetAssistantId) ??
        null;
      const rawSkillFiles = localStorage.getItem(browserSkillFilesKey);
      const skillFiles = rawSkillFiles ? JSON.parse(rawSkillFiles) : {};

      return {
        skill: skill
          ? {
              id: skill.id,
              name: skill.name,
              status: skill.status,
              skillKind: skill.skillKind,
              parameterSchema: skill.parameterSchema,
              effectSummary: skill.effectSummary,
              artifactPaths: skill.artifactPaths,
              validation: skill.validation,
              sourceRunIds: skill.sourceRunIds,
            }
          : null,
        runSummary: run
          ? {
              status: run.status,
              outcomeStatus: run.outcomeSummary?.outcomeStatus ?? null,
              hasTaskIR: Boolean(run.taskIR),
              evidenceBundlePath: run.evidenceBundlePath,
              failureAttribution: run.failureAttribution,
              verifierResults: run.verifierResults,
            }
          : null,
        snapshotSkillCount: Array.isArray(snapshotAssistant?.projectData?.browserSkills)
          ? snapshotAssistant.projectData.browserSkills.length
          : 0,
        manifestExists: skill?.artifactPaths?.manifestPath
          ? Object.prototype.hasOwnProperty.call(skillFiles, skill.artifactPaths.manifestPath)
          : false,
        templateExists: skill?.artifactPaths?.templatePath
          ? Object.prototype.hasOwnProperty.call(skillFiles, skill.artifactPaths.templatePath)
          : false,
        contractExists: skill?.artifactPaths?.contractPath
          ? Object.prototype.hasOwnProperty.call(skillFiles, skill.artifactPaths.contractPath)
          : false,
      };
    },
    {
      targetAssistantId: assistantId,
      targetRunId: runId,
      targetSnapshotKey: workspaceSnapshotKey,
      browserSkillFilesKey: workspaceBrowserSkillFilesKey,
    },
  );

const runBrowserSkillHealthCheckScenario = async (page, assistantId, skillId, options = {}) =>
  page.evaluate(
    async ({ targetAssistantId, targetSkillId, targetOptions, targetSnapshotKey, browserSkillHealthFilesKey }) => {
      const { useForgeStore } = await import('/src/app/store/forge-store.ts');
      const report = await useForgeStore.getState().runBrowserSkillHealthCheck(
        targetAssistantId,
        targetSkillId,
        targetOptions,
      );
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId) ?? null;
      const skill = assistant?.projectData.browserSkills.find((candidate) => candidate.id === targetSkillId) ?? null;
      const rawSnapshot = localStorage.getItem(targetSnapshotKey);
      const snapshot = rawSnapshot ? JSON.parse(rawSnapshot) : null;
      const snapshotAssistant =
        snapshot?.assistants?.find?.((item) => item?.id === targetAssistantId) ??
        snapshot?.assistants?.find?.((item) => item.id === targetAssistantId) ??
        null;
      const rawHealthFiles = localStorage.getItem(browserSkillHealthFilesKey);
      const healthFiles = rawHealthFiles ? JSON.parse(rawHealthFiles) : {};

      return {
        report,
        skill: skill
          ? {
              id: skill.id,
              health: skill.health ?? null,
            }
          : null,
        snapshotSkill: snapshotAssistant?.projectData?.browserSkills?.find?.((candidate) => candidate?.id === targetSkillId) ?? null,
        latestExists: report?.reportPaths?.latestPath
          ? Object.prototype.hasOwnProperty.call(healthFiles, report.reportPaths.latestPath)
          : false,
        historyExists: report?.reportPaths?.historyPath
          ? Object.prototype.hasOwnProperty.call(healthFiles, report.reportPaths.historyPath)
          : false,
      };
    },
    {
      targetAssistantId: assistantId,
      targetSkillId: skillId,
      targetOptions: options,
      targetSnapshotKey: workspaceSnapshotKey,
      browserSkillHealthFilesKey: workspaceBrowserSkillHealthFilesKey,
    },
  );

const readStoredBrowserSkillHealthReport = async (page, reportPath) =>
  page.evaluate(
    ({ targetReportPath, browserSkillHealthFilesKey }) => {
      const raw = localStorage.getItem(browserSkillHealthFilesKey);
      const existing = raw ? JSON.parse(raw) : {};
      return Object.prototype.hasOwnProperty.call(existing, targetReportPath) ? existing[targetReportPath] : null;
    },
    {
      targetReportPath: reportPath,
      browserSkillHealthFilesKey: workspaceBrowserSkillHealthFilesKey,
    },
  );

const runShoppingUntilAwaitingApproval = async (page, assistantId, prompt) =>
  page.evaluate(async ({ targetAssistantId, targetPrompt }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) {
          return value;
        }
        await sleep(50);
      }
      throw new Error('browser task run smoke timed out waiting for shopping approval state');
    };

    const getLatestRequestedAction = (runId) => {
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
      const conversation = assistant?.runtime?.conversation ?? [];
      return [...conversation].reverse().find(
        (message) =>
          message.action?.payload?._operatorTaskId === runId && message.action?.status === 'Requested',
      );
    };

    const summarizeTaskIR = (taskIR) =>
      taskIR
        ? {
            overallStatus: taskIR.overallStatus,
            steps: taskIR.steps.map((step) => ({
              stepKey: step.stepKey,
              effectType: step.effectType,
              commitState: step.commitState,
              verificationState: step.verificationState,
              requiresApproval: step.requiresApproval,
              failureCategory: step.failureCategory,
              actionSpec: step.actionSpec
                ? {
                    actionType: step.actionSpec.actionType,
                    selector: step.actionSpec.selector,
                    url: step.actionSpec.url,
                    targetDomain: step.actionSpec.targetDomain,
                    effectType: step.actionSpec.effectType,
                    source: step.actionSpec.source,
                    intendedOutcome: step.actionSpec.intendedOutcome,
                  }
                : null,
              preconditions: step.preconditions.map((condition) => ({
                kind: condition.kind,
                status: condition.status,
                reason: condition.reason,
              })),
              postconditions: step.postconditions.map((condition) => ({
                kind: condition.kind,
                status: condition.status,
                reason: condition.reason,
              })),
            })),
          }
        : null;

    const knownRunIds = new Set(Object.keys(useForgeStore.getState().browserTaskRuns));
    useForgeStore.getState().appendRunMessage(targetAssistantId, targetPrompt);

    const createdRun = await waitFor(() => {
      const runs = Object.values(useForgeStore.getState().browserTaskRuns)
        .filter((run) => run.assistantId === targetAssistantId && !knownRunIds.has(run.id))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      return runs[0] ?? null;
    }, 4000);

    const seenMessageIds = new Set();

    while (true) {
      const currentRun = useForgeStore.getState().browserTaskRuns[createdRun.id];
      if (!currentRun) {
        throw new Error('shopping run disappeared during smoke');
      }

      if (currentRun.status === 'awaiting_approval') {
        const approvalMessage = await waitFor(() => {
          const latest = getLatestRequestedAction(createdRun.id);
          return latest?.action?.payload?._operatorStepKey === 'prepare-side-effect' ? latest : null;
        }, 5000);

        return {
          runId: currentRun.id,
          status: currentRun.status,
          currentStepKey: currentRun.currentStepKey,
          lastCompletedStepKey: currentRun.lastCompletedStepKey,
          lastError: currentRun.lastError,
          lastObservationUrl: currentRun.lastObservation?.url ?? null,
          lastRecoveryNote: currentRun.lastRecoveryNote,
          selectedResultText: currentRun.selectedResultText,
          selectedResultTarget: currentRun.selectedResultTarget,
          pendingActionSummary: currentRun.pendingActionSummary,
          approvalReason: currentRun.approvalReason,
          pendingApprovalAction: currentRun.pendingApprovalAction,
          constraints: currentRun.constraints,
          currentSubgoal: currentRun.currentSubgoal,
          skillExecution: currentRun.skillExecution ?? null,
          stepKinds: currentRun.steps.map((step) => step.kind),
          stepStatuses: currentRun.steps.map((step) => ({
            key: step.key,
            kind: step.kind,
            status: step.status,
          })),
          approvalMessageId: approvalMessage.id,
          approvalActionStatus: approvalMessage.action?.status ?? null,
          approvalActionSelector: approvalMessage.action?.payload?.selector ?? null,
          taskIR: summarizeTaskIR(currentRun.taskIR),
          addToCartClickCount: globalThis.__browserTaskRunSmokeState
            ? globalThis.__browserTaskRunSmokeState.amazonAddToCartClickCount
            : null,
        };
      }

      const pendingMessage = await waitFor(() => {
        const latest = getLatestRequestedAction(createdRun.id);
        return latest && !seenMessageIds.has(latest.id) ? latest : null;
      }, 5000);

      seenMessageIds.add(pendingMessage.id);
      const stepKey = pendingMessage.action?.payload?._operatorStepKey ?? null;
      await useForgeStore.getState().resolveRunAction(targetAssistantId, pendingMessage.id, true);

      await waitFor(() => {
        const nextRun = useForgeStore.getState().browserTaskRuns[createdRun.id];
        if (!nextRun) {
          return null;
        }
        const latest = getLatestRequestedAction(createdRun.id);
        if (nextRun.status === 'awaiting_approval' || nextRun.status === 'blocked' || nextRun.status === 'failed') {
          return nextRun;
        }
        if (latest && !seenMessageIds.has(latest.id)) {
          return nextRun;
        }
        return nextRun.currentStepKey !== stepKey ? nextRun : null;
      }, 5000);
    }
  }, { targetAssistantId: assistantId, targetPrompt: prompt });

const resolveShoppingApproval = async (page, assistantId, runId, approve) =>
  page.evaluate(async ({ targetAssistantId, targetRunId, shouldApprove }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) {
          return value;
        }
        await sleep(50);
      }
      throw new Error('browser task run smoke timed out resolving shopping approval');
    };

    const getLatestRequestedAction = () => {
      const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
      const conversation = assistant?.runtime?.conversation ?? [];
      return [...conversation].reverse().find(
        (message) =>
          message.action?.payload?._operatorTaskId === targetRunId && message.action?.status === 'Requested',
      );
    };

    const summarizeTaskIR = (taskIR) =>
      taskIR
        ? {
            overallStatus: taskIR.overallStatus,
            steps: taskIR.steps.map((step) => ({
              stepKey: step.stepKey,
              effectType: step.effectType,
              commitState: step.commitState,
              verificationState: step.verificationState,
              requiresApproval: step.requiresApproval,
              failureCategory: step.failureCategory,
              actionSpec: step.actionSpec
                ? {
                    actionType: step.actionSpec.actionType,
                    selector: step.actionSpec.selector,
                    url: step.actionSpec.url,
                    targetDomain: step.actionSpec.targetDomain,
                    effectType: step.actionSpec.effectType,
                    source: step.actionSpec.source,
                    intendedOutcome: step.actionSpec.intendedOutcome,
                  }
                : null,
              preconditions: step.preconditions.map((condition) => ({
                kind: condition.kind,
                status: condition.status,
                reason: condition.reason,
              })),
              postconditions: step.postconditions.map((condition) => ({
                kind: condition.kind,
                status: condition.status,
                reason: condition.reason,
              })),
            })),
          }
        : null;

    const seenMessageIds = new Set();
    const approvalMessage = await waitFor(() => {
      const latest = getLatestRequestedAction();
      return latest?.action?.payload?._operatorStepKey === 'prepare-side-effect' ? latest : null;
    }, 5000);

    await useForgeStore.getState().resolveRunAction(targetAssistantId, approvalMessage.id, shouldApprove);
    seenMessageIds.add(approvalMessage.id);

    if (!shouldApprove) {
      const blockedRun = await waitFor(() => {
        const run = useForgeStore.getState().browserTaskRuns[targetRunId];
        return run?.status === 'blocked' ? run : null;
      }, 5000);

      return {
        status: blockedRun.status,
        currentStepKey: blockedRun.currentStepKey,
        lastError: blockedRun.lastError,
        lastObservationUrl: blockedRun.lastObservation?.url ?? null,
        lastObservationText: blockedRun.lastObservation?.text ?? null,
        addToCartClickCount: globalThis.__browserTaskRunSmokeState
          ? globalThis.__browserTaskRunSmokeState.amazonAddToCartClickCount
          : null,
        outcomeSummary: blockedRun.outcomeSummary,
        verifierResults: blockedRun.verifierResults,
        failureAttribution: blockedRun.failureAttribution,
        evidenceBundlePath: blockedRun.evidenceBundlePath,
        skillExecution: blockedRun.skillExecution ?? null,
        taskIR: summarizeTaskIR(blockedRun.taskIR),
        stepStatuses: blockedRun.steps.map((step) => ({
          key: step.key,
          status: step.status,
        })),
      };
    }

    while (true) {
      const currentRun = useForgeStore.getState().browserTaskRuns[targetRunId];
      if (!currentRun) {
        throw new Error('shopping approval run disappeared during smoke');
      }

      if (currentRun.status === 'completed' || currentRun.status === 'blocked' || currentRun.status === 'failed') {
        return {
          status: currentRun.status,
          currentStepKey: currentRun.currentStepKey,
          lastCompletedStepKey: currentRun.lastCompletedStepKey,
          finalSummary: currentRun.finalSummary,
          pendingActionSummary: currentRun.pendingActionSummary,
          lastObservationUrl: currentRun.lastObservation?.url ?? null,
          lastObservationText: currentRun.lastObservation?.text ?? null,
          addToCartClickCount: globalThis.__browserTaskRunSmokeState
            ? globalThis.__browserTaskRunSmokeState.amazonAddToCartClickCount
            : null,
          lastApprovedSideEffectSelector: globalThis.__browserTaskRunSmokeState
            ? globalThis.__browserTaskRunSmokeState.lastApprovedSideEffectSelector
            : null,
          outcomeSummary: currentRun.outcomeSummary,
          verifierResults: currentRun.verifierResults,
          failureAttribution: currentRun.failureAttribution,
          evidenceBundlePath: currentRun.evidenceBundlePath,
          skillExecution: currentRun.skillExecution ?? null,
          taskIR: summarizeTaskIR(currentRun.taskIR),
          stepStatuses: currentRun.steps.map((step) => ({
            key: step.key,
            kind: step.kind,
            status: step.status,
            error: step.error,
            verificationNote: step.verificationNote,
          })),
        };
      }

      const pendingMessage = await waitFor(() => {
        const latest = getLatestRequestedAction();
        return latest && !seenMessageIds.has(latest.id) ? latest : null;
      }, 5000);

      seenMessageIds.add(pendingMessage.id);
      const stepKey = pendingMessage.action?.payload?._operatorStepKey ?? null;
      await useForgeStore.getState().resolveRunAction(targetAssistantId, pendingMessage.id, true);

      await waitFor(() => {
        const nextRun = useForgeStore.getState().browserTaskRuns[targetRunId];
        if (!nextRun) {
          return null;
        }
        const latest = getLatestRequestedAction();
        if (nextRun.status === 'completed' || nextRun.status === 'blocked' || nextRun.status === 'failed') {
          return nextRun;
        }
        if (latest && !seenMessageIds.has(latest.id)) {
          return nextRun;
        }
        return nextRun.currentStepKey !== stepKey ? nextRun : null;
      }, 5000);
    }
  }, { targetAssistantId: assistantId, targetRunId: runId, shouldApprove: approve });

const readStoredBrowserRunEvidence = async (page, evidencePath) =>
  page.evaluate(({ browserRunFilesKey, targetEvidencePath }) => {
    const raw = localStorage.getItem(browserRunFilesKey);
    const stored = raw ? JSON.parse(raw) : {};
    return stored[targetEvidencePath] ?? null;
  }, { browserRunFilesKey: workspaceBrowserRunFilesKey, targetEvidencePath: evidencePath });

const runSyntheticCredentialUseClassificationSmoke = async (page) =>
  page.evaluate(async () => {
    const { classifyBrowserStepEffect } = await import('/src/lib/browser-proof.ts');

    const credentialStep = {
      key: 'prepare-side-effect',
      kind: 'prepare-side-effect',
      label: 'Enter password',
      description: 'Type the password into the sign in form.',
      successCriteria: 'Password entry is staged for approval.',
      maxAttempts: 1,
      fallbackStepKey: null,
      requiresApproval: true,
      approvalReason: 'This would use account credentials in the browser.',
      pendingActionSummary: 'Ready to type the password into the sign in form.',
      verification: null,
      params: {
        actionType: 'browser-click',
        actionPayload: {
          selector: '#signInSubmit',
          fieldName: 'password',
          intent: 'sign in with password',
        },
      },
      status: 'pending',
      attempts: 0,
      startedAt: null,
      completedAt: null,
      verifiedAt: null,
      verificationNote: null,
      updatedAt: new Date().toISOString(),
      error: null,
      output: null,
    };

    const effectType = classifyBrowserStepEffect(credentialStep);
    return {
      effectType,
      requiresApproval: credentialStep.requiresApproval,
      commitManaged: ['RemoteWrite', 'CredentialUse', 'FinancialOrPurchase'].includes(effectType),
    };
  });

const runMissingConstraintScenario = async (page, assistantId, prompt) =>
  page.evaluate(async ({ targetAssistantId, targetPrompt }) => {
    const { useForgeStore } = await import('/src/app/store/forge-store.ts');
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) {
          return value;
        }
        await sleep(50);
      }
      throw new Error('browser task run smoke timed out waiting for missing-constraint block');
    };

    const knownRunIds = new Set(Object.keys(useForgeStore.getState().browserTaskRuns));
    const assistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
    const priorConversationCount = assistant?.runtime?.conversation?.length ?? 0;
    useForgeStore.getState().appendRunMessage(targetAssistantId, targetPrompt);

    const blockedRun = await waitFor(() => {
      const runs = Object.values(useForgeStore.getState().browserTaskRuns)
        .filter((run) => run.assistantId === targetAssistantId && !knownRunIds.has(run.id))
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      const run = runs[0] ?? null;
      return run?.status === 'blocked' ? run : null;
    }, 4000);

    const updatedAssistant = useForgeStore.getState().assistants.find((item) => item.id === targetAssistantId);
    const conversation = updatedAssistant?.runtime?.conversation ?? [];
    const newMessages = conversation.slice(priorConversationCount);
    const hasRequestedAction = newMessages.some((message) => message.action?.status === 'Requested');

    return {
      runId: blockedRun.id,
      status: blockedRun.status,
      currentStepKey: blockedRun.currentStepKey,
      lastError: blockedRun.lastError,
      constraints: blockedRun.constraints,
      hasRequestedAction,
    };
  }, { targetAssistantId: assistantId, targetPrompt: prompt });

const main = async () => {
  const baseEnv = { ...process.env };
  delete baseEnv.ELECTRON_RUN_AS_NODE;

  const vite = spawnManagedNode([viteEntry, '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], baseEnv);
  prefixStream(vite.stdout, 'vite');
  prefixStream(vite.stderr, 'vite');

  let browser = null;

  try {
    await waitForHttp(viteUrl, 30000, 'Vite smoke server');
    const launched = await launchSmokeBrowser();
    browser = launched.browser;
    log(`[browser] using ${launched.channel}`);

    const context = await browser.newContext();
    await injectSmokeBridge(context);

    const page = await context.newPage();
    await page.goto(viteUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    const checkpointResult = await runCreateAndCheckpointScenario(page);
    assert.equal(checkpointResult.hasPersistedState, true);
    await page.goto(`${viteUrl}/#/run`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    await page.getByText('Step progress').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('Success criteria').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText(/Constraints:/).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.getByText('Current step: Open YouTube search results').waitFor({
      state: 'visible',
      timeout: 15000,
    });
    log('PASS browser-task-run-checkpoint');

    await page.close();

    const reloadPage = await context.newPage();
    await reloadPage.goto(viteUrl, { waitUntil: 'domcontentloaded' });
    await reloadPage.waitForTimeout(500);

    const resumeResult = await runReloadAndResumeScenario(
      reloadPage,
      checkpointResult.assistantId,
      checkpointResult.runId,
    );
    assert.deepEqual(checkpointResult.youtubeStepKinds, [
      'navigate',
      'search-query',
      'extract-results',
      'rank-results',
      'select-result',
      'open-result',
      'verify-result',
      'capture-structured-output',
    ]);
    assert.deepEqual(checkpointResult.googleStepKinds, ['search-query']);
    assert.equal(
      checkpointResult.normalizedGoal,
      'Find and open a strong YouTube video for "training AI models"',
    );
    assert.deepEqual(checkpointResult.constraints, [
      'Use YouTube search results.',
      'Verify watch-page cues before completion.',
    ]);
    assert.equal(checkpointResult.currentSubgoal, 'Open YouTube search results');
    assert.equal(
      checkpointResult.currentStepSuccessCriteria,
      'The browser is on the requested YouTube results page.',
    );
    assert.equal(resumeResult.hadInMemoryOperatorTaskBeforeResume, false);
    assert.equal(checkpointResult.initialStepKey, 'navigate');
    assert.equal(checkpointResult.completedStepKey, 'navigate');
    assert.equal(checkpointResult.checkpointedStepKey, 'search-query');
    assert.equal(checkpointResult.retrievedProjectExamples.length, 0);
    assert.equal(
      checkpointResult.stepStatuses.find((step) => step.key === 'navigate')?.status,
      'completed',
    );
    assert.equal(
      checkpointResult.stepStatuses.find((step) => step.key === 'search-query')?.kind,
      'search-query',
    );
    assert.equal(resumeResult.runCurrentStepBeforeResume, 'search-query');
    assert.equal(resumeResult.latestActionStepKey, 'search-query');
    assert.equal(resumeResult.latestActionType, 'browser-go-to-url');
    assert.equal(resumeResult.latestActionStatus, 'Requested');
    assert.equal(resumeResult.runCurrentStepAfterResume, 'search-query');
    assert.ok(
      resumeResult.conversationAfter > resumeResult.conversationBefore,
      'resume should append a fresh action message',
    );
    log('PASS browser-task-run-resume');

    const completionResult = await runCompleteAfterResumeScenario(
      reloadPage,
      checkpointResult.assistantId,
      checkpointResult.runId,
      workspaceSnapshotKey,
      workspaceDatasetFilesKey,
    );
    assert.equal(completionResult.runStatus, 'completed');
    assert.equal(completionResult.currentStepKey, null);
    assert.equal(completionResult.lastCompletedStepKey, 'capture-structured-output');
    assert.equal(
      completionResult.stepStatuses.find((step) => step.key === 'rank-results')?.status,
      'completed',
    );
    assert.equal(
      completionResult.stepStatuses.find((step) => step.key === 'select-result')?.status,
      'completed',
    );
    assert.equal(
      completionResult.stepStatuses.find((step) => step.key === 'verify-result')?.status,
      'completed',
    );
    assert.equal(
      completionResult.stepStatuses.find((step) => step.key === 'capture-structured-output')?.status,
      'completed',
    );
    assert.ok(
      typeof completionResult.stepStatuses.find((step) => step.key === 'verify-result')?.verificationNote === 'string',
      'verify-result step should record a verification note',
    );
    assert.equal(completionResult.capturedArtifact?.kind, 'browser-captured-result');
    assert.equal(completionResult.capturedArtifact?.runId, checkpointResult.runId);
    assert.ok(
      typeof completionResult.capturedArtifact?.selectedTitle === 'string' &&
        completionResult.capturedArtifact.selectedTitle.includes('Training AI Models Tutorial') &&
        completionResult.capturedArtifact.selectedTitle.length > 0,
      'captured artifact should include a selected title',
    );
    assert.equal(
      completionResult.capturedArtifact?.selectedUrl,
      'https://www.youtube.com/watch?v=smoke123',
    );
    assert.ok(
      completionResult.runtimeArtifact,
      `expected runtime artifact, found ${JSON.stringify(completionResult.runtimeArtifacts)}`,
    );
    assert.equal(completionResult.runtimeArtifact?.kind, 'browser-captured-result');
    assert.equal(completionResult.runtimeArtifact?.assistantId, checkpointResult.assistantId);
    assert.equal(completionResult.runtimeArtifact?.workspaceId, checkpointResult.workspaceId);
    assert.equal(completionResult.runtimeArtifact?.runId, checkpointResult.runId);
    assert.ok(
      completionResult.snapshotArtifact,
      `expected snapshot artifact, found ${JSON.stringify(completionResult.snapshotArtifacts)}`,
    );
    assert.equal(completionResult.snapshotArtifact?.kind, 'browser-captured-result');
    assert.equal(completionResult.snapshotArtifact?.workspaceId, checkpointResult.workspaceId);
    assert.equal(completionResult.snapshotArtifact?.runId, checkpointResult.runId);
    assert.equal(completionResult.snapshotArtifact?.selectedUrl, 'https://www.youtube.com/watch?v=smoke123');
    assert.equal(completionResult.projectExample?.kind, 'browser-captured-example');
    assert.equal(completionResult.projectExample?.sourceArtifactId, completionResult.capturedArtifact?.id);
    assert.equal(completionResult.projectExample?.sourceRunId, checkpointResult.runId);
    assert.equal(completionResult.projectExample?.assistantId, checkpointResult.assistantId);
    assert.equal(completionResult.projectExample?.workspaceId, checkpointResult.workspaceId);
    assert.equal(completionResult.projectExample?.sourceUrl, 'https://www.youtube.com/watch?v=smoke123');
    assert.equal(completionResult.snapshotProjectExample?.kind, 'browser-captured-example');
    assert.equal(completionResult.snapshotProjectExample?.sourceArtifactId, completionResult.capturedArtifact?.id);
    assert.equal(completionResult.duplicateProjectExampleCount, 1);
    assert.equal(completionResult.dataset?.kind, 'training-example-dataset');
    assert.equal(completionResult.dataset?.name, 'Training examples');
    assert.equal(completionResult.dataset?.itemCount, 1);
    assert.equal(completionResult.datasetItem?.datasetId, completionResult.dataset?.id);
    assert.equal(completionResult.datasetItem?.sourceExampleId, completionResult.projectExample?.id);
    assert.equal(completionResult.datasetItem?.sourceArtifactId, completionResult.capturedArtifact?.id);
    assert.equal(completionResult.datasetItem?.sourceUrl, 'https://www.youtube.com/watch?v=smoke123');
    assert.equal(completionResult.snapshotDataset?.kind, 'training-example-dataset');
    assert.equal(completionResult.snapshotDataset?.itemCount, 1);
    assert.equal(completionResult.snapshotDatasetItem?.sourceExampleId, completionResult.projectExample?.id);
    assert.equal(completionResult.duplicateDatasetItemCount, 1);
    assert.equal(completionResult.datasetExport?.kind, 'training-prepared-dataset-export');
    assert.equal(completionResult.datasetExport?.datasetId, completionResult.dataset?.id);
    assert.equal(completionResult.datasetExport?.recordCount, 1);
    assert.equal(completionResult.datasetExport?.sourceItemCount, 1);
    assert.equal(
      completionResult.datasetExport?.exportedPath,
      `.forge/datasets/${completionResult.dataset?.id}.json`,
    );
    assert.equal(completionResult.snapshotDatasetExport?.kind, 'training-prepared-dataset-export');
    assert.equal(completionResult.snapshotDatasetExport?.datasetId, completionResult.dataset?.id);
    assert.equal(completionResult.duplicateDatasetExportCount, 1);
    assert.equal(completionResult.exportedFile?.schemaVersion, 'v1');
    assert.equal(completionResult.exportedFile?.datasetId, completionResult.dataset?.id);
    assert.equal(completionResult.exportedFile?.datasetName, 'Training examples');
    assert.equal(completionResult.exportedFile?.recordCount, 1);
    assert.equal(completionResult.exportedFile?.sourceItemCount, 1);
    assert.equal(Array.isArray(completionResult.exportedFile?.records), true);
    assert.equal(completionResult.exportedFile?.records?.length, 1);
    assert.equal(
      completionResult.exportedFile?.records?.[0]?.sourceDatasetItemId,
      completionResult.datasetItem?.id,
    );
    assert.equal(
      completionResult.exportedFile?.records?.[0]?.sourceExampleId,
      completionResult.projectExample?.id,
    );
    assert.equal(
      completionResult.exportedFile?.records?.[0]?.sourceUrl,
      'https://www.youtube.com/watch?v=smoke123',
    );
    log('PASS browser-task-run-capture');

    const wroteStalePersistedState = await reloadPage.evaluate(({ targetAssistantId }) => {
      const raw = localStorage.getItem('forge-llm-desktop-mvp');
      if (!raw) {
        return false;
      }

      const persisted = JSON.parse(raw);
      if (!persisted || typeof persisted !== 'object' || !persisted.state) {
        return false;
      }

      persisted.state.assistants = Array.isArray(persisted.state.assistants)
        ? persisted.state.assistants.map((assistant) =>
            assistant?.id === targetAssistantId
              ? {
                  ...assistant,
                  projectData: {
                    examples: [],
                    datasets: [],
                    datasetExports: [],
                  },
                }
              : assistant,
          )
        : [];

      localStorage.setItem('forge-llm-desktop-mvp', JSON.stringify(persisted));
      return true;
    }, { targetAssistantId: checkpointResult.assistantId });
    assert.equal(wroteStalePersistedState, true);
    await reloadPage.close();

    const artifactPage = await context.newPage();
    await artifactPage.goto(`${viteUrl}/#/run`, { waitUntil: 'domcontentloaded' });
    await artifactPage.waitForTimeout(500);

    const reloadedArtifact = await runReloadArtifactScenario(artifactPage);
    assert.equal(
      reloadedArtifact.restartUiReady,
      true,
      `expected restart UI to restore promoted artifact state, found ${JSON.stringify(reloadedArtifact)}`,
    );
    assert.equal(reloadedArtifact.pageUrl.endsWith('/#/run'), true);
    assert.equal(reloadedArtifact.hasSavedBadge, true);
    assert.equal(reloadedArtifact.hasDatasetBadge, true);
    assert.equal(reloadedArtifact.hasPreparedDatasetBadge, true);
    assert.equal(reloadedArtifact.projectExamplesText, 'Project examples: 1');
    assert.equal(reloadedArtifact.datasetItemsText, 'Dataset items: 1');
    assert.equal(reloadedArtifact.preparedRecordsText, 'Records: 1');
    assert.equal(
      reloadedArtifact.exportFileText,
      `Export file: .forge/datasets/${completionResult.dataset?.id}.json`,
    );
    assert.equal(reloadedArtifact.saveButtonVisible, false);
    assert.equal(reloadedArtifact.addToDatasetButtonVisible, false);
    assert.equal(reloadedArtifact.prepareDatasetButtonVisible, false);
    const reloadedDatasetFile = await artifactPage.evaluate(({ datasetFilesKey, expectedPath }) => {
      const raw = localStorage.getItem(datasetFilesKey);
      if (!raw) {
        return null;
      }
      const files = JSON.parse(raw);
      return files?.[expectedPath] ?? null;
    }, {
      datasetFilesKey: workspaceDatasetFilesKey,
      expectedPath: `.forge/datasets/${completionResult.dataset?.id}.json`,
    });
    assert.ok(reloadedDatasetFile, 'expected exported dataset file to persist after reload');
    assert.equal(reloadedDatasetFile?.recordCount, 1);
    log('PASS browser-task-run-artifact-persisted');

    const retrievedExampleResult = await runRetrievedProjectExampleScenario(
      artifactPage,
      checkpointResult.assistantId,
      taskPrompt,
    );
    assert.ok(
      Array.isArray(retrievedExampleResult.retrievedProjectExamples) &&
        retrievedExampleResult.retrievedProjectExamples.length > 0,
      'expected saved project examples to be retrieved for a related browser prompt',
    );
    assert.equal(
      retrievedExampleResult.retrievedProjectExamples.some(
        (link) => link.exampleId === completionResult.projectExample?.id,
      ),
      true,
    );
    assert.ok(typeof retrievedExampleResult.retrievedProjectExamplesAt === 'string');
    assert.equal(retrievedExampleResult.currentStepKey, 'open-result');
    assert.equal(
      String(retrievedExampleResult.selectedResultReason || '').includes('matched saved project example'),
      true,
      `expected selection reason to include saved example boost, found ${retrievedExampleResult.selectedResultReason}`,
    );
    await artifactPage.getByText('Relevant project examples').waitFor({ state: 'visible', timeout: 15000 });
    await artifactPage.getByText('Training AI Models Tutorial for Beginners').first().waitFor({
      state: 'visible',
      timeout: 15000,
    });
    log('PASS browser-task-run-example-retrieval');

    await artifactPage.reload({ waitUntil: 'domcontentloaded' });
    await artifactPage.waitForTimeout(500);
    const reloadedRetrievedExampleRun = await readRetrievedProjectExampleRun(
      artifactPage,
      retrievedExampleResult.runId,
    );
    assert.ok(reloadedRetrievedExampleRun, 'expected retrieved-example run to persist after reload');
    assert.equal(
      reloadedRetrievedExampleRun?.retrievedProjectExamples.some(
        (link) => link.exampleId === completionResult.projectExample?.id,
      ),
      true,
    );
    assert.equal(reloadedRetrievedExampleRun?.retrievedProjectExamplesAt, retrievedExampleResult.retrievedProjectExamplesAt);
    await artifactPage.getByText('Relevant project examples').waitFor({ state: 'visible', timeout: 15000 });
    log('PASS browser-task-run-example-linkage-persisted');

    const compiledSearchSkill = await compileBrowserSkillFromRun(
      artifactPage,
      checkpointResult.assistantId,
      completionResult.runId,
    );
    assert.ok(
      compiledSearchSkill.skill,
      `expected a verified open-result run to compile into a browser skill, found ${JSON.stringify(compiledSearchSkill.runSummary)}`,
    );
    assert.equal(compiledSearchSkill.skill?.skillKind, 'search_open_result');
    assert.equal(compiledSearchSkill.manifestExists, true);
    assert.equal(compiledSearchSkill.templateExists, true);
    assert.equal(compiledSearchSkill.contractExists, true);
    assert.ok(
      compiledSearchSkill.snapshotSkillCount >= 1,
      `expected compiled skill metadata to persist into the workspace snapshot, found ${compiledSearchSkill.snapshotSkillCount}`,
    );
    log('PASS browser-skill-compile-search-open');

    const compiledSearchRun = await runAutoCompleteBrowserTaskScenario(
      artifactPage,
      checkpointResult.assistantId,
      taskPrompt,
    );
    assert.equal(compiledSearchRun.status, 'completed');
    assert.equal(compiledSearchRun.skillExecution?.mode, 'compiled_skill');
    assert.equal(compiledSearchRun.skillExecution?.skillId, compiledSearchSkill.skill?.id ?? null);
    assert.ok(
      Object.keys(compiledSearchRun.skillExecution?.parameterBindings ?? {}).length > 0,
      'expected compiled skill execution to record bound parameters',
    );
    log('PASS browser-skill-execution-search-open');

    const healthySearchSkillHealth = await runBrowserSkillHealthCheckScenario(
      artifactPage,
      checkpointResult.assistantId,
      compiledSearchSkill.skill.id,
      { trialCount: 3, checkMode: 'manual' },
    );
    assert.ok(healthySearchSkillHealth.report, 'expected a persisted health report for compiled search skill');
    assert.equal(healthySearchSkillHealth.report?.status, 'healthy');
    assert.equal(healthySearchSkillHealth.report?.passCount, 3);
    assert.equal(healthySearchSkillHealth.report?.trialCount, 3);
    assert.equal(healthySearchSkillHealth.latestExists, true);
    assert.equal(healthySearchSkillHealth.historyExists, true);
    assert.equal(healthySearchSkillHealth.skill?.health?.effectiveStatus, 'healthy');
    assert.equal(healthySearchSkillHealth.snapshotSkill?.health?.effectiveStatus, 'healthy');
    const storedHealthySearchReport = await readStoredBrowserSkillHealthReport(
      artifactPage,
      healthySearchSkillHealth.report.reportPaths.latestPath,
    );
    assert.equal(storedHealthySearchReport?.status, 'healthy');
    const postHealthCompiledSearchRun = await runAutoCompleteBrowserTaskScenario(
      artifactPage,
      checkpointResult.assistantId,
      taskPrompt,
    );
    assert.equal(postHealthCompiledSearchRun.status, 'completed');
    assert.equal(postHealthCompiledSearchRun.skillExecution?.mode, 'compiled_skill');
    assert.equal(postHealthCompiledSearchRun.skillExecution?.skillId, compiledSearchSkill.skill?.id ?? null);
    assert.equal(postHealthCompiledSearchRun.skillExecution?.healthStatus, 'healthy');
    log('PASS browser-skill-health-healthy');

    const compiledSkillFallbackRun = await runAutoCompleteBrowserTaskScenario(
      artifactPage,
      checkpointResult.assistantId,
      infoTaskPrompt,
    );
    assert.equal(compiledSkillFallbackRun.status, 'completed');
    assert.equal(compiledSkillFallbackRun.skillExecution?.mode, 'normal_runtime');
    assert.equal(compiledSkillFallbackRun.skillExecution?.fallbackReason, 'no_matching_skill');
    log('PASS browser-skill-fallback-normal-runtime');

    await runRetrievedProjectExampleScenario(
      artifactPage,
      checkpointResult.assistantId,
      taskPrompt,
    );

    const runCardVisibility = await runRunCardVisibilityScenario(
      artifactPage,
      checkpointResult.assistantId,
    );
    assert.deepEqual(runCardVisibility.afterHide, runCardVisibility.before);
    assert.deepEqual(runCardVisibility.afterRestore, runCardVisibility.before);
    assert.ok(
      /Hidden cards/i.test(String(runCardVisibility.hiddenLabels || '')),
      `expected hidden card strip, found ${runCardVisibility.hiddenLabels}`,
    );
    log('PASS browser-task-run-card-visibility');

    const amazonNavigateSuccess = await runAmazonNavigateScenario(
      artifactPage,
      checkpointResult.assistantId,
      'normal',
    );
    assert.notEqual(
      amazonNavigateSuccess.status,
      'failed',
      `expected amazon navigate to succeed, found ${JSON.stringify(amazonNavigateSuccess)}`,
    );
    assert.equal(amazonNavigateSuccess.lastCompletedStepKey, 'navigate');
    assert.equal(amazonNavigateSuccess.currentStepKey, 'search-query');
    assert.equal(
      amazonNavigateSuccess.stepStatuses.find((step) => step.key === 'navigate')?.status,
      'completed',
    );
    assert.equal(amazonNavigateSuccess.sawReadBack, false);
    log('PASS browser-task-run-amazon-navigate');

    const amazonNavigateRecheck = await runAmazonNavigateScenario(
      artifactPage,
      checkpointResult.assistantId,
      'stale',
    );
    assert.notEqual(
      amazonNavigateRecheck.status,
      'failed',
      `expected amazon navigate recheck to recover, found ${JSON.stringify(amazonNavigateRecheck)}`,
    );
    assert.equal(amazonNavigateRecheck.lastCompletedStepKey, 'navigate');
    assert.equal(amazonNavigateRecheck.currentStepKey, 'search-query');
    assert.equal(amazonNavigateRecheck.sawReadBack, true);
    assert.equal(
      amazonNavigateRecheck.stepStatuses.find((step) => step.key === 'navigate')?.status,
      'completed',
    );
    log('PASS browser-task-run-amazon-navigate-recheck');

    const amazonNavigateWrongDomain = await runAmazonNavigateScenario(
      artifactPage,
      checkpointResult.assistantId,
      'wrong-domain',
    );
    assert.equal(amazonNavigateWrongDomain.status, 'failed');
    assert.equal(amazonNavigateWrongDomain.currentStepKey, 'navigate');
    assert.equal(amazonNavigateWrongDomain.sawReadBack, true);
    assert.equal(
      amazonNavigateWrongDomain.stepStatuses.find((step) => step.key === 'navigate')?.status,
      'failed',
    );
    assert.ok(
      /amazon\.com/i.test(String(amazonNavigateWrongDomain.lastError || '')),
      `expected wrong-domain failure to mention amazon.com, found ${amazonNavigateWrongDomain.lastError}`,
    );
    log('PASS browser-task-run-amazon-wrong-domain');

    const shoppingAwaitingApproval = await runShoppingUntilAwaitingApproval(
      artifactPage,
      checkpointResult.assistantId,
      shoppingTaskPrompt,
    );
    assert.equal(shoppingAwaitingApproval.status, 'awaiting_approval');
    assert.equal(shoppingAwaitingApproval.currentStepKey, 'prepare-side-effect');
    assert.ok(
      Array.isArray(shoppingAwaitingApproval.stepKinds) &&
        shoppingAwaitingApproval.stepKinds.includes('compare-options') &&
        shoppingAwaitingApproval.stepKinds.includes('prepare-side-effect'),
      `expected shopping plan to include compare and approval steps, found ${JSON.stringify(shoppingAwaitingApproval.stepKinds)}`,
    );
    assert.equal(
      shoppingAwaitingApproval.selectedResultText,
      'Tektro E10.11 organic brake pads pair',
    );
    assert.ok(
      !['Sponsored', 'Best Seller', 'Overall Pick', 'Add to cart', 'More Buying Choices'].includes(
        String(shoppingAwaitingApproval.selectedResultText || ''),
      ),
      `expected selected shopping result to avoid badge/action junk, found ${shoppingAwaitingApproval.selectedResultText}`,
    );
    assert.equal(shoppingAwaitingApproval.selectedResultTarget?.candidateKind, 'product');
    assert.ok(
      /\/dp\/SMOKE123/i.test(String(shoppingAwaitingApproval.selectedResultTarget?.selector || '')),
      `expected shopping target selector to stay product-specific, found ${shoppingAwaitingApproval.selectedResultTarget?.selector}`,
    );
    assert.ok(
      /\/dp\/SMOKE123/i.test(String(shoppingAwaitingApproval.selectedResultTarget?.href || '')),
      `expected shopping target href to stay product-specific, found ${shoppingAwaitingApproval.selectedResultTarget?.href}`,
    );
    assert.ok(
      !/void\s*\(\s*0\s*\)|javascript:|href="#"/i.test(
        `${shoppingAwaitingApproval.selectedResultTarget?.selector || ''} ${shoppingAwaitingApproval.selectedResultTarget?.href || ''}`,
      ),
      `expected shopping target to avoid junk hrefs/selectors, found ${shoppingAwaitingApproval.selectedResultTarget?.selector} / ${shoppingAwaitingApproval.selectedResultTarget?.href}`,
    );
    assert.equal(shoppingAwaitingApproval.lastCompletedStepKey, 'verify-result');
    assert.equal(
      shoppingAwaitingApproval.stepStatuses.find((step) => step.key === 'verify-result')?.status,
      'completed',
    );
    assert.equal(
      shoppingAwaitingApproval.lastObservationUrl,
      'https://www.amazon.com/dp/SMOKE123',
    );
    assert.equal(
      shoppingAwaitingApproval.pendingActionSummary,
      'Ready to continue with the selected shopping item and enter the purchase flow.',
    );
    assert.equal(
      shoppingAwaitingApproval.approvalReason,
      'This would change the shopping session state and prepare a purchase flow.',
    );
    assert.equal(shoppingAwaitingApproval.approvalActionStatus, 'Requested');
    assert.equal(shoppingAwaitingApproval.approvalActionSelector, '#add-to-cart-button');
    assert.equal(shoppingAwaitingApproval.pendingApprovalAction?.actionType, 'browser-click');
    assert.equal(shoppingAwaitingApproval.pendingApprovalAction?.selector, '#add-to-cart-button');
    assert.equal(shoppingAwaitingApproval.pendingApprovalAction?.effectType, 'FinancialOrPurchase');
    assert.match(
      String(shoppingAwaitingApproval.pendingApprovalAction?.actionSpecSummary || ''),
      /browser-click -> #add-to-cart-button/i,
    );
    assert.equal(shoppingAwaitingApproval.pendingApprovalAction?.resolvedProductAction?.kind, 'add_to_cart');
    assert.equal(shoppingAwaitingApproval.pendingApprovalAction?.resolvedProductAction?.buyBoxRegion, 'primary');
    assert.equal(shoppingAwaitingApproval.pendingApprovalAction?.validationPassed, true);
    assert.equal(shoppingAwaitingApproval.addToCartClickCount, 0);
    assert.equal(shoppingAwaitingApproval.taskIR?.overallStatus, 'awaiting_commit');
    const shoppingPrepareStepIR = getTaskIRStep(shoppingAwaitingApproval.taskIR, 'prepare-side-effect');
    assert.ok(shoppingPrepareStepIR, 'expected prepare-side-effect TaskIR step during awaiting approval');
    assert.equal(shoppingPrepareStepIR?.effectType, 'FinancialOrPurchase');
    assert.equal(shoppingPrepareStepIR?.commitState, 'awaiting_approval');
    assert.equal(shoppingPrepareStepIR?.verificationState, 'pending');
    assert.equal(shoppingPrepareStepIR?.requiresApproval, true);
    assert.equal(shoppingPrepareStepIR?.actionSpec?.actionType, 'browser-click');
    assert.equal(shoppingPrepareStepIR?.actionSpec?.selector, '#add-to-cart-button');
    assert.ok(
      Array.isArray(shoppingPrepareStepIR?.preconditions) && shoppingPrepareStepIR.preconditions.length > 0,
      'expected commit-managed shopping step to carry preconditions',
    );
    assert.ok(
      Array.isArray(shoppingPrepareStepIR?.postconditions) && shoppingPrepareStepIR.postconditions.length > 0,
      'expected commit-managed shopping step to carry postconditions',
    );
    assert.deepEqual(shoppingAwaitingApproval.constraints, [
      'Keep the price under $40.',
      'Use the visible shopping results only.',
    ]);
    await artifactPage.getByText('Approval required').waitFor({ state: 'visible', timeout: 15000 });
    await artifactPage.getByText('Step progress').waitFor({ state: 'visible', timeout: 15000 });
    await artifactPage.getByText(
      'Ready to continue with the selected shopping item and enter the purchase flow.',
      { exact: true },
    ).waitFor({
      state: 'visible',
      timeout: 15000,
    });
    await artifactPage.getByText('Action: Click selector in browser').waitFor({
      state: 'visible',
      timeout: 15000,
    });
    await artifactPage.getByText('Target selector: #add-to-cart-button').waitFor({
      state: 'visible',
      timeout: 15000,
    });
    const approvalPanel = artifactPage
      .locator('div')
      .filter({ hasText: 'Action: Click selector in browser' })
      .filter({ hasText: 'Target selector: #add-to-cart-button' })
      .last();
    await approvalPanel.getByRole('button', { name: 'Approve' }).waitFor({
      state: 'visible',
      timeout: 15000,
    });
    await approvalPanel.getByRole('button', { name: 'Deny' }).waitFor({
      state: 'visible',
      timeout: 15000,
    });
    log('PASS browser-task-run-awaiting-approval');

    await setAmazonProductReadSmokeMode(artifactPage, 'loading-once');
    try {
      const shoppingReadRetry = await runShoppingUntilAwaitingApproval(
        artifactPage,
        checkpointResult.assistantId,
        shoppingTaskPrompt,
      );
      assert.equal(shoppingReadRetry.status, 'awaiting_approval');
      assert.equal(shoppingReadRetry.currentStepKey, 'prepare-side-effect');
      assert.ok(
        /re-reading the page once/i.test(String(shoppingReadRetry.lastRecoveryNote || '')),
        `expected bounded read retry note, found ${shoppingReadRetry.lastRecoveryNote}`,
      );
      assert.equal(
        shoppingReadRetry.stepStatuses.find((step) => step.key === 'verify-result')?.status,
        'completed',
      );
      log('PASS browser-task-run-product-read-retry');
    } finally {
      await setAmazonProductReadSmokeMode(artifactPage, 'normal');
    }

    await setAmazonPdpActionSmokeMode(artifactPage, 'standard');
    try {
      const toothpasteAwaitingApproval = await runShoppingUntilAwaitingApproval(
        artifactPage,
        checkpointResult.assistantId,
        toothpasteTaskPrompt,
      );
      assert.equal(toothpasteAwaitingApproval.status, 'awaiting_approval');
      assert.match(String(toothpasteAwaitingApproval.selectedResultText || ''), /toothpaste/i);
      assert.equal(toothpasteAwaitingApproval.pendingApprovalAction?.selector, '#add-to-cart-button');
      assert.equal(toothpasteAwaitingApproval.pendingApprovalAction?.resolvedProductAction?.buyBoxRegion, 'primary');
      const toothpasteApprovedRun = await resolveShoppingApproval(
        artifactPage,
        checkpointResult.assistantId,
        toothpasteAwaitingApproval.runId,
        true,
      );
      assert.equal(toothpasteApprovedRun.status, 'completed');
      assert.equal(toothpasteApprovedRun.lastApprovedSideEffectSelector, '#add-to-cart-button');
      log('PASS browser-task-run-toothpaste-buybox');
    } finally {
      await setAmazonPdpActionSmokeMode(artifactPage, 'standard');
    }

    await setAmazonPdpActionSmokeMode(artifactPage, 'button-no-href');
    try {
      const noHrefBrakePadAwaitingApproval = await runShoppingUntilAwaitingApproval(
        artifactPage,
        checkpointResult.assistantId,
        shoppingTaskPrompt,
      );
      assert.equal(noHrefBrakePadAwaitingApproval.status, 'awaiting_approval');
      assert.equal(noHrefBrakePadAwaitingApproval.currentStepKey, 'prepare-side-effect');
      assert.equal(noHrefBrakePadAwaitingApproval.pendingApprovalAction?.selector, 'input[name="submit.add-to-cart"]');
      assert.equal(noHrefBrakePadAwaitingApproval.pendingApprovalAction?.resolvedProductAction?.controlType, 'input_submit');
      assert.equal(noHrefBrakePadAwaitingApproval.pendingApprovalAction?.resolvedProductAction?.sourcePass, 'fallback-buybox');
      assert.equal(noHrefBrakePadAwaitingApproval.pendingApprovalAction?.resolvedProductAction?.buyBoxRegion, 'unknown');
      assert.ok(
        noHrefBrakePadAwaitingApproval.pendingApprovalAction?.resolvedProductAction?.buyBoxSignals?.includes('in_stock'),
        'expected fallback buy-box action candidate to retain buy-box signals',
      );
      log('PASS browser-task-run-buybox-button-no-href');
    } finally {
      await setAmazonPdpActionSmokeMode(artifactPage, 'standard');
    }

    await setAmazonPdpActionSmokeMode(artifactPage, 'variant-required');
    try {
      const bikeBlockedRun = await runAutoCompleteBrowserTaskScenario(
        artifactPage,
        checkpointResult.assistantId,
        bikeTaskPrompt,
      );
      assert.equal(bikeBlockedRun.status, 'blocked');
      assert.match(String(bikeBlockedRun.selectedResultText || ''), /bike/i);
      assert.equal(bikeBlockedRun.currentStepKey, 'prepare-side-effect');
      assert.equal(bikeBlockedRun.failureAttribution?.category, 'execution');
      assert.equal(bikeBlockedRun.failureAttribution?.subcategory, 'variant_or_option_required');
      assert.equal(bikeBlockedRun.addToCartClickCount, 0);
      log('PASS browser-task-run-bike-variant-block');
    } finally {
      await setAmazonPdpActionSmokeMode(artifactPage, 'standard');
    }

    await setAmazonShoppingSmokeMode(artifactPage, 'junk-only');
    try {
      const shoppingJunkBlocked = await runAutoCompleteBrowserTaskScenario(
        artifactPage,
        checkpointResult.assistantId,
        shoppingTaskPrompt,
      );
      assert.equal(shoppingJunkBlocked.status, 'blocked');
      assert.ok(
        /reliable product options|reliable option|shopping constraints/i.test(
          String(shoppingJunkBlocked.lastError || ''),
        ),
        `expected junk-only flow to block honestly, found ${shoppingJunkBlocked.lastError}`,
      );
      assert.ok(
        !['Sponsored', 'Best Seller', 'Overall Pick', 'Add to cart', 'More Buying Choices'].includes(
          String(shoppingJunkBlocked.selectedResultText || ''),
        ),
        `expected junk-only flow to avoid selecting badge/action junk, found ${shoppingJunkBlocked.selectedResultText}`,
      );
      log('PASS browser-task-run-junk-candidates-rejected');
    } finally {
      await setAmazonShoppingSmokeMode(artifactPage, 'normal');
    }

    await setAmazonPdpActionSmokeMode(artifactPage, 'related-only');
    try {
      const relatedOnlyBlockedRun = await runAutoCompleteBrowserTaskScenario(
        artifactPage,
        checkpointResult.assistantId,
        shoppingTaskPrompt,
      );
      assert.equal(relatedOnlyBlockedRun.status, 'blocked');
      assert.equal(relatedOnlyBlockedRun.currentStepKey, 'prepare-side-effect');
      assert.equal(relatedOnlyBlockedRun.failureAttribution?.category, 'execution');
      assert.equal(relatedOnlyBlockedRun.failureAttribution?.subcategory, 'only_related_item_controls_found');
      assert.equal(relatedOnlyBlockedRun.addToCartClickCount, 0);
      assert.match(
        String(relatedOnlyBlockedRun.lastError || ''),
        /related-item|bundle|trusted product-page purchase control/i,
      );
      log('PASS browser-task-run-related-buybox-rejected');
    } finally {
      await setAmazonPdpActionSmokeMode(artifactPage, 'standard');
    }

    await setAmazonPdpActionSmokeMode(artifactPage, 'kind-missing');
    try {
      const kindMissingBlockedRun = await runAutoCompleteBrowserTaskScenario(
        artifactPage,
        checkpointResult.assistantId,
        shoppingTaskPrompt,
      );
      assert.equal(kindMissingBlockedRun.status, 'blocked');
      assert.equal(kindMissingBlockedRun.currentStepKey, 'prepare-side-effect');
      assert.equal(kindMissingBlockedRun.failureAttribution?.category, 'execution');
      assert.equal(kindMissingBlockedRun.failureAttribution?.subcategory, 'primary_control_missing_kind_mapping');
      assert.equal(kindMissingBlockedRun.addToCartClickCount, 0);
      assert.match(
        String(kindMissingBlockedRun.lastError || ''),
        /map it confidently to add to cart/i,
      );
      log('PASS browser-task-run-buybox-kind-mapping');
    } finally {
      await setAmazonPdpActionSmokeMode(artifactPage, 'standard');
    }

    await setAmazonShoppingSmokeMode(artifactPage, 'navigation-only');
    try {
      const shoppingNonProductBlocked = await runAutoCompleteBrowserTaskScenario(
        artifactPage,
        checkpointResult.assistantId,
        shoppingTaskPrompt,
      );
      assert.equal(shoppingNonProductBlocked.status, 'blocked');
      assert.ok(
        /reliable product options|reliable product result|matches the stated shopping constraints/i.test(
          String(shoppingNonProductBlocked.lastError || ''),
        ),
        `expected non-product flow to block honestly, found ${shoppingNonProductBlocked.lastError}`,
      );
      assert.notEqual(shoppingNonProductBlocked.selectedResultText, 'Toys & Games');
      assert.ok(
        !['Sponsored', 'Best Seller', 'Overall Pick', 'Add to cart', 'More Buying Choices'].includes(
          String(shoppingNonProductBlocked.selectedResultText || ''),
        ),
        `expected non-product flow to avoid selecting junk labels, found ${shoppingNonProductBlocked.selectedResultText}`,
      );
      assert.notEqual(
        shoppingNonProductBlocked.stepStatuses.find((step) => step.key === 'verify-result')?.status,
        'completed',
      );
      log('PASS browser-task-run-non-product-rejected');
    } finally {
      await setAmazonShoppingSmokeMode(artifactPage, 'normal');
    }

    const deniedShoppingRun = await resolveShoppingApproval(
      artifactPage,
      checkpointResult.assistantId,
      shoppingAwaitingApproval.runId,
      false,
    );
    assert.equal(deniedShoppingRun.status, 'blocked');
    assert.equal(deniedShoppingRun.currentStepKey, 'prepare-side-effect');
    assert.ok(
      /approval|denied/i.test(String(deniedShoppingRun.lastError || '')),
      `expected deny path to mention approval, found ${deniedShoppingRun.lastError}`,
    );
    assert.equal(deniedShoppingRun.addToCartClickCount, 0);
    assert.equal(
      deniedShoppingRun.stepStatuses.find((step) => step.key === 'prepare-side-effect')?.status,
      'blocked',
    );
    assert.equal(deniedShoppingRun.taskIR?.overallStatus, 'blocked');
    assert.equal(getTaskIRStep(deniedShoppingRun.taskIR, 'prepare-side-effect')?.commitState, 'denied');
    assert.equal(getTaskIRStep(deniedShoppingRun.taskIR, 'prepare-side-effect')?.failureCategory, 'approval_denied');
    log('PASS browser-task-run-approval-deny');

    const shoppingAwaitingApprovalForApprove = await runShoppingUntilAwaitingApproval(
      artifactPage,
      checkpointResult.assistantId,
      shoppingTaskPrompt,
    );
    const approvedShoppingRun = await resolveShoppingApproval(
      artifactPage,
      checkpointResult.assistantId,
      shoppingAwaitingApprovalForApprove.runId,
      true,
    );
    assert.equal(approvedShoppingRun.status, 'completed');
    assert.equal(approvedShoppingRun.currentStepKey, null);
    assert.equal(approvedShoppingRun.lastCompletedStepKey, 'verify-result-purchase');
    assert.match(String(approvedShoppingRun.lastObservationUrl || ''), /amazon\.com\/gp\/cart\//i);
    assert.equal(approvedShoppingRun.addToCartClickCount, 1);
    assert.equal(approvedShoppingRun.lastApprovedSideEffectSelector, '#add-to-cart-button');
    assert.equal(approvedShoppingRun.outcomeSummary?.outcomeStatus, 'verified_success');
    assert.equal(approvedShoppingRun.taskIR?.overallStatus, 'completed');
    assert.equal(getTaskIRStep(approvedShoppingRun.taskIR, 'prepare-side-effect')?.commitState, 'verified');
    assert.equal(getTaskIRStep(approvedShoppingRun.taskIR, 'prepare-side-effect')?.verificationState, 'passed');
    assert.ok(
      getTaskIRStep(approvedShoppingRun.taskIR, 'prepare-side-effect')?.postconditions.every(
        (condition) => condition.status === 'passed',
      ),
      'expected shopping commit postconditions to pass after approved redirect-cart success',
    );
    assert.ok(
      String(
        approvedShoppingRun.verifierResults.find((verifier) => verifier.id === 'verifier-shopping')?.reason || '',
      ).length > 0,
      'shopping verifier should record a reason for redirect cart success',
    );
    assert.ok(
      approvedShoppingRun.verifierResults
        .find((verifier) => verifier.id === 'verifier-shopping')
        ?.evidenceUsed.includes('step.prepare-side-effect.output.resolvedProductAction'),
      'shopping verifier should reference the resolved PDP action target',
    );
    assert.ok(
      approvedShoppingRun.evidenceBundlePath && /\.forge\/browser-runs\/.+\/evidence\.json$/i.test(approvedShoppingRun.evidenceBundlePath),
      `expected evidence bundle path for approved shopping run, found ${approvedShoppingRun.evidenceBundlePath}`,
    );
    assert.equal(
      approvedShoppingRun.stepStatuses.find((step) => step.key === 'prepare-side-effect')?.status,
      'completed',
    );
    assert.equal(
      approvedShoppingRun.stepStatuses.find((step) => step.key === 'verify-result-purchase')?.status,
      'completed',
    );
    const approvedShoppingEvidence = await readStoredBrowserRunEvidence(
      artifactPage,
      approvedShoppingRun.evidenceBundlePath,
    );
    assert.ok(approvedShoppingEvidence, 'expected approved shopping evidence bundle to be stored in smoke workspace');
    assert.equal(approvedShoppingEvidence?.taskIRSummary?.schemaVersion, 'v1');
    assert.equal(approvedShoppingEvidence?.taskIRSummary?.overallStatus, 'completed');
    assert.ok(
      Array.isArray(approvedShoppingEvidence?.commitTransitions) &&
        approvedShoppingEvidence.commitTransitions.some(
          (transition) =>
            transition.stepKey === 'prepare-side-effect' &&
            transition.from === 'awaiting_approval' &&
            transition.to === 'approved',
        ) &&
        approvedShoppingEvidence.commitTransitions.some(
          (transition) =>
            transition.stepKey === 'prepare-side-effect' &&
            transition.from === 'approved' &&
            transition.to === 'committed',
        ) &&
        approvedShoppingEvidence.commitTransitions.some(
          (transition) =>
            transition.stepKey === 'prepare-side-effect' &&
            transition.from === 'committed' &&
            transition.to === 'verified',
        ),
      'expected approved shopping evidence to record commit transitions',
    );
    assert.ok(
      Array.isArray(approvedShoppingEvidence?.preconditionResults) &&
        approvedShoppingEvidence.preconditionResults.some(
          (result) => result.stepKey === 'prepare-side-effect' && result.status === 'passed',
        ),
      'expected approved shopping evidence to record precondition results',
    );
    assert.ok(
      Array.isArray(approvedShoppingEvidence?.postconditionResults) &&
        approvedShoppingEvidence.postconditionResults.some(
          (result) => result.stepKey === 'prepare-side-effect' && result.status === 'passed',
        ),
      'expected approved shopping evidence to record postcondition results',
    );
    assert.ok(
      typeof approvedShoppingRun.stepStatuses.find((step) => step.key === 'verify-result-purchase')?.verificationNote === 'string',
      'shopping verification step should record a verification note after approval',
    );
    log('PASS browser-task-run-approval-approve');

    const compiledShoppingSkill = await compileBrowserSkillFromRun(
      artifactPage,
      checkpointResult.assistantId,
      shoppingAwaitingApprovalForApprove.runId,
    );
    assert.ok(compiledShoppingSkill.skill, 'expected approved shopping run to compile into a browser skill');
    assert.equal(compiledShoppingSkill.skill?.skillKind, 'shopping_add_to_cart');
    assert.equal(compiledShoppingSkill.manifestExists, true);
    assert.equal(compiledShoppingSkill.templateExists, true);
    assert.equal(compiledShoppingSkill.contractExists, true);
    log('PASS browser-skill-compile-shopping');

    await setAmazonPdpActionSmokeMode(artifactPage, 'selector-fail-once');
    try {
      const flakyShoppingHealth = await runBrowserSkillHealthCheckScenario(
        artifactPage,
        checkpointResult.assistantId,
        compiledShoppingSkill.skill.id,
        { trialCount: 3, checkMode: 'smoke' },
      );
      assert.ok(flakyShoppingHealth.report, 'expected flaky shopping health report');
      assert.equal(flakyShoppingHealth.report?.status, 'flaky', JSON.stringify(flakyShoppingHealth.report));
      assert.equal(flakyShoppingHealth.report?.passCount, 2);
      assert.equal(flakyShoppingHealth.report?.trialCount, 3);
      assert.equal(flakyShoppingHealth.report?.dominantFailureCategory, 'selector_drift');
      assert.ok(
        Array.isArray(flakyShoppingHealth.report?.driftSignals) &&
          flakyShoppingHealth.report.driftSignals.some((signal) => signal.kind === 'selector_missing'),
        'expected selector drift signals in flaky shopping health report',
      );
      assert.equal(flakyShoppingHealth.latestExists, true);
      assert.equal(flakyShoppingHealth.historyExists, true);
      assert.equal(flakyShoppingHealth.skill?.health?.effectiveStatus, 'flaky');
      log('PASS browser-skill-health-flaky');
    } finally {
      await setAmazonPdpActionSmokeMode(artifactPage, 'standard');
    }

    const compiledShoppingAwaitingApproval = await runShoppingUntilAwaitingApproval(
      artifactPage,
      checkpointResult.assistantId,
      shoppingTaskPrompt,
    );
    assert.equal(compiledShoppingAwaitingApproval.status, 'awaiting_approval');
    assert.equal(compiledShoppingAwaitingApproval.skillExecution?.mode, 'compiled_skill');
    assert.equal(compiledShoppingAwaitingApproval.skillExecution?.skillId, compiledShoppingSkill.skill?.id ?? null);
    assert.equal(compiledShoppingAwaitingApproval.skillExecution?.healthStatus, 'flaky');
    assert.match(String(compiledShoppingAwaitingApproval.skillExecution?.healthWarning || ''), /flaky/i);
    assert.equal(compiledShoppingAwaitingApproval.pendingApprovalAction?.selector, '#add-to-cart-button');
    log('PASS browser-skill-execution-shopping');

    const compiledApprovedShoppingRun = await resolveShoppingApproval(
      artifactPage,
      checkpointResult.assistantId,
      compiledShoppingAwaitingApproval.runId,
      true,
    );
    assert.equal(compiledApprovedShoppingRun.status, 'completed');
    const compiledShoppingEvidence = await readStoredBrowserRunEvidence(
      artifactPage,
      compiledApprovedShoppingRun.evidenceBundlePath,
    );
    assert.equal(compiledShoppingEvidence?.skillId, compiledShoppingSkill.skill?.id ?? null);
    assert.equal(compiledShoppingEvidence?.skillExecutionSummary?.mode, 'compiled_skill');
    assert.equal(compiledShoppingEvidence?.contractSatisfied, true);
    log('PASS browser-skill-proof-linkage');

    await setAmazonNavigateSmokeMode(artifactPage, 'sign-in-wall');
    try {
      const brokenShoppingHealth = await runBrowserSkillHealthCheckScenario(
        artifactPage,
        checkpointResult.assistantId,
        compiledShoppingSkill.skill.id,
        { trialCount: 3, checkMode: 'manual' },
      );
      assert.ok(brokenShoppingHealth.report, 'expected broken shopping health report');
      assert.equal(brokenShoppingHealth.report?.status, 'broken');
      assert.equal(brokenShoppingHealth.report?.passCount, 0);
      assert.equal(brokenShoppingHealth.report?.trialCount, 3);
      assert.equal(
        brokenShoppingHealth.report?.dominantFailureCategory,
        'auth_or_session_variance',
        JSON.stringify(brokenShoppingHealth.report),
      );
      assert.ok(
        Array.isArray(brokenShoppingHealth.report?.driftSignals) &&
          brokenShoppingHealth.report.driftSignals.some((signal) => signal.kind === 'auth_flow_variance'),
        'expected auth/session drift signals in broken shopping health report',
      );
      assert.equal(brokenShoppingHealth.skill?.health?.effectiveStatus, 'broken');
      log('PASS browser-skill-health-broken-auth');
    } finally {
      await setAmazonNavigateSmokeMode(artifactPage, 'normal');
    }

    const healthGatedFallbackRun = await runAutoCompleteBrowserTaskScenario(
      artifactPage,
      checkpointResult.assistantId,
      shoppingTaskPrompt,
    );
    assert.equal(healthGatedFallbackRun.skillExecution?.mode, 'normal_runtime');
    assert.equal(healthGatedFallbackRun.skillExecution?.fallbackReason, 'skill_health_broken');
    assert.equal(healthGatedFallbackRun.skillExecution?.healthStatus, 'broken');
    log('PASS browser-skill-health-gating');

    await setAmazonAddToCartSmokeMode(artifactPage, 'inline-no-change');
    try {
      const verifierGapHealth = await runBrowserSkillHealthCheckScenario(
        artifactPage,
        checkpointResult.assistantId,
        compiledShoppingSkill.skill.id,
        { trialCount: 1, checkMode: 'smoke' },
      );
      assert.ok(verifierGapHealth.report, 'expected verifier-gap shopping health report');
      assert.equal(verifierGapHealth.report?.dominantFailureCategory, 'verifier_gap');
      assert.ok(
        Array.isArray(verifierGapHealth.report?.driftSignals) &&
          verifierGapHealth.report.driftSignals.some((signal) => signal.kind === 'verifier_contract_mismatch'),
        'expected verifier-gap drift signals for inline no-change shopping health',
      );
      const storedVerifierGapReport = await readStoredBrowserSkillHealthReport(
        artifactPage,
        verifierGapHealth.report.reportPaths.latestPath,
      );
      assert.equal(storedVerifierGapReport?.dominantFailureCategory, 'verifier_gap');
      log('PASS browser-skill-health-verifier-gap');
    } finally {
      await setAmazonAddToCartSmokeMode(artifactPage, 'redirect-cart');
    }

    await setAmazonAddToCartSmokeMode(artifactPage, 'inline-success');
    try {
      const inlineShoppingAwaitingApproval = await runShoppingUntilAwaitingApproval(
        artifactPage,
        checkpointResult.assistantId,
        shoppingTaskPrompt,
      );
      const inlineApprovedShoppingRun = await resolveShoppingApproval(
        artifactPage,
        checkpointResult.assistantId,
        inlineShoppingAwaitingApproval.runId,
        true,
      );
      assert.equal(inlineApprovedShoppingRun.status, 'completed');
      assert.match(String(inlineApprovedShoppingRun.lastObservationUrl || ''), /amazon\.com\/dp\//i);
      assert.match(
        String(inlineApprovedShoppingRun.lastObservationText || ''),
        /Go to Cart[\s\S]*Subtotal[\s\S]*Quantity is 1/i,
      );
      assert.equal(
        inlineApprovedShoppingRun.stepStatuses.find((step) => step.key === 'verify-result-purchase')?.status,
        'completed',
      );
      assert.match(
        String(
          inlineApprovedShoppingRun.stepStatuses.find((step) => step.key === 'verify-result-purchase')
            ?.verificationNote || '',
        ),
        /inline cart cues/i,
      );
      assert.equal(inlineApprovedShoppingRun.outcomeSummary?.outcomeStatus, 'verified_success');
      assert.equal(
        inlineApprovedShoppingRun.verifierResults.find((verifier) => verifier.id === 'verifier-shopping')?.status,
        'passed',
      );
      assert.ok(
        inlineApprovedShoppingRun.verifierResults
          .find((verifier) => verifier.id === 'verifier-shopping')
          ?.evidenceUsed.includes('run.lastObservation.text'),
        'inline cart success should be reflected in verifier evidence',
      );
      log('PASS browser-task-run-inline-cart-success');
    } finally {
      await setAmazonAddToCartSmokeMode(artifactPage, 'redirect-cart');
    }

    await setAmazonAddToCartSmokeMode(artifactPage, 'inline-no-change');
    try {
      const noChangeShoppingAwaitingApproval = await runShoppingUntilAwaitingApproval(
        artifactPage,
        checkpointResult.assistantId,
        shoppingTaskPrompt,
      );
      const failedInlineShoppingRun = await resolveShoppingApproval(
        artifactPage,
        checkpointResult.assistantId,
        noChangeShoppingAwaitingApproval.runId,
        true,
      );
      assert.equal(failedInlineShoppingRun.status, 'failed');
      assert.match(String(failedInlineShoppingRun.lastObservationUrl || ''), /amazon\.com\/dp\//i);
      assert.equal(
        failedInlineShoppingRun.stepStatuses.find((step) => step.key === 'verify-result-purchase')?.status,
        'failed',
      );
      assert.match(
        String(failedInlineShoppingRun.stepStatuses.find((step) => step.key === 'verify-result-purchase')?.error || ''),
        /cart-success cues|approved action/i,
      );
      assert.equal(failedInlineShoppingRun.failureAttribution?.category, 'verification');
      assert.equal(failedInlineShoppingRun.failureAttribution?.subcategory, 'commit_dispatched_no_state_change');
      assert.equal(failedInlineShoppingRun.taskIR?.overallStatus, 'failed');
      assert.equal(getTaskIRStep(failedInlineShoppingRun.taskIR, 'prepare-side-effect')?.commitState, 'failed');
      assert.equal(getTaskIRStep(failedInlineShoppingRun.taskIR, 'prepare-side-effect')?.verificationState, 'failed');
      assert.ok(
        getTaskIRStep(failedInlineShoppingRun.taskIR, 'prepare-side-effect')?.postconditions.some(
          (condition) => condition.status === 'failed',
        ),
        'expected failed no-state-change flow to preserve failed postconditions in TaskIR',
      );
      assert.ok(
        failedInlineShoppingRun.evidenceBundlePath &&
          /\.forge\/browser-runs\/.+\/evidence\.json$/i.test(failedInlineShoppingRun.evidenceBundlePath),
        `expected evidence bundle path for failed inline shopping run, found ${failedInlineShoppingRun.evidenceBundlePath}`,
      );
      assert.equal(
        failedInlineShoppingRun.verifierResults.find((verifier) => verifier.id === 'verifier-shopping')?.status,
        'failed',
      );
      assert.ok(
        failedInlineShoppingRun.verifierResults
          .find((verifier) => verifier.id === 'verifier-shopping')
          ?.evidenceUsed.includes('run.failureAttribution.subcategory'),
        'shopping verifier should surface the purchase failure subcategory on failed post-click verification',
      );
      const failedShoppingEvidence = await readStoredBrowserRunEvidence(
        artifactPage,
        failedInlineShoppingRun.evidenceBundlePath,
      );
      assert.ok(failedShoppingEvidence, 'expected failed shopping evidence bundle to be stored in smoke workspace');
      assert.equal(failedShoppingEvidence?.taskIRSummary?.overallStatus, 'failed');
      assert.ok(
        Array.isArray(failedShoppingEvidence?.postconditionResults) &&
          failedShoppingEvidence.postconditionResults.some(
            (result) =>
              result.stepKey === 'prepare-side-effect' &&
              result.kind === 'cart_state_changed' &&
              result.status === 'failed',
          ),
        'expected failed shopping evidence to record failed postconditions',
      );
      assert.notEqual(failedInlineShoppingRun.outcomeSummary?.outcomeStatus, 'verified_success');
      log('PASS browser-task-run-inline-cart-failure');
    } finally {
      await setAmazonAddToCartSmokeMode(artifactPage, 'redirect-cart');
    }

    const infoExtractionRun = await runAutoCompleteBrowserTaskScenario(
      artifactPage,
      checkpointResult.assistantId,
      infoTaskPrompt,
    );
    assert.equal(infoExtractionRun.status, 'completed', JSON.stringify(infoExtractionRun));
    assert.equal(infoExtractionRun.currentStepKey, null);
    assert.equal(infoExtractionRun.lastCompletedStepKey, 'extract-info');
    assert.equal(
      infoExtractionRun.stepStatuses.find((step) => step.key === 'verify-result')?.status,
      'completed',
    );
    assert.ok(
      typeof infoExtractionRun.finalSummary === 'string' &&
        infoExtractionRun.finalSummary.includes('Fine tuning small language models requires clear task data.'),
      `expected extracted final summary, found ${infoExtractionRun.finalSummary}`,
    );
    assert.equal(infoExtractionRun.taskIR?.overallStatus, 'completed');
    const infoReadOnlyIRStep =
      infoExtractionRun.taskIR?.steps.find((step) => step.effectType === 'ReadOnly' && step.actionSpec) ??
      infoExtractionRun.taskIR?.steps[0] ??
      null;
    assert.equal(infoReadOnlyIRStep?.effectType, 'ReadOnly');
    assert.equal(infoReadOnlyIRStep?.commitState, 'not_required');
    assert.equal(
      infoExtractionRun.taskIR?.steps.some((step) => step.commitState === 'awaiting_approval'),
      false,
    );
    await artifactPage.getByText('Final summary').waitFor({ state: 'visible', timeout: 15000 });
    await artifactPage.getByText(/Fine tuning small language models requires clear task data/).waitFor({
      state: 'visible',
      timeout: 15000,
    });
    log('PASS browser-task-run-extract-info');

    const credentialUseClassification = await runSyntheticCredentialUseClassificationSmoke(artifactPage);
    assert.equal(credentialUseClassification.effectType, 'CredentialUse');
    assert.equal(credentialUseClassification.requiresApproval, true);
    assert.equal(credentialUseClassification.commitManaged, true);
    log('PASS browser-task-run-credential-effect-typing');

    const missingConstraintRun = await runMissingConstraintScenario(
      artifactPage,
      checkpointResult.assistantId,
      missingConstraintPrompt,
    );
    assert.equal(missingConstraintRun.status, 'blocked');
    assert.equal(missingConstraintRun.currentStepKey, null);
    assert.equal(missingConstraintRun.hasRequestedAction, false);
    assert.equal(
      missingConstraintRun.lastError,
      'Missing critical compatibility model or identity to safely continue.',
    );
    await artifactPage.getByText(/Missing critical compatibility model or identity to safely continue/i).first().waitFor({
      state: 'visible',
      timeout: 15000,
    });
    log('PASS browser-task-run-missing-constraint');

    await context.close();
    log('All browser task run smokes passed.');
  } finally {
    if (browser) {
      await browser.close();
    }
    await killChildTree(vite);
  }
};

main().catch((error) => {
  process.stderr.write(`browser task run smokes failed: ${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exitCode = 1;
});
