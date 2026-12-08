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

export async function initGamePage(options = {}) {
  const { requireAuth = true } = options;
  const prefix = basePrefix();
  const player = await getCurrentPlayer();

  if (!player && requireAuth) {
    window.location.href = `${prefix}index.html`;
    return null;
  }

  if (player?.lang) {
    setLang(player.lang);
  }

  if (player) {
    setOnlineStatus(true);
    window.addEventListener('beforeunload', () => {
      setOnlineStatus(false);
    });
  }

  return player;
}
