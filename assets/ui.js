import { supabase, getCurrentPlayer, setOnlineStatus } from './supabase.js';

const LANG_KEY = 'bp_lang';

const DICT = {
  ru: {
    mail: 'Почта',
    lvl: 'Ур.',
    honey: 'Мёд',
    pollen: 'Пыльца',
    perga: 'Перга',
    battles: 'Бои',
    recoverIn: 'Восст.',
    full: 'Макс.',
    serverTime: 'Время',
    home: 'Главная',
    hero: 'Герой',
    arena: 'Бои',
    hive: 'Улей',
    shop: 'Лавка',
    admin: 'Админка',
    logout: 'Выход',
    online: 'Онлайн',
    offline: 'Оффлайн'
  },
  ua: {
    mail: 'Пошта',
    lvl: 'Рів.',
    honey: 'Мед',
    pollen: 'Пилок',
    perga: 'Перга',
    battles: 'Бої',
    recoverIn: 'Відн.',
    full: 'Макс.',
    serverTime: 'Час',
    home: 'Головна',
    hero: 'Герой',
    arena: 'Бої',
    hive: 'Вулик',
    shop: 'Крамниця',
    admin: 'Адмінка',
    logout: 'Вихід',
    online: 'Онлайн',
    offline: 'Офлайн'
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

// Базовый путь (работает и из корня, и из /pages/)
export function basePrefix() {
  return window.location.pathname.includes('/pages/') ? '../' : './';
}

function formatDuration(ms) {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function formatClock(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function ensureHudStyles() {
  if (document.getElementById('bp-hud-styles')) return;
  const style = document.createElement('style');
  style.id = 'bp-hud-styles';
  style.textContent = `
    .top-hud {
      max-width: 480px;
      margin: 0 auto;
      background: #151b24;
      border-left: 1px solid #2b3546;
      border-right: 1px solid #2b3546;
      border-bottom: 1px solid #2c3749;
      padding: 6px 8px;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 11px;
      color: #d9e2ef;
      box-sizing: border-box;
    }
    .top-hud .hud-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 7px;
    }
    .top-hud .hud-row + .hud-row {
      margin-top: 4px;
      color: #9fb0c7;
    }
    .top-hud .hud-item {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      white-space: nowrap;
    }
    .top-hud .hud-nick {
      font-weight: 700;
      color: #ffffff;
    }
    .top-hud .hud-mail {
      position: relative;
      text-decoration: none;
      color: inherit;
    }
    .top-hud .hud-badge {
      background: #e5484d;
      color: #fff;
      border-radius: 999px;
      padding: 0 4px;
      font-size: 10px;
      font-weight: 700;
      margin-left: 2px;
    }
    .top-hud .muted {
      color: #9fb0c7;
    }
  `;
  document.head.appendChild(style);
}

async function getUnreadMailCount(playerId) {
  if (!playerId) return 0;
  const { count, error } = await supabase
    .from('messages')
    .select('*', { count: 'exact', head: true })
    .eq('to_player_id', playerId)
    .eq('is_read', false);

  if (error) return 0;
  return count || 0;
}

// Рендер верхней шапки и запуск таймеров
export async function mountHud(player, options = {}) {
  const { requireAuth = true } = options;
  const prefix = basePrefix();

  if (!player && requireAuth) {
    window.location.href = `${prefix}index.html`;
    return null;
  }

  if (player?.lang) {
    setLang(player.lang);
  }

  ensureHudStyles();
  let unreadCount = player ? await getUnreadMailCount(player.id) : 0;

  let hudEl = document.getElementById('top-hud');
  if (!hudEl) {
    hudEl = document.createElement('header');
    hudEl.id = 'top-hud';
    hudEl.className = 'top-hud';
    document.body.prepend(hudEl);
  }

  const nick = player?.nickname || 'Гость';
  const level = player?.level ?? 1;
  // Порядок по запросу: Мёд (монеты) -> Пыльца (кристаллы) -> Перга (золото)
  const honey = player?.honey ?? 0;
  const pollen = player?.pollen ?? 0;
  const perga = player?.perga ?? 0;
  const battlesLeft = player?.battles_left ?? 6;
  const maxBattles = 6;
  const resetAtMs = player?.battles_reset_at ? new Date(player.battles_reset_at).getTime() : null;

  hudEl.innerHTML = `
    <div class="hud-row">
      <div class="hud-item">
        <a href="${prefix}pages/mail.html" class="hud-mail" title="${t('mail')}">
          ✉️${unreadCount > 0 ? `<span class="hud-badge">${unreadCount}</span>` : ''}
        </a>
        <a href="${prefix}pages/hero.html" class="hud-nick" style="text-decoration:none;">${nick}</a>
        <span class="muted">${t('lvl')} ${level}</span>
      </div>
      <div class="hud-item" title="${t('honey')}">🍯 <span>${honey}</span></div>
      <div class="hud-item" title="${t('pollen')}">🌼 <span>${pollen}</span></div>
      <div class="hud-item" title="${t('perga')}">🐝 <span>${perga}</span></div>
    </div>
    <div class="hud-row">
      <div class="hud-item" title="${t('battles')}">
        ⚔️ <span>${battlesLeft}/${maxBattles}</span>
      </div>
      <div class="hud-item muted">
        ⏳ <span id="hud-battle-timer">${battlesLeft < maxBattles && resetAtMs ? formatDuration(resetAtMs - Date.now()) : t('full')}</span>
      </div>
      <div class="hud-item muted">
        🕒 <span id="hud-clock">${formatClock(new Date())}</span>
      </div>
    </div>
  `;

  // Обновление часов и таймера восстановления боёв каждую секунду
  const timerEl = document.getElementById('hud-battle-timer');
  const clockEl = document.getElementById('hud-clock');

  const intervalId = setInterval(() => {
    if (clockEl) {
      clockEl.textContent = formatClock(new Date());
    }
    if (timerEl) {
      if (battlesLeft < maxBattles && resetAtMs) {
        const diff = resetAtMs - Date.now();
        timerEl.textContent = diff > 0 ? formatDuration(diff) : '00:00:00';
      } else {
        timerEl.textContent = t('full');
      }
    }
  }, 1000);

  if (player) {
    setOnlineStatus(true);
    window.addEventListener('beforeunload', () => {
      clearInterval(intervalId);
      setOnlineStatus(false);
    });
  }

  return player;
}

export async function initGamePage() {
  const player = await getCurrentPlayer();
  return mountHud(player, { requireAuth: true });
}
