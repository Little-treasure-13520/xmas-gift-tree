import config from './config.js';
import { THEMES, cssVarName } from './themes.js';
import { formatText } from './utils/math.js';
import { makeDemoPhoto } from './utils/demoPhotos.js';
import { resolveAsset } from './utils/url.js';

/**
 * 轻量级非 WebGL 展示模式
 * WebGL 不可用 / 上下文创建失败时，用纯 DOM + SVG + CSS 展示这份礼物：
 * 圣诞树插画、全部回忆照片、情书与祝福。保证页面仍然可用且好看。
 */
export async function showFallback(reason = '') {
  const root = document.documentElement;
  const theme = THEMES[config.defaultTheme] || THEMES.gold;
  Object.entries(theme.palette).forEach(([k, v]) => root.style.setProperty(cssVarName(k), v));
  document.body.classList.add('no-webgl');
  document.body.classList.remove('state-loading', 'state-intro', 'state-experience', 'state-finale');
  const loader = document.getElementById('loader');
  loader?.classList.add('gone');

  const fb = document.getElementById('fallback');
  if (!fb) return;
  fb.classList.remove('hidden');
  fb.innerHTML = '';

  const vars = {
    recipient: config.recipient,
    sender: config.sender,
    year: config.year,
  };
  const title = document.createElement('h1');
  title.className = 'fb-title';
  title.textContent = config.title;
  const sub = document.createElement('p');
  sub.className = 'fb-sub';
  sub.textContent = formatText('For {recipient}', vars);
  const note = document.createElement('div');
  note.className = 'fb-note';
  note.textContent = '当前设备不支持 WebGL，已为你切换到轻量展示模式 ✦';

  // SVG 圣诞树插画
  const treeWrapHolder = document.createElement('div');
  treeWrapHolder.innerHTML = `
    <svg class="fb-tree" viewBox="0 0 240 320" role="img" aria-label="圣诞树">
      <defs>
        <radialGradient id="fbStar" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fffbe8"/>
          <stop offset="55%" stop-color="${theme.palette.primary}"/>
          <stop offset="100%" stop-color="${theme.palette.warm}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="120" cy="122" r="92" fill="${theme.palette.skyGlow}" opacity="0.06"/>
      <polygon points="120,40 86,104 104,104 70,168 92,168 52,244 188,244 148,168 170,168 136,104 154,104" class="branch"/>
      <rect x="110" y="242" width="20" height="34" rx="4" fill="#3b261a"/>
      <polygon points="120,16 126,32 143,34 130,46 134,63 120,53 106,63 110,46 97,34 114,32" fill="#ffe9a8"/>
      <circle cx="120" cy="58" r="30" fill="url(#fbStar)" opacity="0.6"/>
      ${[
        [112, 78, 4.5, '#ff6f7f', 0],
        [92, 112, 4, '#ffd166', 0.4],
        [140, 124, 3.6, '#ff8fa0', 0.8],
        [100, 150, 4, '#ffe2a0', 0.2],
        [134, 170, 4.4, '#ff6f7f', 0.6],
        [84, 192, 3.6, '#ffd166', 1.0],
        [150, 206, 4.2, '#ffe9b0', 0.3],
        [110, 226, 4.4, '#ff6070', 0.9],
        [70, 236, 3.4, '#ffd166', 0.1],
        [166, 236, 3.8, '#ffe9b0', 0.7],
      ]
        .map(
          ([cx, cy, r, fill, delay]) =>
            `<circle class="light" cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" style="animation-delay:${delay}s"/>`
        )
        .join('')}
    </svg>
  `;
  const treeWrap = treeWrapHolder.firstElementChild;

  const poem = document.createElement('p');
  poem.className = 'fb-poem';
  poem.textContent = [config.finale.poem.join('　'), config.finale.closing.replace('{recipient}', config.recipient)]
    .filter(Boolean)
    .join('\n');

  // 愿望
  let wishes = [];
  try {
    const raw = localStorage.getItem(`${config.storagePrefix}:wishes`);
    wishes = raw ? JSON.parse(raw) : [];
  } catch (e) {
    wishes = [];
  }

  // 照片卡片
  const photosWrap = document.createElement('section');
  photosWrap.className = 'fb-photos';
  (config.photos || []).forEach((photo, i) => {
    const card = document.createElement('article');
    card.className = 'fb-photo';
    const img = document.createElement('img');
    img.alt = photo.title || '回忆';
    img.loading = 'lazy';
    const fallbackSrc = makeDemoPhoto(i % 8);
    if (photo.src) {
      img.src = resolveAsset(photo.src);
      img.addEventListener('error', () => {
        if (img.src !== fallbackSrc) img.src = fallbackSrc;
      });
    } else {
      img.src = fallbackSrc;
    }
    const date = document.createElement('span');
    date.textContent = photo.date || '';
    const h3 = document.createElement('h3');
    h3.textContent = photo.title || '回忆';
    const p = document.createElement('p');
    p.textContent = photo.text || '';
    card.append(img, date, h3, p);
    photosWrap.appendChild(card);
  });

  // 情书
  const letter = document.createElement('pre');
  letter.className = 'fb-letter';
  letter.textContent = formatText(
    [config.letter.greeting].concat(config.letter.paragraphs).concat([config.letter.signature]).join('\n\n'),
    vars
  );

  const finalText = document.createElement('div');
  finalText.className = 'fb-final';
  finalText.textContent = [
    formatText(config.finale.closing, vars),
    formatText(config.finale.signoff, vars),
    wishes.length ? `夜空里已经收好了 ${wishes.length} 个愿望。` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const btn = document.createElement('button');
  btn.className = 'fb-btn';
  btn.type = 'button';
  btn.textContent = '再看一次';
  btn.addEventListener('click', () => location.reload());

  fb.append(title, sub, note, treeWrap, poem, photosWrap, letter, finalText, btn);
  if (reason) console.info('[fallback]', reason);
}
