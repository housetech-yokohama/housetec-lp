/* Share only a fixed public guide or case URL; never include the current query or fragment. */
(() => {
  'use strict';
  const guides = {
    '/kanagawa-baikyaku.html': {
      title: '神奈川区の不動産売却ガイド｜ハウステック',
      url: 'https://housetec-lp.vercel.app/kanagawa-baikyaku.html'
    },
    '/souzoku-baikyaku.html': {
      title: '神奈川区の相続した家の売却ガイド｜ハウステック',
      url: 'https://housetec-lp.vercel.app/souzoku-baikyaku.html'
    },
    '/oguchi-souzoku-jirei.html': {
      title: '大口の相続戸建て売却事例｜ハウステック',
      url: 'https://housetec-lp.vercel.app/oguchi-souzoku-jirei.html'
    },
    '/rokkakubashi-souzoku-jirei.html': {
      title: '六角橋の相続戸建て売却事例｜ハウステック',
      url: 'https://housetec-lp.vercel.app/rokkakubashi-souzoku-jirei.html'
    },
    '/nakatehara-baikyaku-jirei.html': {
      title: '仲手原の不動産売却事例｜ハウステック',
      url: 'https://housetec-lp.vercel.app/nakatehara-baikyaku-jirei.html'
    }
  };
  const guide = guides[window.location.pathname];
  const root = document.querySelector('[data-guide-share]');
  if (!guide || !root) return;
  const input = root.querySelector('[data-guide-share-url]');
  const copyButton = root.querySelector('[data-guide-copy]');
  const shareButton = root.querySelector('[data-guide-native-share]');
  const lineLink = root.querySelector('[data-guide-line-share]');
  const lineHelp = root.querySelector('[data-guide-line-help]');
  const status = root.querySelector('[data-guide-share-status]');
  if (!input || !copyButton || !shareButton || !status) return;

  input.value = guide.url;
  const manualCopy = () => {
    input.focus();
    input.select();
    status.textContent = 'URLを選択しました。長押し、またはコピー操作で保存してください。';
  };
  copyButton.hidden = false;
  copyButton.addEventListener('click', async () => {
    status.textContent = '';
    copyButton.disabled = true;
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        manualCopy();
        return;
      }
      await navigator.clipboard.writeText(guide.url);
      status.textContent = 'URLをコピーしました。メールやメッセージに貼り付けてお送りください。';
    } catch {
      manualCopy();
    } finally {
      copyButton.disabled = false;
    }
  });

  // LINE's URL scheme supports the iOS/Android app, not desktop LINE.
  const mobileLine = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (lineLink && mobileLine) {
    lineLink.href = 'https://line.me/R/share?text=' +
      encodeURIComponent(guide.title + '\n' + guide.url);
    lineLink.hidden = false;
    if (lineHelp) lineHelp.hidden = false;
  }

  const shareData = { title: guide.title, url: guide.url };
  let canShare = typeof navigator.share === 'function';
  if (canShare && typeof navigator.canShare === 'function') {
    try {
      canShare = navigator.canShare(shareData);
    } catch {
      canShare = false;
    }
  }
  if (!canShare) return;
  shareButton.hidden = false;
  shareButton.addEventListener('click', async () => {
    status.textContent = '';
    shareButton.disabled = true;
    try {
      await navigator.share(shareData);
    } catch (error) {
      if (!error || error.name !== 'AbortError') {
        status.textContent = '共有画面を開けませんでした。URLをコピーしてお送りください。';
      }
    } finally {
      shareButton.disabled = false;
    }
  });
})();

