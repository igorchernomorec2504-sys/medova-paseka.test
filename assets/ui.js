import { supabase, getCurrentPlayer, setOnlineStatus, setSessionPlayerId } from './supabase.js';
import { calculateLevelState, syncPlayerLevel } from './levels.js';

const LANG_KEY = 'bp_lang';
const DEFAULT_MAX_BATTLES = 3;
const DRUID_MAX_BATTLES = 6;
const DEFAULT_REGEN_STEP_MS = 12 * 60 * 1000;
const SMALL_CUBE_REGEN_STEP_MS = 6 * 60 * 1000;
const BIG_CUBE_REGEN_STEP_MS = 5 * 60 * 1000;
const HP_REGEN_INTERVAL_MS = 60 * 1000;
const HP_REGEN_PCT = 0.1;

const hpSyncState = new Map();

const ALLOWED_BOTTOM_PAGES = [
  'game.html',
  'events.html',
  'account.html',
  'battles.html',
  'paseka.html',
  'history.html',
  'mail.html',
  'hive.html',
  'shop.html',
  'lavka.html',
  'home.html',
  'druid.html',
  'stats.html',
  'training.html'
];

const DICT = {
  ru: {
    gameTitle: '🐝 Пчелиные Войны 🐝',
    gameSub: 'Защити улей и укрепи рой',
    mail: 'Почта',
    home: 'Главная',
    chat: 'Чат',
    forum: 'Форум',
    accountLevels: 'Аккаунт и уровни',
    settings: 'Настройки',
    logout: 'Выход',
    footerCopy: 'Пчелиные Войны • Браузерная RPG',
    lvl: 'Ур.',
    hp: 'Здоровье',
    honey: 'Мёд',
    pollen: 'Пыльца',
    perga: 'Перга',
    battles: 'Бои',
    clock: 'Время',
    searchTitle: 'ПОИСК',
    searchHeroTitle: 'ПОИСК ПЕРСОНАЖА',
    searchHeroBtn: 'Героя',
    searchClanBtn: 'Клана (скоро)',
    searchBroBtn: 'Братства (скоро)',
    searchPlaceholder: 'Имя персонажа или ID...',
    searchBtn: 'Искать',
    searchBack: '← Назад к выбору',
    searchNotFound: 'Аккаунт не найден',
    attackAlert: '⚔️ На вас напали! Посмотреть в истории',
    hiveFullAlert: '🍯 Улей и добыча полны!',
    hiveReturnAlert: '🐝 Добыча готова к сбору!',
    questReadyAlert: '📋 Доступна награда за задание'
  },
  ua: {
    gameTitle: '🐝 Бджолині Війни 🐝',
    gameSub: 'Захисти вулик та зміцни рій',
    mail: 'Пошта',
    home: 'Головна',
    chat: 'Чат',
    forum: 'Форум',
    accountLevels: 'Акаунт і рівні',
    settings: 'Налаштування',
    logout: 'Вихід',
    footerCopy: 'Бджолині Війни • Браузерна RPG',
    lvl: 'Рів.',
    hp: 'Здоров’я',
    honey: 'Мед',
    pollen: 'Пилок',
    perga: 'Перга',
    battles: 'Бої',
    clock: 'Час',
    searchTitle: 'ПОШУК',
    searchHeroTitle: 'ПОШУК ПЕРСОНАЖА',
    searchHeroBtn: 'Героя',
    searchClanBtn: 'Клану (скоро)',
    searchBroBtn: 'Братства (скоро)',
    searchPlaceholder: 'Ім’я персонажа або ID...',
    searchBtn: 'Шукати',
    searchBack: '← Назад до вибору',
    searchNotFound: 'Акаунт не знайдено',
    attackAlert: '⚔️ На вас напали! Переглянути в історії',
    hiveFullAlert: '🍯 Вулик і видобуток повні!',
    hiveReturnAlert: '🐝 Видобуток готовий до збору!',
    questReadyAlert: '📋 Доступна нагорода за завдання'
  }
};

function toMs(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val <= 0) return 0;
    return val < 1e12 ? val * 1000 : val;
  }
  const str = String(val).trim();
  if (/^\d+$/.test(str)) {
    const num = Number(str);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return num < 1e12 ? num * 1000 : num;
  }
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseHpRegenMs(raw) {
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

export function formatHpRegenCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `+10% · ${m}:${s}`;
}

export async function syncPlayerHpRegen(player, nowMs = Date.now(), persist = true) {
  if (!player) {
    return { hpCur: 0, hpMax: 1, remainingMs: null, changed: false };
  }

  const hpMax = Math.max(1, Number(player.hp_max ?? player.max_hp ?? 100) || 100);
  let hpCur = Math.max(0, Math.min(hpMax, Number(player.hp_current ?? player.current_hp ?? hpMax) || 0));
  const pid = player.id;

  const entry = pid ? (hpSyncState.get(pid) || { nextMs: 0, busy: false }) : { nextMs: 0, busy: false };
  let nextMs = parseHpRegenMs(player.hp_regen_at) || entry.nextMs;
  let changed = false;

  if (hpCur >= hpMax) {
    if (hpCur !== hpMax || nextMs || player.hp_regen_at) {
      hpCur = hpMax;
      nextMs = 0;
      changed = true;
    }
  } else {
    if (!nextMs) {
      nextMs = nowMs + HP_REGEN_INTERVAL_MS;
      changed = true;
    }
    if (nowMs >= nextMs) {
      const intervals = Math.floor((nowMs - nextMs) / HP_REGEN_INTERVAL_MS) + 1;
      const heal = Math.max(1, Math.round(hpMax * HP_REGEN_PCT));
      hpCur = Math.min(hpMax, hpCur + intervals * heal);
      nextMs = hpCur >= hpMax ? 0 : nextMs + intervals * HP_REGEN_INTERVAL_MS;
      changed = true;
    }
  }

  const nextIso = nextMs > 0 ? new Date(nextMs).toISOString() : null;
  player.hp_current = hpCur;
  player.hp_max = hpMax;
  player.hp_regen_at = nextIso;

  if (pid) {
    hpSyncState.set(pid, { nextMs, busy: entry.busy });
  }

  if (persist && changed && pid && !entry.busy) {
    entry.busy = true;
    hpSyncState.set(pid, entry);
    try {
      const { data, error } = await supabase
        .from('players')
        .update({ hp_current: hpCur, hp_regen_at: nextIso })
        .eq('id', pid)
        .select('hp_current, hp_max, hp_regen_at')
        .maybeSingle();
      if (!error && data) {
        player.hp_current = data.hp_current ?? hpCur;
        player.hp_max = data.hp_max ?? hpMax;
        player.hp_regen_at = data.hp_regen_at ?? nextIso;
        entry.nextMs = parseHpRegenMs(player.hp_regen_at);
      }
    } catch (_) {
    } finally {
      entry.busy = false;
      hpSyncState.set(pid, entry);
    }
  }

  const remainingMs = hpCur >= hpMax ? null : Math.max(0, nextMs - nowMs);
  return { hpCur, hpMax, remainingMs, changed };
}

function readDruidFromPlayerRow(row) {
  if (!row || typeof row !== 'object') return null;
  const cubeExpiresAt = toMs(row.druid_cube_expires_at);
  const strExpiresAt = toMs(row.druid_str_expires_at);
  const defExpiresAt = toMs(row.druid_def_expires_at);
  const druidExpiresAt = toMs(row.druid_expires_at);
  const hasFlag = row.druid_active === true;

  if (
    cubeExpiresAt ||
    strExpiresAt ||
    defExpiresAt ||
    druidExpiresAt ||
    hasFlag ||
    row.druid_last_fight_tick_ms != null
  ) {
    return {
      cubeExpiresAt,
      strExpiresAt,
      defExpiresAt,
      druidExpiresAt,
      druidActive: hasFlag,
      fights: Number.isFinite(Number(row.druid_fights)) ? Number(row.druid_fights) : null,
      lastFightTickMs: Number(row.druid_last_fight_tick_ms) || 0
    };
  }
  return null;
}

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

function formatRegenCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function formatClock(date = new Date()) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function updateHudStats(nextPlayer) {
  if (!nextPlayer) return;

  const hpCur = nextPlayer.hp_current ?? nextPlayer.current_hp ?? nextPlayer.hp ?? 50;
  const hpMax = nextPlayer.hp_max ?? nextPlayer.max_hp ?? 50;
  const hpEl = document.getElementById('bp-hud-hp');
  if (hpEl) {
    hpEl.textContent = `${hpCur}/${hpMax}`;
  }

  const honeyEl = document.getElementById('bp-hud-honey');
  if (honeyEl && nextPlayer.honey !== undefined && nextPlayer.honey !== null) {
    honeyEl.textContent = String(nextPlayer.honey);
  }

  const pollenEl = document.getElementById('bp-hud-pollen');
  if (pollenEl && nextPlayer.pollen !== undefined && nextPlayer.pollen !== null) {
    pollenEl.textContent = String(nextPlayer.pollen);
  }

  const pergaEl = document.getElementById('bp-hud-perga');
  if (pergaEl && nextPlayer.perga !== undefined && nextPlayer.perga !== null) {
    pergaEl.textContent = String(nextPlayer.perga);
  }

  const lvlEl = document.getElementById('bp-hud-lvl');
  const expVal = nextPlayer.exp ?? nextPlayer.xp;
  if (lvlEl && expVal !== undefined && expVal !== null) {
    lvlEl.textContent = String(calculateLevelState(Number(expVal) || 0, getLang()).level);
  }
}

export function getLocalDruidBuffs(playerId) {
  if (!playerId) return null;
  try {
    const raw = localStorage.getItem(`bp_druid_buffs_${playerId}`);
    if (!raw) return null;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

export function saveLocalDruidBuffs(playerId, buffs) {
  if (!playerId || !buffs || typeof buffs !== 'object') return;
  try {
    localStorage.setItem(`bp_druid_buffs_${playerId}`, JSON.stringify(buffs));
  } catch (_) {}
}

export function getLocalBattleState(playerId) {
  if (!playerId) return null;
  try {
    const raw = localStorage.getItem(`bp_battle_state_${playerId}`);
    if (!raw) return null;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      battlesLeft:
        parsed.battlesLeft === undefined || parsed.battlesLeft === null
          ? null
          : Number(parsed.battlesLeft),
      nextRegenAt: parsed.nextRegenAt ? toMs(parsed.nextRegenAt) : null
    };
  } catch (_) {
    return null;
  }
}

export function saveLocalBattleState(playerId, battlesLeft, nextRegenAt) {
  if (!playerId) return;
  try {
    localStorage.setItem(
      `bp_battle_state_${playerId}`,
      JSON.stringify({
        battlesLeft,
        nextRegenAt: nextRegenAt || null
      })
    );
  } catch (_) {}
}

export function getBattleConfig(player, nowMs = Date.now(), cachedBuffs = null) {
  const buffs = cachedBuffs || getLocalDruidBuffs(player?.id);
  const cubeExp = Math.max(
    toMs(player?.druid_cube_expires_at),
    toMs(buffs?.cubeExpiresAt),
    toMs(buffs?.smallCubeExpiresAt),
    toMs(buffs?.bigCubeExpiresAt)
  );

  if (cubeExp > nowMs) {
    const bigExp = toMs(buffs?.bigCubeExpiresAt);
    const isBigOnly =
      bigExp > nowMs &&
      toMs(buffs?.smallCubeExpiresAt) <= nowMs &&
      toMs(player?.druid_cube_expires_at) <= nowMs;
    return {
      druid: true,
      cubeMode: isBigOnly ? 'big' : 'small',
      maxBattles: DRUID_MAX_BATTLES,
      regenStepMs: isBigOnly ? BIG_CUBE_REGEN_STEP_MS : SMALL_CUBE_REGEN_STEP_MS,
      buffs
    };
  }

  const flagActive =
    player?.druid_active === true ||
    buffs?.druidActive === true ||
    toMs(player?.druid_expires_at) > nowMs ||
    toMs(buffs?.druidExpiresAt) > nowMs;

  if (flagActive) {
    return {
      druid: true,
      cubeMode: 'druid',
      maxBattles: DRUID_MAX_BATTLES,
      regenStepMs: SMALL_CUBE_REGEN_STEP_MS,
      buffs
    };
  }

  return {
    druid: false,
    cubeMode: 'none',
    maxBattles: DEFAULT_MAX_BATTLES,
    regenStepMs: DEFAULT_REGEN_STEP_MS,
    buffs
  };
}

export function computeSyncedBattleState(player, nowMs = Date.now(), cachedBuffs = null) {
  const cfg = getBattleConfig(player, nowMs, cachedBuffs);
  const maxBattles = cfg.maxBattles;
  const regenStepMs = cfg.regenStepMs;

  const localState = player?.id ? getLocalBattleState(player.id) : null;
  const dbBattles =
    player?.battles_left === undefined || player?.battles_left === null
      ? null
      : Number(player.battles_left);
  const localBattles =
    localState?.battlesLeft !== null &&
    localState?.battlesLeft !== undefined &&
    Number.isFinite(localState.battlesLeft)
      ? localState.battlesLeft
      : null;

  let rawBattles = localBattles !== null ? localBattles : dbBattles;
  if (cfg.druid && dbBattles !== null && Number.isFinite(dbBattles)) {
    if (localBattles === null || (!localState?.nextRegenAt && dbBattles > localBattles)) {
      rawBattles = dbBattles;
    }
  }

  let battlesLeft =
    rawBattles === undefined || rawBattles === null
      ? maxBattles
      : Math.max(0, Math.min(maxBattles, Number(rawBattles) || 0));

  const dbReset = player?.battles_reset_at ? toMs(player.battles_reset_at) : null;
  let nextRegenAt =
    localState?.nextRegenAt && Number.isFinite(localState.nextRegenAt)
      ? localState.nextRegenAt
      : dbReset && Number.isFinite(dbReset)
        ? dbReset
        : null;

  let changed = false;

  if (battlesLeft >= maxBattles) {
    battlesLeft = maxBattles;
    if (nextRegenAt !== null) {
      nextRegenAt = null;
      changed = true;
    }
  } else {
    if (!nextRegenAt) {
      nextRegenAt = nowMs + regenStepMs;
      changed = true;
    }
    while (battlesLeft < maxBattles && nextRegenAt && nowMs >= nextRegenAt) {
      battlesLeft += 1;
      changed = true;
      if (battlesLeft >= maxBattles) {
        battlesLeft = maxBattles;
        nextRegenAt = null;
        break;
      }
      nextRegenAt += regenStepMs;
    }
  }

  if (player?.id) {
    saveLocalBattleState(player.id, battlesLeft, nextRegenAt);
  }

  return {
    cfg,
    maxBattles,
    regenStepMs,
    battlesLeft,
    nextRegenAt,
    changed
  };
}

export function refreshHudBattleDisplay(player, nowMs = Date.now(), cachedBuffs = null) {
  if (!player) return null;
  const state = computeSyncedBattleState(player, nowMs, cachedBuffs);
  const battlesEl = document.getElementById('bp-hud-battles');
  const regenEl = document.getElementById('bp-hud-regen');
  if (battlesEl) {
    battlesEl.textContent = `${state.battlesLeft}/${state.maxBattles}`;
  }
  if (regenEl) {
    regenEl.textContent =
      state.battlesLeft < state.maxBattles && state.nextRegenAt
        ? ` (${formatRegenCountdown(state.nextRegenAt - nowMs)})`
        : '';
  }
  return state;
}

async function syncDruidBuffsFromCloud(player) {
  const localBuffs = getLocalDruidBuffs(player?.id);
  if (!player?.id) return localBuffs;

  try {
    const { data: row, error: rowErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', player.id)
      .maybeSingle();

    if (!rowErr && row) {
      Object.assign(player, row);
      const fromCols = readDruidFromPlayerRow(row);
      if (fromCols) {
        const merged = { ...(localBuffs || {}), ...fromCols };
        saveLocalDruidBuffs(player.id, merged);
        return merged;
      }
    }
  } catch (_) {}

  try {
    const { data, error } = await supabase
      .from('player_history')
      .select('druid_buffs, created_at')
      .eq('player_id', player.id)
      .eq('kind', 'druid_buffs')
      .not('druid_buffs', 'is', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(1);

    if (!error && Array.isArray(data) && data.length > 0 && data[0].druid_buffs) {
      const parsed =
        typeof data[0].druid_buffs === 'string'
          ? JSON.parse(data[0].druid_buffs)
          : data[0].druid_buffs;
      if (parsed && typeof parsed === 'object') {
        saveLocalDruidBuffs(player.id, parsed);
        return parsed;
      }
    }
  } catch (_) {}

  return localBuffs;
}

function historySeenKey(playerId) {
  return `bp_history_seen_id_${playerId}`;
}

function questBannerDismissedKey(playerId) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `bp_quest_banner_closed_${playerId}_${y}-${m}-${d}`;
}

function getSeenHistoryId(playerId) {
  if (!playerId) return 0;
  try {
    return Number(localStorage.getItem(historySeenKey(playerId)) || 0) || 0;
  } catch (_) {
    return 0;
  }
}

export function markHistorySeen(playerId, latestId = 0) {
  if (!playerId) return;
  try {
    const prev = getSeenHistoryId(playerId);
    const nextVal = Math.max(prev, Number(latestId) || 0);
    if (nextVal > 0) {
      localStorage.setItem(historySeenKey(playerId), String(nextVal));
    }
  } catch (_) {}
}

function parseDetailsObj(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const p = JSON.parse(raw);
    return p && typeof p === 'object' ? p : {};
  } catch (_) {
    return {};
  }
}

function isIncomingAttackRow(row) {
  const kind = String(row?.kind || '').toLowerCase();
  const det = parseDetailsObj(row?.details);
  if (kind === 'incoming_attack') return true;
  if (kind === 'attack') return Boolean(det.incoming);
  return false;
}

function isHiveAlertRow(row) {
  const kind = String(row?.kind || '').toLowerCase();
  return kind === 'hive_full' || kind === 'hive_return';
}

async function fetchTopAlerts(player) {
  const result = {
    historyAlert: null,
    questReady: false
  };
  if (!player?.id) return result;

  const isHistoryPage = (window.location.pathname || '').toLowerCase().endsWith('/history.html');
  const isEventsPage = (window.location.pathname || '').toLowerCase().endsWith('/events.html');

  try {
    const { data: histRows, error } = await supabase
      .from('player_history')
      .select('id, kind, title, details, created_at')
      .eq('player_id', player.id)
      .order('id', { ascending: false })
      .limit(30);

    if (!error && Array.isArray(histRows) && histRows.length > 0) {
      // Только входящие атаки и полный улей/добыча (без battle и resource!)
      const alertRows = histRows.filter((r) => isIncomingAttackRow(r) || isHiveAlertRow(r));
      const maxId = alertRows.length
        ? Math.max(...alertRows.map((r) => Number(r.id) || 0))
        : 0;

      if (isHistoryPage) {
        if (maxId > 0) markHistorySeen(player.id, maxId);
      } else if (alertRows.length > 0) {
        const seenId = getSeenHistoryId(player.id);
        const unseenRows = alertRows.filter((r) => (Number(r.id) || 0) > seenId);
        if (unseenRows.length > 0) {
          const latest = unseenRows[0];
          if (isIncomingAttackRow(latest)) {
            result.historyAlert = { type: 'attack', latestId: maxId };
          } else if (String(latest.kind).toLowerCase() === 'hive_full') {
            result.historyAlert = { type: 'hive_full', latestId: maxId };
          } else {
            result.historyAlert = { type: 'hive_return', latestId: maxId };
          }
        }
      }

      if (!isEventsPage) {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const todayStr = `${y}-${m}-${d}`;
        const dismissed = localStorage.getItem(questBannerDismissedKey(player.id)) === '1';

        if (!dismissed) {
          const { data: questRows } = await supabase
            .from('player_quests')
            .select('quest_key, claimed')
            .eq('player_id', player.id);

          const claimedSet = new Set(
            (questRows || []).filter((r) => r.claimed && r.quest_key).map((r) => r.quest_key)
          );

          let flightMinToday = 0;
          for (const row of histRows) {
            if (row.created_at) {
              const dt = new Date(row.created_at);
              const rowDay = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
              if (rowDay !== todayStr) continue;
            }
            const match = String(row.title || '').match(/^(?:Поход пчелы|Похід бджоли)\s*\((\d+)\s*(?:мин|хв)\)/i);
            if (match) {
              flightMinToday += Math.max(0, Number(match[1]) || 0);
            }
          }
          const hasUnclaimedFlight30 =
            flightMinToday >= 30 && !claimedSet.has(`daily:${todayStr}:bee_flight_30m`);

          const levelState = calculateLevelState(Number(player.exp ?? player.xp ?? 0), getLang());
          const hasUnclaimedLevelReward =
            levelState.expToNext <= 0 && !claimedSet.has(`level:${levelState.level + 1}`);

          if (hasUnclaimedFlight30 || hasUnclaimedLevelReward) {
            result.questReady = true;
          }
        }
      }
    }
  } catch (_) {}

  return result;
}

function isAllowedForBottomNav(allowList = []) {
  const path = (window.location.pathname || '').toLowerCase();
  const list = (Array.isArray(allowList) && allowList.length ? allowList : ALLOWED_BOTTOM_PAGES).map(
    (item) => (item.endsWith('.html') ? item.toLowerCase() : `${item.toLowerCase()}.html`)
  );
  return list.some((file) => path.endsWith(`/${file}`) || path === `/${file}`);
}

export function mountHolidaySnow(options = {}) {
  const { enabled = true, count = 18 } = options;
  if (!enabled) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  if (!document.getElementById('bp-holiday-snow-styles')) {
    const style = document.createElement('style');
    style.id = 'bp-holiday-snow-styles';
    style.textContent = `
      #bp-holiday-snow {
        position: fixed;
        inset: 0;
        pointer-events: none;
        overflow: hidden;
        z-index: 60;
      }
      .bp-snowflake {
        position: absolute;
        top: -28px;
        color: rgba(235, 246, 255, 0.78);
        text-shadow: 0 0 6px rgba(130, 195, 255, 0.45);
        user-select: none;
        animation-name: bp-snow-fall, bp-snow-sway;
        animation-timing-function: linear, ease-in-out;
        animation-iteration-count: infinite, infinite;
      }
      @keyframes bp-snow-fall {
        0% { transform: translate3d(0, -24px, 0); }
        100% { transform: translate3d(0, 108vh, 0); }
      }
      @keyframes bp-snow-sway {
        0%, 100% { margin-left: -10px; }
        50% { margin-left: 12px; }
      }
    `;
    document.head.appendChild(style);
  }

  let layer = document.getElementById('bp-holiday-snow');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'bp-holiday-snow';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }

  if (layer.dataset.ready === '1') return;
  layer.dataset.ready = '1';

  const glyphs = ['❄', '❅', '✻', '·'];
  for (let i = 0; i < count; i += 1) {
    const flake = document.createElement('span');
    flake.className = 'bp-snowflake';
    flake.textContent = glyphs[i % glyphs.length];
    const size = 11 + ((i * 3) % 10);
    const left = ((i * 19 + 7) % 98);
    const fallSec = 7 + ((i * 5) % 8);
    const swaySec = 2.6 + ((i * 3) % 3);
    const delay = -((i * 1.7) % fallSec);
    flake.style.left = `${left}%`;
    flake.style.fontSize = `${size}px`;
    flake.style.opacity = String(0.35 + ((i % 5) * 0.12));
    flake.style.animationDuration = `${fallSec}s, ${swaySec}s`;
    flake.style.animationDelay = `${delay}s, ${delay * 0.5}s`;
    layer.appendChild(flake);
  }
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
      color: #e4ecf7;
      box-sizing: border-box;
    }
    .bp-hud-banner {
      text-align: center;
      padding: 8px 10px 6px;
      background: linear-gradient(180deg, #253246 0%, #1c2432 100%);
      border-bottom: 1px solid #283447;
    }
    .bp-hud-title-link {
      display: inline-block;
      font-size: 17px;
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
      font-size: 13px;
      color: #a9bacf;
      margin-top: 2px;
    }
    .bp-hud-alerts {
      display: flex;
      flex-direction: column;
      border-bottom: 1px solid #283447;
    }
    .bp-alert-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      font-size: 12px;
      font-weight: 700;
      background: #1b2838;
      border-bottom: 1px solid #26364a;
      color: #ffd55a;
    }
    .bp-alert-strip:last-child {
      border-bottom: none;
    }
    .bp-alert-strip.attack {
      background: linear-gradient(90deg, rgba(135, 28, 35, 0.65) 0%, rgba(44, 22, 32, 0.9) 100%);
      color: #ffd0d4;
    }
    .bp-alert-strip.quest {
      background: linear-gradient(90deg, rgba(133, 92, 18, 0.5) 0%, rgba(34, 46, 62, 0.9) 100%);
      color: #ffe699;
    }
    .bp-alert-link {
      flex: 1;
      text-align: center;
      color: inherit;
      text-decoration: underline;
    }
    .bp-alert-link:hover {
      color: #ffffff;
    }
    .bp-alert-close {
      background: none;
      border: none;
      color: #c5d4e8;
      font-size: 15px;
      font-weight: 700;
      line-height: 1;
      cursor: pointer;
      padding: 0 4px;
    }
    .bp-alert-close:hover {
      color: #ffffff;
    }
    .bp-hud-body {
      padding: 8px 10px;
      font-size: 13px;
    }
    .bp-hud-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 9px;
    }
    .bp-hud-row.time-search-row {
      margin-top: 6px;
      color: #b4c4d8;
      font-size: 12px;
      gap: 8px;
    }
    .bp-hud-search-trigger {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 2px 9px;
      border-radius: 6px;
      border: 1px solid #58789c;
      background: linear-gradient(180deg, #2b435e 0%, #19283a 100%);
      color: #ffd55a;
      font-size: 13px;
      cursor: pointer;
      line-height: 1.25;
    }
    .bp-hud-search-trigger:hover {
      background: linear-gradient(180deg, #375577 0%, #20344b 100%);
      border-color: #f6c445;
    }
    .bp-search-backdrop {
      position: fixed;
      inset: 0;
      z-index: 90;
      background: rgba(8, 12, 18, 0.75);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 12px;
    }
    .bp-search-backdrop.open {
      display: flex;
    }
    .bp-search-modal {
      width: 100%;
      max-width: 380px;
      background: #15202d;
      border: 1px solid #3c5675;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
    }
    .bp-search-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 12px;
      background: linear-gradient(180deg, #26394f 0%, #1a2737 100%);
      border-bottom: 1px solid #2e445d;
      color: #f6c445;
      font-weight: 700;
      font-size: 14px;
    }
    .bp-search-close {
      background: none;
      border: none;
      color: #cfe0f5;
      font-size: 18px;
      cursor: pointer;
      line-height: 1;
    }
    .bp-search-body {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .bp-search-choice {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: 10px 12px;
      border-radius: 7px;
      border: 1px solid #354e6b;
      background: #1c2b3d;
      color: #eef4fc;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .bp-search-choice:hover:not(:disabled) {
      border-color: #f6c445;
      color: #ffd55a;
    }
    .bp-search-choice:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .bp-search-input {
      width: 100%;
      padding: 9px 10px;
      border-radius: 7px;
      border: 1px solid #415e7e;
      background: #0f1721;
      color: #fff;
      font-size: 13px;
      box-sizing: border-box;
    }
    .bp-search-submit {
      width: 100%;
      padding: 9px 12px;
      border-radius: 7px;
      border: 1px solid #58b878;
      background: linear-gradient(180deg, #24593d 0%, #163826 100%);
      color: #d7ffe4;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .bp-search-err {
      min-height: 16px;
      font-size: 12px;
      color: #ff9aa2;
      text-align: center;
    }
    .bp-hud-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      font-weight: 600;
    }
    .bp-hud-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: inherit;
      text-decoration: none;
    }
    .bp-hud-link:hover {
      color: #ffd55a;
      text-decoration: underline;
    }
    .bp-hud-regen {
      color: #ffd55a;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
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
      padding: 0 5px;
      font-size: 11px;
      font-weight: 700;
      margin-left: 2px;
    }
    .bp-bottom-block {
      position: static;
      max-width: 480px;
      width: 100%;
      margin: 12px auto 0;
      background: #141922;
      border-top: 2px solid #f6c445;
      border-left: 1px solid #2b3546;
      border-right: 1px solid #2b3546;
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
    .bp-yellow-strip {
      height: 2px;
      width: 100%;
      background: #f6c445;
    }
    .bp-sticky-footer {
      padding: 8px 8px 10px;
      background: #141922;
      text-align: center;
      font-size: 11px;
      color: #8f9fb5;
    }
    .bp-sticky-footer-links {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: center;
      gap: 12px;
      margin-bottom: 4px;
    }
    .bp-footer-btn,
    .bp-footer-link {
      background: none;
      border: none;
      color: #c5d2e3;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      padding: 0;
      text-decoration: none;
    }
    .bp-footer-btn:hover,
    .bp-footer-btn.active,
    .bp-footer-link:hover {
      color: #f6c445;
      text-decoration: underline;
    }
  `;
  document.head.appendChild(style);
}

export async function getUnreadMailCount(playerId) {
  if (!playerId) return 0;
  try {
    const { data, error } = await supabase
      .from('messages')
      .select('id, from_player_id, to_player_id, is_read, deleted_by_sender, deleted_by_recipient')
      .eq('to_player_id', playerId)
      .eq('is_read', false);

    if (error || !Array.isArray(data)) return 0;
    return data.filter((m) => {
      if (m.from_player_id === playerId) return !m.deleted_by_sender;
      return !m.deleted_by_recipient;
    }).length;
  } catch (_) {
    return 0;
  }
}

export function mountBottomNav(options = {}) {
  const { hide = false, pages = ALLOWED_BOTTOM_PAGES, onLangChange = null } = options;
  ensureHudStyles();

  let wrapEl = document.getElementById('bp-bottom-block');
  const legacyEl = document.getElementById('bp-sticky-bottom') || document.getElementById('bp-bottom-nav');
  if (legacyEl) legacyEl.remove();

  if (hide || !isAllowedForBottomNav(pages)) {
    if (wrapEl) wrapEl.remove();
    return;
  }

  const prefix = basePrefix();
  const lang = getLang();
  const links = [
    { icon: '↩️', label: t('home'), href: `${prefix}game.html` },
    { icon: '✉️', label: t('mail'), href: `${prefix}pages/mail.html` },
    { icon: '💬', label: t('chat'), href: `${prefix}pages/chat.html` },
    { icon: '📌', label: t('forum'), href: `${prefix}pages/forum.html` },
    { icon: '👤', label: t('accountLevels'), href: `${prefix}account.html` }
  ];

  if (!wrapEl) {
    wrapEl = document.createElement('div');
    wrapEl.id = 'bp-bottom-block';
    wrapEl.className = 'bp-bottom-block';
  }

  wrapEl.innerHTML = `
    <nav class="bp-bottom-nav-list">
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
    </nav>
    <div class="bp-yellow-strip"></div>
    <footer class="bp-sticky-footer">
      <div class="bp-sticky-footer-links">
        <a class="bp-footer-link" href="${prefix}pages/settings.html">${t('settings')}</a>
        <button type="button" class="bp-footer-btn ${lang === 'ru' ? 'active' : ''}" data-bp-lang="ru">RU</button>
        <button type="button" class="bp-footer-btn ${lang === 'ua' ? 'active' : ''}" data-bp-lang="ua">UA</button>
        <button type="button" class="bp-footer-btn" id="bp-footer-logout">${t('logout')}</button>
      </div>
      <div>${t('footerCopy')}</div>
    </footer>
  `;

  const shell = document.querySelector('.page-shell');
  const legacyFooter = shell ? shell.querySelector('.footer-bar') : null;
  if (legacyFooter) {
    legacyFooter.remove();
  }

  if (shell) {
    shell.appendChild(wrapEl);
  } else if (!wrapEl.parentElement) {
    document.body.appendChild(wrapEl);
  }

  wrapEl.querySelectorAll('[data-bp-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextLang = btn.getAttribute('data-bp-lang');
      setLang(nextLang);
      if (typeof onLangChange === 'function') {
        onLangChange(nextLang);
      } else {
        window.location.reload();
      }
    });
  });

  const logoutBtn = wrapEl.querySelector('#bp-footer-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await setOnlineStatus(false);
      } catch (_) {}
      setSessionPlayerId(null);
      window.location.href = `${prefix}index.html`;
    });
  }
}

function renderAlertStrips(alerts, prefix) {
  const alertStrips = [];
  if (alerts?.historyAlert) {
    const type = alerts.historyAlert.type;
    const isAtk = type === 'attack';
    const text = isAtk
      ? t('attackAlert')
      : type === 'hive_full'
        ? t('hiveFullAlert')
        : t('hiveReturnAlert');
    const href = isAtk ? `${prefix}pages/history.html` : `${prefix}pages/paseka.html`;
    alertStrips.push(`
      <div class="bp-alert-strip ${isAtk ? 'attack' : ''}" data-alert-kind="history" data-latest-id="${alerts.historyAlert.latestId}">
        <a href="${href}" class="bp-alert-link" id="bp-alert-history-link">${text}</a>
        <button type="button" class="bp-alert-close" id="bp-alert-history-close" aria-label="Close">×</button>
      </div>
    `);
  }
  if (alerts?.questReady) {
    alertStrips.push(`
      <div class="bp-alert-strip quest" data-alert-kind="quest">
        <a href="${prefix}pages/events.html" class="bp-alert-link">${t('questReadyAlert')}</a>
        <button type="button" class="bp-alert-close" id="bp-alert-quest-close" aria-label="Close">×</button>
      </div>
    `);
  }
  return alertStrips.length ? `<div class="bp-hud-alerts">${alertStrips.join('')}</div>` : '';
}

async function findPlayerByQuery(rawQuery) {
  const q = String(rawQuery || '').trim();
  if (!q) return null;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
  if (isUuid) {
    const { data } = await supabase
      .from('players')
      .select('id, nickname, player_num')
      .eq('id', q)
      .maybeSingle();
    if (data) return data;
  }

  if (/^\d+$/.test(q)) {
    const num = Number(q);
    if (Number.isSafeInteger(num)) {
      const { data: byNum, error } = await supabase
        .from('players')
        .select('id, nickname, player_num')
        .eq('player_num', num)
        .maybeSingle();
      if (!error && byNum) return byNum;
    }
  }

  const { data: exactNick } = await supabase
    .from('players')
    .select('id, nickname, player_num')
    .ilike('nickname', q)
    .limit(1)
    .maybeSingle();
  if (exactNick) return exactNick;

  const { data: partialNick } = await supabase
    .from('players')
    .select('id, nickname, player_num')
    .ilike('nickname', `%${q}%`)
    .limit(1)
    .maybeSingle();
  return partialNick || null;
}

function mountSearchModal(prefix) {
  let backdrop = document.getElementById('bp-search-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'bp-search-backdrop';
    backdrop.className = 'bp-search-backdrop';
    document.body.appendChild(backdrop);
  }

  const close = () => backdrop.classList.remove('open');

  const renderMenu = () => {
    backdrop.innerHTML = `
      <div class="bp-search-modal" role="dialog" aria-modal="true">
        <div class="bp-search-head">
          <span>${t('searchTitle')}</span>
          <button type="button" class="bp-search-close" id="bp-search-x" aria-label="Close">×</button>
        </div>
        <div class="bp-search-body">
          <button type="button" class="bp-search-choice" id="bp-search-hero">
            <span>🐝 ${t('searchHeroBtn')}</span><span>&gt;&gt;</span>
          </button>
          <button type="button" class="bp-search-choice" disabled>
            <span>🚩 ${t('searchClanBtn')}</span><span>—</span>
          </button>
          <button type="button" class="bp-search-choice" disabled>
            <span>✊ ${t('searchBroBtn')}</span><span>—</span>
          </button>
        </div>
      </div>
    `;
    backdrop.querySelector('#bp-search-x')?.addEventListener('click', close);
    backdrop.querySelector('#bp-search-hero')?.addEventListener('click', renderHeroForm);
  };

  const renderHeroForm = () => {
    backdrop.innerHTML = `
      <div class="bp-search-modal" role="dialog" aria-modal="true">
        <div class="bp-search-head">
          <span>${t('searchHeroTitle')}</span>
          <button type="button" class="bp-search-close" id="bp-search-x" aria-label="Close">×</button>
        </div>
        <form class="bp-search-body" id="bp-search-hero-form">
          <input
            type="text"
            class="bp-search-input"
            id="bp-search-hero-input"
            placeholder="${t('searchPlaceholder')}"
            autocomplete="off"
          />
          <div class="bp-search-err" id="bp-search-hero-err"></div>
          <button type="submit" class="bp-search-submit">${t('searchBtn')}</button>
          <button type="button" class="bp-search-choice" id="bp-search-back">
            <span>${t('searchBack')}</span><span></span>
          </button>
        </form>
      </div>
    `;
    backdrop.querySelector('#bp-search-x')?.addEventListener('click', close);
    backdrop.querySelector('#bp-search-back')?.addEventListener('click', renderMenu);

    const form = backdrop.querySelector('#bp-search-hero-form');
    const input = backdrop.querySelector('#bp-search-hero-input');
    const errEl = backdrop.querySelector('#bp-search-hero-err');
    setTimeout(() => input?.focus(), 0);

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (errEl) errEl.textContent = '';
      const found = await findPlayerByQuery(input?.value || '');
      if (!found) {
        if (errEl) errEl.textContent = t('searchNotFound');
        return;
      }
      close();
      window.location.href = `${prefix}account.html?player_id=${encodeURIComponent(found.id)}`;
    });
  };

  if (!backdrop.dataset.bound) {
    backdrop.dataset.bound = '1';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
  }

  const openBtn = document.getElementById('bp-hud-search-open');
  if (openBtn && !openBtn.dataset.bound) {
    openBtn.dataset.bound = '1';
    openBtn.addEventListener('click', () => {
      renderMenu();
      backdrop.classList.add('open');
    });
  }
}

export async function mountHud(player, options = {}) {
  const {
    requireAuth = true,
    hideBottomNav = false,
    bottomNavPages = ALLOWED_BOTTOM_PAGES,
    holidaySnow = true,
    onLangChange = null
  } = options;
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
  mountHolidaySnow({ enabled: holidaySnow });

  let hudEl = document.getElementById('bp-sticky-hud');
  if (!hudEl) {
    hudEl = document.createElement('header');
    hudEl.id = 'bp-sticky-hud';
    hudEl.className = 'bp-sticky-hud';
    document.body.prepend(hudEl);
  }

  const rowBuffs = readDruidFromPlayerRow(player);
  let activeBuffs = {
    ...(getLocalDruidBuffs(player?.id) || {}),
    ...(rowBuffs || {})
  };
  if (player?.id && rowBuffs) {
    saveLocalDruidBuffs(player.id, activeBuffs);
  }

  const nowInit = Date.now();
  const syncedInit = computeSyncedBattleState(player, nowInit, activeBuffs);
  let maxBattles = syncedInit.maxBattles;
  let regenStepMs = syncedInit.regenStepMs;
  let battlesLeft = syncedInit.battlesLeft;
  let resetMs = syncedInit.nextRegenAt;

  if (player) {
    player = {
      ...player,
      battles_left: battlesLeft,
      battles_reset_at: resetMs ? new Date(resetMs).toISOString() : null
    };
  }

  const levelState = calculateLevelState(player?.exp ?? 0, lang);
  const nick = player?.nickname || 'Игрок';
  const hpText = `${player?.hp_current ?? 50}/${player?.hp_max ?? 50}`;
  const honey = player?.honey ?? 0;
  const pollen = player?.pollen ?? 0;
  const perga = player?.perga ?? 0;

  const regenText =
    battlesLeft < maxBattles && resetMs
      ? formatRegenCountdown(resetMs - Date.now())
      : '';

  hudEl.innerHTML = `
    <div class="bp-hud-banner">
      <a href="${prefix}game.html" class="bp-hud-title-link">${t('gameTitle')}</a>
      <div class="bp-hud-sub">${t('gameSub')}</div>
    </div>
    <div id="bp-hud-alerts-host"></div>
    <div class="bp-hud-body">
      <div class="bp-hud-row">
        <span class="bp-hud-item">
          <a href="${prefix}pages/mail.html" class="bp-hud-mail" id="bp-hud-mail-link" title="${t('mail')}">✉️</a>
          <a href="${prefix}account.html" class="bp-hud-nick">${nick}</a>
        </span>
        <span class="bp-hud-item" title="${t('lvl')}">
          <a href="${prefix}account.html" class="bp-hud-link">⭐ <span id="bp-hud-lvl">${levelState.level}</span></a>
        </span>
        <span class="bp-hud-item" title="${t('hp')}">
          <a href="${prefix}pages/stats.html" class="bp-hud-link">❤️ <span id="bp-hud-hp">${hpText}</span></a>
        </span>
        <span class="bp-hud-item" title="${t('honey')}">🍯 <span id="bp-hud-honey">${honey}</span></span>
        <span class="bp-hud-item" title="${t('pollen')}">🌼 <span id="bp-hud-pollen">${pollen}</span></span>
        <span class="bp-hud-item" title="${t('perga')}">🥖 <span id="bp-hud-perga">${perga}</span></span>
        <span class="bp-hud-item" title="${t('battles')}">
          <a href="${prefix}pages/battles.html" class="bp-hud-link">⚔️ <span id="bp-hud-battles">${battlesLeft}/${maxBattles}</span></a><span id="bp-hud-regen" class="bp-hud-regen">${regenText ? ` (${regenText})` : ''}</span>
        </span>
      </div>
      <div class="bp-hud-row time-search-row">
        <span class="bp-hud-item" title="${t('clock')}">🕒 <span id="bp-hud-clock">${formatClock(new Date())}</span></span>
        <button type="button" class="bp-hud-search-trigger" id="bp-hud-search-open" title="${t('searchTitle')}">📜🔍</button>
      </div>
    </div>
  `;

  mountSearchModal(prefix);
  mountBottomNav({ hide: hideBottomNav, pages: bottomNavPages, onLangChange });

  const clockEl = document.getElementById('bp-hud-clock');
  const battlesEl = document.getElementById('bp-hud-battles');
  const regenEl = document.getElementById('bp-hud-regen');

  if (window.__bpHudClockInterval) {
    clearInterval(window.__bpHudClockInterval);
  }
  window.__bpHudClockInterval = setInterval(async () => {
    const now = Date.now();
    if (clockEl) {
      clockEl.textContent = formatClock(new Date(now));
    }

    activeBuffs = {
      ...(getLocalDruidBuffs(player?.id) || {}),
      ...(readDruidFromPlayerRow(player) || {})
    };
    const tickState = computeSyncedBattleState(player, now, activeBuffs);
    maxBattles = tickState.maxBattles;
    regenStepMs = tickState.regenStepMs;
    battlesLeft = tickState.battlesLeft;
    resetMs = tickState.nextRegenAt;

    if (battlesEl) {
      battlesEl.textContent = `${battlesLeft}/${maxBattles}`;
    }
    if (regenEl) {
      regenEl.textContent =
        battlesLeft < maxBattles && resetMs
          ? ` (${formatRegenCountdown(resetMs - now)})`
          : '';
    }

    if (tickState.changed && player) {
      player.battles_left = battlesLeft;
      player.battles_reset_at = resetMs ? new Date(resetMs).toISOString() : null;
      supabase
        .from('players')
        .update({
          battles_left: battlesLeft,
          battles_reset_at: player.battles_reset_at
        })
        .eq('id', player.id)
        .then(() => {});
    }

    if (player) {
      const hpRes = await syncPlayerHpRegen(player, now, false);
      if (hpRes.changed) {
        updateHudStats(player);
        if (player.id) {
          supabase
            .from('players')
            .update({
              hp_current: player.hp_current,
              hp_regen_at: player.hp_regen_at
            })
            .eq('id', player.id)
            .then(() => {});
        }
      }
    }
  }, 1000);

  if (player) {
    if (syncedInit.changed) {
      supabase
        .from('players')
        .update({
          battles_left: battlesLeft,
          battles_reset_at: player.battles_reset_at
        })
        .eq('id', player.id)
        .then(() => {});
    }

    const [levelRes, buffsRes, mailRes, alertsRes] = await Promise.allSettled([
      syncPlayerLevel(player),
      syncDruidBuffsFromCloud(player),
      getUnreadMailCount(player.id),
      fetchTopAlerts(player)
    ]);

    const syncedPlayer = levelRes.status === 'fulfilled' && levelRes.value ? levelRes.value : player;
    const buffs = buffsRes.status === 'fulfilled' ? buffsRes.value : null;
    const unreadCount = mailRes.status === 'fulfilled' ? mailRes.value : 0;
    const alerts = alertsRes.status === 'fulfilled' ? alertsRes.value : { historyAlert: null, questReady: false };

    player = { ...player, ...syncedPlayer };
    if (buffs) activeBuffs = { ...activeBuffs, ...buffs };

    await syncPlayerHpRegen(player, Date.now(), true);
    updateHudStats(player);
    refreshHudBattleDisplay(player, Date.now(), activeBuffs);

    const mailLink = document.getElementById('bp-hud-mail-link');
    if (mailLink) {
      mailLink.innerHTML = `✉️${unreadCount > 0 ? `<span class="bp-hud-badge">${unreadCount}</span>` : ''}`;
    }

    const alertsHost = document.getElementById('bp-hud-alerts-host');
    if (alertsHost) {
      alertsHost.innerHTML = renderAlertStrips(alerts, prefix);

      const histCloseBtn = alertsHost.querySelector('#bp-alert-history-close');
      const histLinkEl = alertsHost.querySelector('#bp-alert-history-link');
      if (histCloseBtn && player?.id) {
        histCloseBtn.addEventListener('click', () => {
          markHistorySeen(player.id, alerts.historyAlert?.latestId || 0);
          histCloseBtn.closest('.bp-alert-strip')?.remove();
        });
      }
      if (histLinkEl && player?.id) {
        histLinkEl.addEventListener('click', () => {
          markHistorySeen(player.id, alerts.historyAlert?.latestId || 0);
        });
      }

      const questCloseBtn = alertsHost.querySelector('#bp-alert-quest-close');
      if (questCloseBtn && player?.id) {
        questCloseBtn.addEventListener('click', () => {
          try {
            localStorage.setItem(questBannerDismissedKey(player.id), '1');
          } catch (_) {}
          questCloseBtn.closest('.bp-alert-strip')?.remove();
        });
      }
    }

    try {
      setOnlineStatus(true);
    } catch (_) {}
    window.addEventListener('beforeunload', () => {
      clearInterval(window.__bpHudClockInterval);
      try {
        setOnlineStatus(false);
      } catch (_) {}
    });
  }

  return player;
}

export async function initGamePage(options = {}) {
  let player = null;
  try {
    player = await getCurrentPlayer();
  } catch (_) {}
  return mountHud(player, options);
}
