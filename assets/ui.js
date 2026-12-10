import { supabase, getCurrentPlayer, setOnlineStatus } from './supabase.js';
import { calculateLevelState } from './levels.js';

const LANG_KEY = 'bp_lang';

const DICT = {
  ru: {
    gameTitle: '🐝 Пчелиные Войны 🐝',
    gameSub: 'Защити улей и укрепи рой',
    mail: 'Почта',
    home: 'Главная',
    chat: 'Чат',
    forum: 'Форум',
    lvl: 'Ур.',
    hp: 'Здоровье',
    honey: 'Мёд',
    pollen: 'Пыльца',
    perga: 'Перга',
    battles: 'Бои',
    clock: 'Время',
    stats: 'Параметры'
  },
  ua: {
    gameTitle: '🐝 Бджолині Війни 🐝',
    gameSub: 'Захисти вулик та зміцни рій',
    mail: 'Пошта',
    home: 'Головна',
    chat: 'Чат',
    forum: 'Форум',
    lvl: 'Рів.',
    hp: 'Здоров’я',
    honey: 'Мед',
    pollen: 'Пилок',
    perga: 'Перга',
    battles: 'Бої',
    clock: 'Час',
    stats: 'Параметри'
  }
};

export function getLang() {
  return localStorage.getItem(LANG_KEY) || 'ru';
}

export function setLang(lang) {
  localStorage.setItem(LANG_KEY, lang === 'ua' ? 'ua' : 'ru');
}

export function t(key) {
  const lang = getLang();
  return (DICT[lang] && DICT[lang][key]) || DICT.ru[key] || key;
}

export function basePrefix() {
  return window.location.pathname.includes('/pages/') ? '../' : './';
}

export function formatDuration(ms) {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function formatClock(date = new Date()) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function isExcludedFromBottomNav(excludeList = []) {
  const path = (window.location.pathname || '').toLowerCase();
  const defaults = ['chat.html', 'forum.html'];
  const extra = excludeList.map((item) =>
    item.endsWith('.html') ? item.toLowerCase() : `${item.toLowerCase()}.html`
  );
  return [...defaults, ...extra].some((file) => path.endsWith(`/${file}`) || path === `/${file}`);
}

function ensureHudStyles() {
  if (document.getElementById('bp-sticky-hud-styles')) return;
  const style = document.createElement('style');
  style.id = 'bp-sticky-hud-styles';
  style.textContent = `
    .bp-sticky-hud {
      position: sticky;
      top: 0;
      z-index: 30;
      max-width: 480px;
      margin: 0 auto;
      background: #151b24;
      border-left: 1px solid #2b3546;
      border-right: 1px solid #2b3546;
      border-bottom: 1px solid #2f3b4e;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
      font-family: Arial, Helvetica, sans-serif;
      color: #d9e2ef;
      box-sizing: border-box;
    }
    .bp-hud-banner {
      text-align: center;
      padding: 7px 10px 5px;
      background: linear-gradient(180deg, #253246 0%, #1c2432 100%);
      border-bottom: 1px solid #283447;
    }
    .bp-hud-title-link {
      display: inline-block;
      font-size: 15px;
      font-weight: 700;
      color: #f6c445;
      text-decoration: none;
      line-height: 1.25;
    }
    .bp-hud-title-link:hover {
      color: #ffe07d;
      text-decoration: underline;
    }
    .bp-hud-sub {
      font-size: 11px;
      color: #9fb0c7;
      margin-top: 1px;
    }
    .bp-hud-body {
      padding: 6px 8px;
      font-size: 11px;
    }
    .bp-hud-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 7px;
    }
    .bp-hud-row + .bp-hud-row {
      margin-top: 4px;
      color: #9fb0c7;
    }
    .bp-hud-item {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      white-space: nowrap;
    }
    .bp-hud-nick {
      font-weight: 700;
      color: #ffffff;
      text-decoration: none;
    }
    .bp-hud-nick:hover {
      color: #f6c445;
      text-decoration: underline;
    }
    .bp-hud-mail {
      position: relative;
      text-decoration: none;
      color: inherit;
    }
    .bp-hud-badge {
      background: #e5484d;
      color: #fff;
      border-radius: 999px;
      padding: 0 4px;
      font-size: 10px;
      font-weight: 700;
      margin-left: 2px;
    }
    .bp-bottom-nav {
      display: block;
      max-width: 480px;
      width: 100%;
      margin: 0 auto;
      background: #141c27;
      border-left: 1px solid #263545;
      border-right: 1px solid #263545;
      border-bottom: 1px solid #263545;
      border-top: 2px solid #f6c445;
      font-family: Arial, Helvetica, sans-serif;
      box-sizing: border-box;
    }
    .bp-bottom-nav-list {
      display: flex;
      flex-direction: column;
    }
    .bp-bottom-nav-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 12px;
      color: #eef3fa;
      text-decoration: none;
      font-size: 13px;
      font-weight: 700;
      background: linear-gradient(180deg, #1f3044 0%, #141e2b 100%);
      border-bottom: 1px solid #233246;
    }
    .bp-bottom-nav-row:last-child {
      border-bottom: none;
    }
    .bp-bottom-nav-row:hover {
      background: linear-gradient(180deg, #2a405a 0%, #1a283a 100%);
      color: #ffd55a;
    }
    .bp-bottom-nav-left {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .bp-bottom-nav-arrow {
      color: #7ea1c9;
      font-weight: 700;
      letter-spacing: -1px;
    }
  `;
  document.head.appendChild(style);
}

export async function getUnreadMailCount(playerId) {
  if (!playerId) return 0;
  const { count, error } = await supabase
    .from('messages')
    .select('*', { count: 'exact', head: true })
    .eq('to_player_id', playerId)
    .eq('is_read', false);

  if (error) return 0;
  return count || 0;
}

export function mountBottomNav(options = {}) {
  const { hide = false, exclude = [] } = options;
  ensureHudStyles();

  let navEl = document.getElementById('bp-bottom-nav');
  if (hide || isExcludedFromBottomNav(exclude)) {
    if (navEl) navEl.remove();
    return;
  }

  const prefix = basePrefix();
  const links = [
    { icon: '↩️', label: t('home'), href: `${prefix}game.html` },
    { icon: '✉️', label: t('mail'), href: `${prefix}pages/mail.html` },
    { icon: '💬', label: t('chat'), href: `${prefix}pages/chat.html` },
    { icon: '📌', label: t('forum'), href: `${prefix}pages/forum.html` }
  ];

  if (!navEl) {
    navEl = document.createElement('nav');
    navEl.id = 'bp-bottom-nav';
    navEl.className = 'bp-bottom-nav';
  }

  navEl.innerHTML = `
    <div class="bp-bottom-nav-list">
      ${links
        .map(
          (item) => `
            <a class="bp-bottom-nav-row" href="${item.href}">
              <span class="bp-bottom-nav-left"><span>${item.icon}</span><span>${item.label}</span></span>
              <span class="bp-bottom-nav-arrow">&gt;&gt;</span>
            </a>
          `
        )
        .join('')}
    </div>
  `;

  const shell = document.querySelector('.page-shell');
  if (shell) {
    shell.insertAdjacentElement('afterend', navEl);
  } else if (!navEl.parentElement) {
    document.body.appendChild(navEl);
  }
}

export async function mountHud(player, options = {}) {
  const { requireAuth = true, hideBottomNav = false, excludeBottomNav = [] } = options;
  const prefix = basePrefix();

  if (!player && requireAuth) {
    window.location.href = `${prefix}index.html`;
    return null;
  }

  if (player?.lang) {
    setLang(player.lang);
  }

  const lang = getLang();
  ensureHudStyles();
  const unreadCount = player ? await getUnreadMailCount(player.id) : 0;

  let hudEl = document.getElementById('bp-sticky-hud');
  if (!hudEl) {
    hudEl = document.createElement('header');
    hudEl.id = 'bp-sticky-hud';
    hudEl.className = 'bp-sticky-hud';
    document.body.prepend(hudEl);
  }

  const levelState = calculateLevelState(player?.exp ?? 0, lang);
  const nick = player?.nickname || 'Игрок';
  const hpText = `${player?.hp_current ?? 50}/${player?.hp_max ?? 50}`;
  const honey = player?.honey ?? 0;
  const pollen = player?.pollen ?? 0;
  const perga = player?.perga ?? 0;
  const battlesLeft = player?.battles_left ?? 6;
  const statsText = `${player?.strength ?? 5}/${player?.power ?? 5}/${player?.speed ?? 5}`;

  hudEl.innerHTML = `
    <div class="bp-hud-banner">
      <a href="${prefix}game.html" class="bp-hud-title-link">${t('gameTitle')}</a>
      <div class="bp-hud-sub">${t('gameSub')}</div>
    </div>
    <div class="bp-hud-body">
      <div class="bp-hud-row">
        <span class="bp-hud-item">
          <a href="${prefix}pages/mail.html" class="bp-hud-mail" title="${t('mail')}">✉️${unreadCount > 0 ? `<span class="bp-hud-badge">${unreadCount}</span>` : ''}</a>
          <a href="${prefix}account.html" class="bp-hud-nick">${nick}</a>
        </span>
        <span class="bp-hud-item" title="${t('lvl')}">⭐ <span>${levelState.level}</span></span>
        <span class="bp-hud-item" title="${t('hp')}">❤️ <span>${hpText}</span></span>
        <span class="bp-hud-item" title="${t('honey')}">🍯 <span>${honey}</span></span>
        <span class="bp-hud-item" title="${t('pollen')}">🌼 <span>${pollen}</span></span>
        <span class="bp-hud-item" title="${t('perga')}">🥖 <span>${perga}</span></span>
        <span class="bp-hud-item" title="${t('battles')}">⚔️ <span>${battlesLeft}/6</span></span>
      </div>
      <div class="bp-hud-row">
        <span class="bp-hud-item" title="${t('clock')}">🕒 <span id="bp-hud-clock">${formatClock(new Date())}</span></span>
        <span class="bp-hud-item" title="${t('stats')}">🛡️ <span>${statsText}</span></span>
      </div>
    </div>
  `;

  mountBottomNav({ hide: hideBottomNav, exclude: excludeBottomNav });

  const clockEl = document.getElementById('bp-hud-clock');
  if (window.__bpHudClockInterval) {
    clearInterval(window.__bpHudClockInterval);
  }
  window.__bpHudClockInterval = setInterval(() => {
    if (clockEl) {
      clockEl.textContent = formatClock(new Date());
    }
  }, 1000);

  if (player) {
    setOnlineStatus(true);
    window.addEventListener('beforeunload', () => {
      clearInterval(window.__bpHudClockInterval);
      setOnlineStatus(false);
    });
  }

  return player;
}

export async function initGamePage(options = {}) {
  const player = await getCurrentPlayer();
  return mountHud(player, options);
}
