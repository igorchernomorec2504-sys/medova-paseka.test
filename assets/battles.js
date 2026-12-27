import { supabase } from './supabase.js';
import { initGamePage, mountHud, getLang, updateHudStats } from './ui.js';
import { calculateLevelState } from './levels.js';

const DEFAULT_MAX_BATTLES = 3;
const DRUID_MAX_BATTLES = 6;
const DEFAULT_REGEN_MS = 12 * 60 * 1000;
const SMALL_CUBE_REGEN_MS = 6 * 60 * 1000;
const BIG_CUBE_REGEN_MS = 5 * 60 * 1000;
const STRIKES_PER_SIDE = 3;
const PVP_MIN_LEVEL = 6; // С 1 по 5 уровень PvP между игроками запрещён
const IMG_DIR = '../images';

export const BATTLE_QUEST_TARGET = 5;

export const BATTLE_QUEST_REWARDS_BY_LVL = {
  9: {
    wasp: { honey: 1750, pollen: 0, perga: 0 },
    hornet: { honey: 2375, pollen: 0, perga: 0 },
    beetle: { honey: 2837, pollen: 0, perga: 0 },
    combo: { honey: 5000, pollen: 65, perga: 15 }
  }
};

export const LEVEL_UP_REWARDS = {
  10: { honey: 1909, pollen: 75, perga: 27 }
};

export function getDayKey(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getBattleQuestKey(mercType, dayKey = getDayKey()) {
  return `battle_win:${mercType}:${dayKey}`;
}

export function getBattleComboKey(dayKey = getDayKey()) {
  return `battle_combo_3of3:${dayKey}`;
}

export async function claimBattleQuest(client, playerId, level, mercType, currentBalances) {
  const dayKey = getDayKey(Date.now());
  const questKey = getBattleQuestKey(mercType, dayKey);
  const tier = BATTLE_QUEST_REWARDS_BY_LVL[level] || BATTLE_QUEST_REWARDS_BY_LVL[9];
  const reward = tier?.[mercType];
  if (!reward) return { ok: false, reason: 'no_reward' };

  const { data: row, error: readErr } = await client
    .from('player_quests')
    .select('*')
    .eq('player_id', playerId)
    .eq('quest_key', questKey)
    .maybeSingle();

  if (readErr) return { ok: false, reason: readErr.message };

  const target = Number(row?.target) || BATTLE_QUEST_TARGET;
  const progress = Number(row?.progress) || 0;
  if (!row || progress < target || row.claimed) {
    return { ok: false, reason: 'not_ready' };
  }

  const { error: qErr } = await client
    .from('player_quests')
    .update({ claimed: true, updated_at: new Date().toISOString() })
    .eq('player_id', playerId)
    .eq('quest_key', questKey)
    .eq('claimed', false);

  if (qErr) return { ok: false, reason: qErr.message };

  const nextBalances = {
    honey: Math.max(0, Math.floor(Number(currentBalances?.honey ?? 0))) + reward.honey,
    pollen: Math.max(0, Math.floor(Number(currentBalances?.pollen ?? 0))) + reward.pollen,
    perga: Math.max(0, Math.floor(Number(currentBalances?.perga ?? 0))) + reward.perga
  };

  const { error: pErr } = await client
    .from('players')
    .update(nextBalances)
    .eq('id', playerId);

  if (pErr) return { ok: false, reason: pErr.message };
  return { ok: true, reward, nextBalances };
}

export async function claimBattleCombo3of3(client, playerId, level, currentBalances) {
  const dayKey = getDayKey(Date.now());
  const keys = ['wasp', 'hornet', 'beetle'].map((t) => getBattleQuestKey(t, dayKey));
  const comboKey = getBattleComboKey(dayKey);

  const { data: rows, error: readErr } = await client
    .from('player_quests')
    .select('quest_key, claimed')
    .eq('player_id', playerId)
    .in('quest_key', [...keys, comboKey]);

  if (readErr) return { ok: false, reason: readErr.message };

  const byKey = new Map((rows || []).map((r) => [r.quest_key, r]));
  const allClaimed = keys.every((k) => Boolean(byKey.get(k)?.claimed));
  const comboClaimed = Boolean(byKey.get(comboKey)?.claimed);
  if (!allClaimed || comboClaimed) {
    return { ok: false, reason: 'not_ready' };
  }

  const tier = BATTLE_QUEST_REWARDS_BY_LVL[level] || BATTLE_QUEST_REWARDS_BY_LVL[9];
  const reward = tier.combo;

  const { error: qErr } = await client.from('player_quests').upsert(
    {
      player_id: playerId,
      quest_key: comboKey,
      progress: 3,
      target: 3,
      claimed: true,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'player_id,quest_key' }
  );

  if (qErr) return { ok: false, reason: qErr.message };

  const nextBalances = {
    honey: Math.max(0, Math.floor(Number(currentBalances?.honey ?? 0))) + reward.honey,
    pollen: Math.max(0, Math.floor(Number(currentBalances?.pollen ?? 0))) + reward.pollen,
    perga: Math.max(0, Math.floor(Number(currentBalances?.perga ?? 0))) + reward.perga
  };

  const { error: pErr } = await client
    .from('players')
    .update(nextBalances)
    .eq('id', playerId);

  if (pErr) return { ok: false, reason: pErr.message };
  return { ok: true, reward, nextBalances };
}

// Награда мёда за наёмников (1 ур: 30–50, 2 ур: 50–100 и дальше по возрастающей)
const MERC_HONEY_RANGE_BY_LVL = {
  1: [30, 50],
  2: [50, 100],
  3: [80, 140],
  4: [120, 190],
  5: [160, 250],
  6: [210, 320],
  7: [270, 400],
  8: [340, 490],
  9: [420, 590],
  10: [510, 700]
};

const EQUIP_CATALOG = {
  wep_1: { ru: 'Жало новичка', ua: 'Жало новачка', str: 1, def: 0, dex: 2, luck: 1 },
  wep_3: { ru: 'Острый стилет', ua: 'Гострий стилет', str: 4, def: 0, dex: 2, luck: 2 },
  wep_5: { ru: 'Янтарный меч', ua: 'Бурштиновий меч', str: 6, def: 1, dex: 3, luck: 2 },
  wep_7: { ru: 'Клинок пасечника', ua: 'Клинок пасічника', str: 10, def: 2, dex: 5, luck: 4 },
  wep_10: { ru: 'Королевское жало', ua: 'Королівське жало', str: 15, def: 7, dex: 8, luck: 6 },

  arm_1: { ru: 'Тканевый панцирь', ua: 'Тканинний панцир', str: 0, def: 4, dex: 1, luck: 1 },
  arm_3: { ru: 'Восковая броня', ua: 'Воскова броня', str: 1, def: 8, dex: 2, luck: 3 },
  arm_5: { ru: 'Хитиновый доспех', ua: 'Хітиновий обладунок', str: 3, def: 10, dex: 2, luck: 3 },
  arm_10: { ru: 'Броня улья', ua: 'Броня вулика', str: 5, def: 10, dex: 6, luck: 7 },

  hel_1: { ru: 'Лёгкий капюшон', ua: 'Легкий каптур', str: 1, def: 1, dex: 0, luck: 0 },
  hel_4: { ru: 'Шлем разведчика', ua: 'Шолом розвідника', str: 3, def: 2, dex: 1, luck: 0 },
  hel_8: { ru: 'Венец роя', ua: 'Вінець рою', str: 7, def: 3, dex: 8, luck: 10 },

  shd_1: { ru: 'Сотовый щит', ua: 'Стільниковий щит', str: 0, def: 1, dex: 0, luck: 0 },
  shd_5: { ru: 'Тяжёлый щит', ua: 'Важкий щит', str: 2, def: 1, dex: 1, luck: -3 },
  shd_9: { ru: 'Бастион пасеки', ua: 'Бастіон пасіки', str: 4, def: 10, dex: 3, luck: -5 }
};

const EQUIP_SLOTS = [
  { key: 'weapon', ico: '⚔️', ru: 'Оружие', ua: 'Зброя' },
  { key: 'armor', ico: '🛡️', ru: 'Доспех', ua: 'Обладунок' },
  { key: 'helmet', ico: '🪖', ru: 'Шлем', ua: 'Шолом' },
  { key: 'shield', ico: '🔰', ru: 'Щит', ua: 'Щит' }
];

const MERC_EQUIP_TIERS = {
  weapon: [
    { minLvl: 10, id: 'wep_10' },
    { minLvl: 7, id: 'wep_7' },
    { minLvl: 5, id: 'wep_5' },
    { minLvl: 3, id: 'wep_3' },
    { minLvl: 1, id: 'wep_1' }
  ],
  armor: [
    { minLvl: 10, id: 'arm_10' },
    { minLvl: 5, id: 'arm_5' },
    { minLvl: 3, id: 'arm_3' },
    { minLvl: 1, id: 'arm_1' }
  ],
  helmet: [
    { minLvl: 8, id: 'hel_8' },
    { minLvl: 4, id: 'hel_4' },
    { minLvl: 1, id: 'hel_1' }
  ],
  shield: [
    { minLvl: 9, id: 'shd_9' },
    { minLvl: 5, id: 'shd_5' },
    { minLvl: 1, id: 'shd_1' }
  ]
};

const I18N = {
  ru: {
    secHead: 'Арена',
    subCap: 'Выберите соперника для схватки',
    search: 'Поиск',
    byLvl: 'По уровню',
    equal: 'Ровня',
    younger: 'Младшие',
    older: 'Старшие',
    attackBtn: 'Напасть',
    nextBtn: '⚔️ Следующий',
    backListBtn: '↩️ К списку соперников',
    backArenaBtn: '🛡️ К списку соперников',
    detailsBtn: '📋 Детали',
    charsBtn: '📊 Характеристики',
    equipBtn: '🎒 Экипировка',
    summaryBtn: '∑ Итог',
    charsPageTitle: 'ХАРАКТЕРИСТИКИ',
    equipPageTitle: 'ЭКИПИРОВКА',
    emptySlot: 'Пусто',
    youLbl: 'Ты',
    oppLbl: 'Соперник',
    winTitle: 'Ты победил',
    lossTitle: 'Ты проиграл',
    drawTitle: 'Ничья',
    reasonDmg: 'Причина — Победитель нанёс больше урона',
    reasonNoHp: 'Причина — У проигравшего не осталось здоровья',
    reasonDraw: 'Причина — Равный урон',
    rewardLbl: 'Награда:',
    lossLbl: 'Потеря:',
    chestSavedHoney: 'Шкатулка защитила мёд от разворовывания',
    dmgLbl: 'Нанесённый урон:',
    hpLbl: 'Осталось здоровья:',
    detailsLbl: 'ДЕТАЛИ (ДО 3 РАУНДОВ)',
    roundLbl: 'Раунд',
    expWord: 'опыта',
    fameWord: 'славы',
    honeyWord: 'мёда',
    pollenWord: 'пыльцы',
    pergaWord: 'перги',
    noBattles: 'Попытки боя закончились. Ждём восстановления.',
    noPlayers: 'Соперников выбранного уровня пока нет.',
    pvpBelow5Blocked: 'С 1 по 5 уровень нападения между игроками запрещены.',
    fullBattles: 'Полный запас',
    nextBattleIn: '+1 бой через',
    waspName: 'Оса',
    waspDesc: 'Наёмник (слабее тебя на 70%). В награду — мёд.',
    hornetName: 'Шершень',
    hornetDesc: 'Наёмник (слабее тебя на 60%). В награду — пыльца и мёд.',
    beetleName: 'Жук',
    beetleDesc: 'Наёмник (слабее тебя на 50%). В награду — перга и мёд.'
  },
  ua: {
    secHead: 'Арена',
    subCap: 'Оберіть суперника для сутички',
    search: 'Пошук',
    byLvl: 'За рівнем',
    equal: 'Рівня',
    younger: 'Молодші',
    older: 'Старші',
    attackBtn: 'Напасти',
    nextBtn: '⚔️ Наступний',
    backListBtn: '↩️ До списку суперників',
    backArenaBtn: '🛡️ До списку суперників',
    detailsBtn: '📋 Деталі',
    charsBtn: '📊 Характеристики',
    equipBtn: '🎒 Екіпірування',
    summaryBtn: '∑ Підсумок',
    charsPageTitle: 'ХАРАКТЕРИСТИКИ',
    equipPageTitle: 'ЕКІПІРУВАННЯ',
    emptySlot: 'Порожньо',
    youLbl: 'Ти',
    oppLbl: 'Суперник',
    winTitle: 'Ти переміг',
    lossTitle: 'Ти програв',
    drawTitle: 'Нічия',
    reasonDmg: 'Причина — Переможець завдав більше шкоди',
    reasonNoHp: 'Причина — У того, хто програв, не залишилось здоров’я',
    reasonDraw: 'Причина — Рівна шкода',
    rewardLbl: 'Нагорода:',
    lossLbl: 'Втрата:',
    chestSavedHoney: 'Скринька захистила мед від розкрадання',
    dmgLbl: 'Завдана шкода:',
    hpLbl: 'Залишилось здоров’я:',
    detailsLbl: 'ДЕТАЛІ (ДО 3 РАУНДІВ)',
    roundLbl: 'Раунд',
    expWord: 'досвіду',
    fameWord: 'слави',
    honeyWord: 'меду',
    pollenWord: 'пилку',
    pergaWord: 'перги',
    noBattles: 'Спроби бою закінчились. Чекаємо відновлення.',
    noPlayers: 'Суперників обраного рівня поки немає.',
    pvpBelow5Blocked: 'З 1 по 5 рівень напади між гравцями заборонені.',
    fullBattles: 'Повний запас',
    nextBattleIn: '+1 бій через',
    waspName: 'Оса',
    waspDesc: 'Найманець (слабший за тебе на 70%). У нагороду — мед.',
    hornetName: 'Шершень',
    hornetDesc: 'Найманець (слабший за тебе на 60%). У нагороду — пилок і мед.',
    beetleName: 'Жук',
    beetleDesc: 'Найманець (слабший за тебе на 50%). У нагороду — перга і мед.'
  }
};

let player = await initGamePage({ requireAuth: true });
if (!player) throw new Error('Unauthorized');

const buffKey = `bp_druid_buffs_${player.id}`;
const battleStateKey = `bp_battle_state_${player.id}`;
const lastBonusKey = `bp_last_battle_bonus_${player.id}`;
const myHomeKey = `bp_home_state_${player.id}`;
const myInvKey = `bp_inventory_state_${player.id}`;
let druidState = {};
let myHomeState = { fenceLvl: 0, chestExpiresAt: 0 };
let myEquipped = {};
const opponentHomeCache = new Map();
const opponentEquipCache = new Map();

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

function isActiveTs(val, nowMs = Date.now()) {
  return toMs(val) > nowMs;
}

function readDruidFromPlayerRow(row) {
  if (!row || typeof row !== 'object') return null;
  const cubeExpiresAt = toMs(row.druid_cube_expires_at);
  const strExpiresAt = toMs(row.druid_str_expires_at);
  const defExpiresAt = toMs(row.druid_def_expires_at);
  const druidExpiresAt = toMs(row.druid_expires_at);
  const lastTick = Number(row.druid_last_fight_tick_ms);
  const hasAny =
    cubeExpiresAt > 0 ||
    strExpiresAt > 0 ||
    defExpiresAt > 0 ||
    druidExpiresAt > 0 ||
    row.druid_active === true ||
    (Number.isFinite(lastTick) && lastTick > 0);
  if (!hasAny) return null;
  return {
    cubeExpiresAt,
    strExpiresAt,
    defExpiresAt,
    druidExpiresAt,
    fights: Number.isFinite(Number(row.druid_fights)) ? Number(row.druid_fights) : null,
    lastFightTickMs: Number.isFinite(lastTick) ? lastTick : 0
  };
}

function randInt(min, max) {
  const a = Math.min(min, max);
  const b = Math.max(min, max);
  return Math.floor(a + Math.random() * (b - a + 1));
}

function rollMercHoneyByLevel(lvl) {
  const clamped = Math.max(1, Math.floor(Number(lvl) || 1));
  if (MERC_HONEY_RANGE_BY_LVL[clamped]) {
    const [minH, maxH] = MERC_HONEY_RANGE_BY_LVL[clamped];
    return randInt(minH, maxH);
  }
  const extra = clamped - 10;
  return randInt(510 + extra * 90, 700 + extra * 120);
}

function applyMercSpread15to20(baseVal) {
  const val = Math.max(1, Number(baseVal) || 1);
  const pct = 0.15 + Math.random() * 0.05;
  const sign = Math.random() < 0.5 ? -1 : 1;
  return Math.max(1, Math.round(val * (1 + sign * pct)));
}

function isPvpMode(mode) {
  return mode === 'equal' || mode === 'younger' || mode === 'older';
}

function canAttackOpponent(attackerLvl, targetLvl, mode) {
  if (!isPvpMode(mode)) return true;
  return Number(attackerLvl) >= PVP_MIN_LEVEL && Number(targetLvl) >= PVP_MIN_LEVEL;
}

function getMercAutoEquipped(lvl) {
  const targetLvl = Math.max(1, Math.floor(Number(lvl) || 1));
  const out = {};
  for (const slot of ['weapon', 'armor', 'helmet', 'shield']) {
    const tiers = MERC_EQUIP_TIERS[slot] || [];
    const picked = tiers.find((t) => targetLvl >= t.minLvl) || tiers[tiers.length - 1];
    out[slot] = picked ? picked.id : null;
  }
  return out;
}

function formatEquipName(itemId, lang, emptyLabel) {
  if (!itemId) return emptyLabel;
  const entry = EQUIP_CATALOG[itemId];
  if (!entry) return String(itemId);
  return entry[lang] || entry.ru || String(itemId);
}

function loadLocalDruidState() {
  try {
    const raw = localStorage.getItem(buffKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (_) {}
  return {};
}

function loadLastBattleBonus() {
  try {
    const raw = localStorage.getItem(lastBonusKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

function saveLastBattleBonus(summary) {
  try {
    localStorage.setItem(lastBonusKey, JSON.stringify(summary));
  } catch (_) {}
}

function loadLocalEquipped(targetId) {
  try {
    const raw = localStorage.getItem(`bp_inventory_state_${targetId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.equipped && typeof parsed.equipped === 'object') {
      return parsed.equipped;
    }
  } catch (_) {}
  return null;
}

async function loadPlayerEquippedFromCloud(targetId, isSelf = false) {
  const localEq = loadLocalEquipped(targetId);
  if (!isSelf && opponentEquipCache.has(targetId)) {
    return opponentEquipCache.get(targetId);
  }
  if (!targetId) return localEq || {};

  try {
    const { data, error } = await supabase
      .from('player_history')
      .select('details, id')
      .eq('player_id', targetId)
      .eq('kind', 'inventory_state')
      .order('id', { ascending: false })
      .limit(1);

    if (!error && Array.isArray(data) && data.length > 0 && data[0].details) {
      const det =
        typeof data[0].details === 'string'
          ? JSON.parse(data[0].details)
          : data[0].details;
      if (det?.equipped && typeof det.equipped === 'object') {
        if (isSelf) {
          try {
            localStorage.setItem(myInvKey, JSON.stringify({ equipped: det.equipped, bag: det.bag || {} }));
          } catch (_) {}
        } else {
          opponentEquipCache.set(targetId, det.equipped);
        }
        return det.equipped;
      }
    }
  } catch (_) {}

  const fallback = localEq || {};
  if (!isSelf) opponentEquipCache.set(targetId, fallback);
  return fallback;
}

function computeEquipBonuses(equippedObj) {
  const out = { str: 0, def: 0, dex: 0, luck: 0 };
  for (const itemId of Object.values(equippedObj || {})) {
    const st = itemId ? EQUIP_CATALOG[itemId] : null;
    if (!st) continue;
    out.str += Number(st.str) || 0;
    out.def += Number(st.def) || 0;
    out.dex += Number(st.dex) || 0;
    out.luck += Number(st.luck) || 0;
  }
  return out;
}

function loadLocalHomeState(targetId) {
  try {
    const raw = localStorage.getItem(`bp_home_state_${targetId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        fenceLvl: Math.max(0, Number(parsed.fenceLvl) || 0),
        chestExpiresAt: toMs(parsed.chestExpiresAt)
      };
    }
  } catch (_) {}
  return null;
}

async function loadPlayerHomeFromCloud(targetId, isSelf = false) {
  const localSt = loadLocalHomeState(targetId);
  if (!isSelf && opponentHomeCache.has(targetId)) {
    return opponentHomeCache.get(targetId);
  }
  if (!targetId) return localSt || { fenceLvl: 0, chestExpiresAt: 0 };

  try {
    const { data, error } = await supabase
      .from('player_history')
      .select('details, id')
      .eq('player_id', targetId)
      .eq('kind', 'home_state')
      .order('id', { ascending: false })
      .limit(1);

    if (!error && Array.isArray(data) && data.length > 0 && data[0].details) {
      const det =
        typeof data[0].details === 'string'
          ? JSON.parse(data[0].details)
          : data[0].details;
      if (det?.home) {
        const st = {
          fenceLvl: Math.max(0, Number(det.home.fenceLvl) || 0),
          chestExpiresAt: toMs(det.home.chestExpiresAt)
        };
        if (isSelf) {
          try {
            localStorage.setItem(myHomeKey, JSON.stringify({ ...det.home, ...st }));
          } catch (_) {}
        } else {
          opponentHomeCache.set(targetId, st);
        }
        return st;
      }
    }
  } catch (_) {}

  const fallback = localSt || { fenceLvl: 0, chestExpiresAt: 0 };
  if (!isSelf) opponentHomeCache.set(targetId, fallback);
  return fallback;
}

function applyFenceToDefense(baseDef, fenceLvl) {
  const lvl = Math.max(0, Number(fenceLvl) || 0);
  const flat = lvl * 4;
  const pct = lvl * 2;
  const totalDef = Math.round((baseDef + flat) * (1 + pct / 100));
  return {
    totalDef,
    fenceBonus: totalDef - baseDef,
    fenceLvl: lvl
  };
}

function isHoneyChestActive(homeSt, nowMs = Date.now()) {
  return toMs(homeSt?.chestExpiresAt) > nowMs;
}

function loadLocalBattleState() {
  try {
    const raw = localStorage.getItem(battleStateKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          battlesLeft:
            parsed.battlesLeft === undefined || parsed.battlesLeft === null
              ? null
              : Number(parsed.battlesLeft),
          nextRegenAt: parsed.nextRegenAt ? toMs(parsed.nextRegenAt) : null
        };
      }
    }
  } catch (_) {}
  return { battlesLeft: null, nextRegenAt: null };
}

function saveLocalBattleState(leftVal, resetMsVal) {
  try {
    localStorage.setItem(
      battleStateKey,
      JSON.stringify({
        battlesLeft: leftVal,
        nextRegenAt: resetMsVal || null
      })
    );
  } catch (_) {}
}

async function syncDruidStateFromCloud() {
  druidState = loadLocalDruidState();
  if (!player?.id) return druidState;

  try {
    const { data: row, error: rowErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', player.id)
      .maybeSingle();

    if (!rowErr && row) {
      player = { ...player, ...row };
      const fromCols = readDruidFromPlayerRow(row);
      if (fromCols) {
        druidState = { ...druidState, ...fromCols };
        try {
          localStorage.setItem(buffKey, JSON.stringify(druidState));
        } catch (_) {}
      }
    }
  } catch (_) {}

  return druidState;
}

function getBattleLimits(nowMs = Date.now()) {
  const cubeExp = Math.max(
    toMs(druidState?.cubeExpiresAt),
    toMs(player?.druid_cube_expires_at)
  );
  const bigExp = toMs(druidState?.bigCubeExpiresAt);
  const smallExp = toMs(druidState?.smallCubeExpiresAt);

  if (cubeExp > nowMs || smallExp > nowMs) {
    return { druid: true, maxBattles: DRUID_MAX_BATTLES, regenMs: SMALL_CUBE_REGEN_MS };
  }
  if (bigExp > nowMs) {
    return { druid: true, maxBattles: DRUID_MAX_BATTLES, regenMs: BIG_CUBE_REGEN_MS };
  }
  if (
    player?.druid_active === true ||
    isActiveTs(player?.druid_expires_at, nowMs) ||
    isActiveTs(druidState?.druidExpiresAt, nowMs)
  ) {
    return { druid: true, maxBattles: DRUID_MAX_BATTLES, regenMs: SMALL_CUBE_REGEN_MS };
  }
  return { druid: false, maxBattles: DEFAULT_MAX_BATTLES, regenMs: DEFAULT_REGEN_MS };
}

function getDruidStatBonuses(baseStr, baseDef, nowMs = Date.now()) {
  const strActive =
    isActiveTs(player?.druid_str_expires_at, nowMs) ||
    isActiveTs(druidState?.strExpiresAt, nowMs) ||
    isActiveTs(druidState?.smallStrExpiresAt, nowMs) ||
    isActiveTs(druidState?.bigStrExpiresAt, nowMs);
  const defActive =
    isActiveTs(player?.druid_def_expires_at, nowMs) ||
    isActiveTs(druidState?.defExpiresAt, nowMs) ||
    isActiveTs(druidState?.smallDefExpiresAt, nowMs) ||
    isActiveTs(druidState?.bigDefExpiresAt, nowMs);

  return {
    strBonus: strActive ? Math.max(1, Math.round(baseStr * 0.35)) : 0,
    defBonus: defActive ? Math.max(1, Math.round(baseDef * 0.35)) : 0
  };
}

function resolvePlayerLevel(p) {
  const expLvl = calculateLevelState(Number(p?.exp ?? p?.xp ?? 0), 'ru').level;
  const dbLvl = Number(p?.level ?? 0);
  if (Number.isFinite(dbLvl) && dbLvl > 0) {
    return Math.max(dbLvl, expLvl);
  }
  return Math.max(1, expLvl);
}

function getBracketLevel(mode, baseLvl) {
  if (mode === 'younger') return Math.max(1, baseLvl - 1);
  if (mode === 'older') return baseLvl + 1;
  return Math.max(1, baseLvl);
}

const heroLvl = resolvePlayerLevel(player);
let selectedLvl = heroLvl;
let currentMode = null;
let rollSeed = 1;
let isAttacking = false;

await syncDruidStateFromCloud();
myHomeState = await loadPlayerHomeFromCloud(player.id, true);
myEquipped = await loadPlayerEquippedFromCloud(player.id, true);

const initLimits = getBattleLimits(Date.now());
const localInit = loadLocalBattleState();

const dbLeft =
  player.battles_left === undefined || player.battles_left === null
    ? null
    : Number(player.battles_left);
const dbReset = player.battles_reset_at ? toMs(player.battles_reset_at) : null;

let battlesLeft =
  localInit.battlesLeft !== null && Number.isFinite(localInit.battlesLeft)
    ? Math.max(0, Math.min(initLimits.maxBattles, localInit.battlesLeft))
    : dbLeft !== null && Number.isFinite(dbLeft)
      ? Math.max(0, Math.min(initLimits.maxBattles, dbLeft))
      : initLimits.maxBattles;

let nextRegenAt =
  localInit.nextRegenAt && Number.isFinite(localInit.nextRegenAt)
    ? localInit.nextRegenAt
    : dbReset && Number.isFinite(dbReset)
      ? dbReset
      : null;

saveLocalBattleState(battlesLeft, nextRegenAt);

let viewMode = 'arena';
let showDetails = false;
let lastBattle = null;
let lastBattleBonus = loadLastBattleBonus();
let playerAvatarUrl = '';
let pvpPool = [];
let pvpIndex = 0;
let myNameSafe = 'Герой';

const arenaImg = document.getElementById('arena-img');
const arenaFallback = document.getElementById('arena-fallback');
arenaFallback.style.display = 'none';

const revealArenaBanner = () => {
  arenaFallback.style.display = 'none';
  arenaImg.classList.add('is-loaded');
};

const showArenaIfDecoded = () => {
  if (arenaImg.decode) {
    arenaImg.decode().then(revealArenaBanner).catch(revealArenaBanner);
  } else {
    revealArenaBanner();
  }
};

if (arenaImg.complete && arenaImg.naturalWidth > 0) {
  showArenaIfDecoded();
} else {
  arenaImg.addEventListener('load', showArenaIfDecoded, { once: true });
}

arenaImg.addEventListener('error', () => {
  arenaImg.style.display = 'none';
  arenaFallback.style.display = 'block';
}, { once: true });

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderOppNameHtml(name, oppId, kind) {
  if (kind === 'pvp' && oppId) {
    return `<a class="opp-profile-link" href="../account.html?player_id=${encodeURIComponent(oppId)}">${esc(name)}</a>`;
  }
  return esc(name);
}

function numVal(obj, keys, fallback) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      const n = Number(obj[k]);
      if (Number.isFinite(n)) return n;
    }
  }
  return fallback;
}

function formatMmSs(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatStatWithBonus(baseVal, bonusVal) {
  const b = Math.max(0, Math.floor(Number(baseVal) || 0));
  const bonus = Math.floor(Number(bonusVal) || 0);
  if (bonus > 0) return `${b}+${bonus}`;
  if (bonus < 0) return `${b}${bonus}`;
  return `${b}`;
}

function buildMeSnapshot(me) {
  return {
    baseStr: me.baseStr,
    strBonus: me.strBonus,
    baseDef: me.baseDef,
    defBonus: me.defBonus,
    baseAgi: me.baseAgi,
    agiBonus: me.agiBonus,
    baseLuck: me.baseLuck,
    luckBonus: me.luckBonus,
    vitality: me.vitality
  };
}

function buildOppSnapshot(opp) {
  return {
    baseStr: opp.baseStr,
    bonusStr: opp.bonusStr ?? 0,
    baseDef: opp.baseDef,
    bonusDef: opp.bonusDef ?? 0,
    baseAgi: opp.baseAgi,
    bonusAgi: opp.bonusAgi ?? 0,
    baseLuck: opp.baseLuck ?? 0,
    bonusLuck: opp.bonusLuck ?? 0,
    vitality: opp.vitality
  };
}

async function syncBattleRegen(nowMs = Date.now(), persistIfChanged = false) {
  druidState = loadLocalDruidState();
  const { maxBattles, regenMs } = getBattleLimits(nowMs);
  let changed = false;

  if (battlesLeft > maxBattles) {
    battlesLeft = maxBattles;
    changed = true;
  }

  if (battlesLeft >= maxBattles) {
    battlesLeft = maxBattles;
    if (nextRegenAt !== null) {
      nextRegenAt = null;
      changed = true;
    }
  } else {
    if (!nextRegenAt) {
      nextRegenAt = nowMs + regenMs;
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
      nextRegenAt += regenMs;
    }
  }

  saveLocalBattleState(battlesLeft, nextRegenAt);

  player = {
    ...player,
    battles_left: battlesLeft,
    battles_reset_at: nextRegenAt ? new Date(nextRegenAt).toISOString() : null
  };

  if (changed && persistIfChanged) {
    const { error } = await supabase
      .from('players')
      .update({
        battles_left: battlesLeft,
        battles_reset_at: nextRegenAt ? new Date(nextRegenAt).toISOString() : null
      })
      .eq('id', player.id);
    if (error) {
      console.warn('Ошибка синхронизации регенерации боёв:', error.message);
    }
  }

  return changed;
}

function updateRegenHudText() {
  const lang = getLang();
  const d = I18N[lang] || I18N.ru;
  const { maxBattles } = getBattleLimits(Date.now());
  const statusEl = document.getElementById('lbl-regen-status');
  const timerEl = document.getElementById('val-regen-timer');
  if (statusEl && timerEl) {
    statusEl.textContent = `⚔️ ${lang === 'ua' ? 'Бої' : 'Бои'}: ${battlesLeft}/${maxBattles}`;
    if (battlesLeft >= maxBattles || !nextRegenAt) {
      timerEl.textContent = d.fullBattles;
    } else {
      const rem = Math.max(0, nextRegenAt - Date.now());
      timerEl.textContent = `${d.nextBattleIn} ${formatMmSs(rem)}`;
    }
  }

  const topBattlesEl = document.getElementById('bp-hud-battles');
  const topRegenEl = document.getElementById('bp-hud-regen');
  if (topBattlesEl) {
    topBattlesEl.textContent = `${battlesLeft}/${maxBattles}`;
  }
  if (topRegenEl) {
    topRegenEl.textContent =
      battlesLeft < maxBattles && nextRegenAt
        ? ` (${formatMmSs(Math.max(0, nextRegenAt - Date.now()))})`
        : '';
  }
}

function getHeroStats(p, applyBonuses = true, equippedObj = myEquipped) {
  const lvl = resolvePlayerLevel(p);
  const baseStr = Math.max(1, numVal(p, ['strength', 'attack', 'atk', 'str'], 5));
  const baseDef = Math.max(0, numVal(p, ['defense'], 0));
  const baseAgi = Math.max(1, numVal(p, ['speed', 'agility', 'dexterity', 'agi'], 5));
  const baseLuck = Math.max(0, numVal(p, ['luck', 'fortune'], 0));
  const hpMax = Math.max(50, numVal(p, ['hp_max', 'max_hp'], 50 + lvl * 25));
  const vitality = Math.max(
    1,
    numVal(p, ['vitality', 'endurance', 'stamina'], Math.round(hpMax / 10))
  );
  const maxHpByVitality = vitality * 10;
  const hpCur = Math.max(1, Math.min(maxHpByVitality, numVal(p, ['hp_current', 'current_hp', 'hp'], maxHpByVitality)));

  const druidBonuses = applyBonuses ? getDruidStatBonuses(baseStr, baseDef, Date.now()) : { strBonus: 0, defBonus: 0 };
  const eqBonuses = applyBonuses ? computeEquipBonuses(equippedObj) : { str: 0, def: 0, dex: 0, luck: 0 };

  const strBonus = druidBonuses.strBonus + eqBonuses.str;
  const defBonus = druidBonuses.defBonus + eqBonuses.def;
  const agiBonus = eqBonuses.dex;
  const luckBonus = eqBonuses.luck;

  return {
    lvl,
    baseStr,
    baseDef,
    baseAgi,
    baseLuck,
    vitality,
    strBonus,
    defBonus,
    agiBonus,
    luckBonus,
    str: Math.max(1, baseStr + strBonus),
    def: Math.max(0, baseDef + defBonus),
    agi: Math.max(1, baseAgi + agiBonus),
    luck: Math.max(0, baseLuck + luckBonus),
    hpCur,
    hpMax: maxHpByVitality
  };
}

async function loadPlayerAvatar() {
  const direct = player.avatar_url || player.photo_url || player.avatar || '';
  if (direct) {
    playerAvatarUrl = String(direct);
    return;
  }
  try {
    const { data } = await supabase
      .from('player_avatars')
      .select('avatar_url, url, image_url')
      .eq('player_id', player.id)
      .limit(1)
      .maybeSingle();
    if (data) {
      playerAvatarUrl = String(data.avatar_url || data.url || data.image_url || '');
    }
  } catch (_) {}
}

async function addFame(delta = 1, nextPlayerFame = null) {
  const safeDelta = Math.max(0, Math.floor(Number(delta) || 0));
  if (safeDelta <= 0) return 0;

  const { data: questRow } = await supabase
    .from('player_quests')
    .select('progress')
    .eq('player_id', player.id)
    .eq('quest_key', 'stat:fame')
    .maybeSingle();

  const baseFame = Math.max(
    0,
    Math.floor(Number(player?.fame ?? 0)),
    Math.floor(Number(questRow?.progress ?? 0))
  );
  const nextFame =
    nextPlayerFame !== null && Number.isFinite(Number(nextPlayerFame))
      ? Math.max(baseFame, Math.floor(Number(nextPlayerFame)))
      : baseFame + safeDelta;

  await supabase.from('player_quests').upsert(
    {
      player_id: player.id,
      quest_key: 'stat:fame',
      progress: nextFame,
      target: 999999,
      claimed: false,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'player_id,quest_key' }
  );

  return nextFame;
}

async function recordMercBattleQuestWin(mercType, battleId, nowMs = Date.now()) {
  if (!player?.id || !['wasp', 'hornet', 'beetle'].includes(mercType)) return null;

  const guardKey = `bw_quest_counted_${battleId}`;
  try {
    if (sessionStorage.getItem(guardKey)) return null;
    sessionStorage.setItem(guardKey, '1');
  } catch (_) {}

  const dayKey = getDayKey(nowMs);
  const questKey = getBattleQuestKey(mercType, dayKey);

  try {
    const { data: existing, error: readErr } = await supabase
      .from('player_quests')
      .select('progress, target, claimed')
      .eq('player_id', player.id)
      .eq('quest_key', questKey)
      .maybeSingle();

    if (readErr) {
      console.warn('Ошибка чтения квеста боя:', readErr.message);
      return null;
    }

    const target = Number(existing?.target) || BATTLE_QUEST_TARGET;
    const currentProgress = Math.max(0, Math.floor(Number(existing?.progress ?? 0)));
    const nextProgress = Math.min(target, currentProgress + 1);

    const { data, error } = await supabase
      .from('player_quests')
      .upsert(
        {
          player_id: player.id,
          quest_key: questKey,
          progress: nextProgress,
          target,
          claimed: Boolean(existing?.claimed),
          updated_at: new Date(nowMs).toISOString()
        },
        { onConflict: 'player_id,quest_key' }
      )
      .select('*')
      .single();

    if (error) {
      console.warn('Ошибка записи квеста боя в Supabase:', error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.warn('Исключение при обновлении квеста боя:', err);
    return null;
  }
}

async function saveHistory({ targetPlayerId = player.id, kind, resType = null, amount = 0, title, details = null }) {
  if (!targetPlayerId) return;
  await supabase.from('player_history').insert({
    player_id: targetPlayerId,
    kind,
    res_type: resType,
    amount,
    title,
    details: typeof details === 'string' ? details : JSON.stringify(details || {})
  });
}

function randFactor(min, max) {
  return min + Math.random() * (max - min);
}

async function getCurrentOpponentSpec(lang, meStats = null) {
  if (!currentMode) return null;
  const d = I18N[lang] || I18N.ru;
  const me = meStats || getHeroStats(player, true, myEquipped);

  const buildMercRelativeSpec = ({ mercType, name, desc, avatarUrl, glyph, statRatio }) => {
    const mercLvl = heroLvl;
    const mercEq = getMercAutoEquipped(mercLvl);
    const eqBonus = computeEquipBonuses(mercEq);

    const baseS = Math.max(1, Math.round(me.baseStr * statRatio));
    const baseD = Math.max(0, Math.round(me.baseDef * statRatio));
    const baseA = Math.max(1, Math.round(me.baseAgi * statRatio));
    const baseL = Math.max(0, Math.round(me.baseLuck * statRatio));
    const targetVitality = Math.max(1, Math.round(me.vitality * statRatio));
    const targetHp = targetVitality * 10;

    return {
      id: null,
      kind: 'merc',
      mercType,
      name,
      lvl: mercLvl,
      desc,
      avatarUrl,
      placeholderGlyph: glyph,
      placeholderSub: name,
      equipped: mercEq,
      baseStr: baseS,
      bonusStr: eqBonus.str,
      baseDef: baseD,
      bonusDef: eqBonus.def,
      baseAgi: baseA,
      bonusAgi: eqBonus.dex,
      baseLuck: baseL,
      bonusLuck: eqBonus.luck,
      vitality: targetVitality,
      str: Math.max(1, baseS + eqBonus.str),
      def: Math.max(0, baseD + eqBonus.def),
      agi: Math.max(1, baseA + eqBonus.dex),
      luck: Math.max(0, baseL + eqBonus.luck),
      hpMax: targetHp,
      honey: 0,
      honeyChestProtected: false
    };
  };

  if (currentMode === 'merc_wasp') {
    return buildMercRelativeSpec({
      mercType: 'wasp',
      name: d.waspName,
      desc: d.waspDesc,
      avatarUrl: '',
      glyph: '🐝',
      statRatio: 0.3
    });
  }

  if (currentMode === 'merc_hornet') {
    return buildMercRelativeSpec({
      mercType: 'hornet',
      name: d.hornetName,
      desc: d.hornetDesc,
      avatarUrl: `${IMG_DIR}/hornet.png`,
      glyph: '🐝',
      statRatio: 0.4
    });
  }

  if (currentMode === 'merc_beetle') {
    return buildMercRelativeSpec({
      mercType: 'beetle',
      name: d.beetleName,
      desc: d.beetleDesc,
      avatarUrl: `${IMG_DIR}/shuk.png`,
      glyph: '🪲',
      statRatio: 0.5
    });
  }

  if (pvpPool.length > 0) {
    const op = pvpPool[pvpIndex % pvpPool.length];
    const opEq = await loadPlayerEquippedFromCloud(op.id, false);
    const opStats = getHeroStats(op, true, opEq);
    const opHome = await loadPlayerHomeFromCloud(op.id, false);
    const opName = op.nickname || op.username || `Игрок #${op.player_num || ''}`;

    const rolledS = Math.max(1, Math.round(opStats.baseStr * randFactor(0.92, 1.08)));
    const rolledD = Math.max(0, Math.round(opStats.baseDef * randFactor(0.92, 1.08)));
    const fenceApplied = applyFenceToDefense(rolledD, opHome.fenceLvl);
    const rolledA = Math.max(1, Math.round(opStats.baseAgi * randFactor(0.92, 1.08)));
    const rolledL = Math.max(0, opStats.baseLuck);
    const finalHp = opStats.vitality * 10;

    return {
      id: op.id,
      kind: 'pvp',
      mercType: null,
      name: opName,
      lvl: opStats.lvl,
      desc: `${lang === 'ua' ? 'Суперник рівня' : 'Соперник уровня'} ${opStats.lvl}`,
      avatarUrl: op.avatar_url || op.photo_url || op.avatar || '',
      placeholderGlyph: '🛡️',
      placeholderSub: `${lang === 'ua' ? 'Рів.' : 'Ур.'} ${opStats.lvl}`,
      equipped: opEq,
      baseStr: rolledS,
      bonusStr: opStats.strBonus,
      baseDef: fenceApplied.totalDef,
      bonusDef: opStats.defBonus + fenceApplied.fenceBonus,
      baseAgi: rolledA,
      bonusAgi: opStats.agiBonus,
      baseLuck: rolledL,
      bonusLuck: opStats.luckBonus,
      vitality: opStats.vitality,
      str: Math.max(1, rolledS + opStats.strBonus),
      def: Math.max(0, fenceApplied.totalDef + opStats.defBonus),
      agi: Math.max(1, rolledA + opStats.agiBonus),
      luck: Math.max(0, rolledL + opStats.luckBonus),
      hpMax: finalHp,
      honey: Math.max(0, Math.floor(Number(op.honey ?? 0))),
      honeyChestProtected: isHoneyChestActive(opHome, Date.now())
    };
  }

  return null;
}

export function resolveBattleResult({ myHp, oppHp, myTotalDmg, oppTotalDmg, d }) {
  if (oppHp <= 0 && myHp > 0) {
    return { status: 'win', won: true, reason: d.reasonNoHp };
  }
  if (myHp <= 0 && oppHp > 0) {
    return { status: 'loss', won: false, reason: d.reasonNoHp };
  }
  if (myTotalDmg > oppTotalDmg) {
    return { status: 'win', won: true, reason: d.reasonDmg };
  }
  if (oppTotalDmg > myTotalDmg) {
    return { status: 'loss', won: false, reason: d.reasonDmg };
  }
  return { status: 'draw', won: false, reason: d.reasonDraw };
}

function runThreeStrikeExchange(me, opp, lang) {
  const d = I18N[lang] || I18N.ru;
  const rounds = [];
  let myTotalDmg = 0;
  let oppTotalDmg = 0;

  let myHp = Math.max(1, me.hpCur);
  let oppHp = Math.max(10, opp.hpMax);

  const myCritChance = Math.min(
    0.4,
    Math.max(0.03, 0.05 + me.luck * 0.008 + Math.max(0, me.agi - opp.agi) * 0.004)
  );

  for (let r = 1; r <= STRIKES_PER_SIDE; r++) {
    const isCrit = Math.random() < myCritChance;
    const critMult = isCrit ? 1.25 : 1;
    const rawMyPower = Math.max(1, Math.round(me.str * (0.85 + Math.random() * 0.35) * critMult));
    const rawMyDmg = Math.max(1, rawMyPower - Math.round(opp.def * 0.25));
    const actualMyDmg = Math.min(oppHp, rawMyDmg);
    myTotalDmg += actualMyDmg;
    oppHp = Math.max(0, oppHp - actualMyDmg);

    const meText =
      lang === 'ua'
        ? `${myNameSafe} завдав ${actualMyDmg} шкоди${isCrit ? ' (крит)' : ''}`
        : `${myNameSafe} нанёс ${actualMyDmg} урона${isCrit ? ' (крит)' : ''}`;

    if (oppHp <= 0) {
      rounds.push({
        roundNum: r,
        meText,
        oppText: lang === 'ua' ? `${opp.name} вибув із бою (0 HP)` : `${opp.name} выбыл из боя (0 HP)`
      });
      break;
    }

    const rawOppPower = Math.max(1, Math.round(opp.str * (0.85 + Math.random() * 0.35)));
    const rawOppDmg = Math.max(1, rawOppPower - Math.round(me.def * 0.25));
    const actualOppDmg = Math.min(myHp, rawOppDmg);
    oppTotalDmg += actualOppDmg;
    myHp = Math.max(0, myHp - actualOppDmg);

    const oppText =
      lang === 'ua'
        ? `${opp.name} завдав ${actualOppDmg} шкоди`
        : `${opp.name} нанёс ${actualOppDmg} урона`;

    rounds.push({ roundNum: r, meText, oppText });

    if (myHp <= 0) {
      break;
    }
  }

  const resolved = resolveBattleResult({
    myHp,
    oppHp,
    myTotalDmg,
    oppTotalDmg,
    d
  });

  return {
    status: resolved.status,
    won: resolved.won,
    reason: resolved.reason,
    myTotalDmg,
    oppTotalDmg,
    finalMyHp: Math.max(0, myHp),
    oppHp: Math.max(0, oppHp),
    rounds
  };
}

async function handleAttack() {
  if (isAttacking) return;
  isAttacking = true;

  try {
    await syncDruidStateFromCloud();
    await syncBattleRegen(Date.now(), false);
    if (battlesLeft <= 0) {
      await renderAll({ skipHudReload: true });
      return;
    }

    const lang = getLang();
    const d = I18N[lang] || I18N.ru;
    myHomeState = await loadPlayerHomeFromCloud(player.id, true);
    myEquipped = await loadPlayerEquippedFromCloud(player.id, true);
    const me = getHeroStats(player, true, myEquipped);
    const opp = await getCurrentOpponentSpec(lang, me);
    if (!opp) return;

    if (!canAttackOpponent(me.lvl, opp.lvl, currentMode)) {
      await renderAll({ skipHudReload: true });
      return;
    }

    const nowMs = Date.now();
    const battleId = `${nowMs}_${opp.kind}_${opp.mercType || opp.id || 'pvp'}`;
    const { maxBattles, regenMs } = getBattleLimits(nowMs);
    const nextBattlesLeft = Math.max(0, battlesLeft - 1);
    const nextResetMs =
      nextBattlesLeft < maxBattles
        ? nextRegenAt && nextRegenAt > nowMs
          ? nextRegenAt
          : nowMs + regenMs
        : null;
    const nextResetIso = nextResetMs ? new Date(nextResetMs).toISOString() : null;

    myNameSafe = player.nickname || player.username || (lang === 'ua' ? 'Ти' : 'Ты');

    const duel = runThreeStrikeExchange(me, opp, lang);

    const bonusStr = Math.max(0, me.str - me.baseStr);
    const bonusDef = Math.max(0, me.def - me.baseDef);
    const bonusAgi = Math.max(0, me.agi - me.baseAgi);
    const bonusLuck = Math.max(0, me.luck - me.baseLuck);
    const bonusSummary = {
      battleId,
      oppName: opp.name,
      won: duel.status === 'win',
      str: bonusStr,
      def: bonusDef,
      agi: bonusAgi,
      luck: bonusLuck,
      total: bonusStr + bonusDef + bonusAgi + bonusLuck,
      createdAt: nowMs
    };
    saveLastBattleBonus(bonusSummary);
    lastBattleBonus = bonusSummary;

    const curHoney = Math.max(0, Math.floor(Number(player.honey ?? 0)));
    const curPollen = Math.max(0, Math.floor(Number(player.pollen ?? 0)));
    const curPerga = Math.max(0, Math.floor(Number(player.perga ?? 0)));
    const curExp = Math.max(0, Math.floor(Number(player.exp ?? player.xp ?? 0)));
    const curFame = Math.max(0, Math.floor(Number(player.fame ?? 0)));

    let honeyDelta = 0;
    let pollenDelta = 0;
    let pergaDelta = 0;
    let xpDelta = 0;
    let fameDelta = 0;
    let chestProtectedLoss = false;

    if (duel.status === 'win') {
      if (opp.kind === 'merc') {
        if (opp.mercType === 'wasp') {
          honeyDelta = randInt(400, 550);
        } else if (opp.mercType === 'hornet') {
          honeyDelta = randInt(550, 890);
          pollenDelta = applyMercSpread15to20(1);
        } else if (opp.mercType === 'beetle') {
          honeyDelta = randInt(890, 1230);
          pergaDelta = applyMercSpread15to20(1);
        }

        if (me.lvl <= 5) {
          xpDelta = Math.random() < 0.7 ? 1 : 0;
        }
      } else {
        const stolenHoney = Math.floor(Math.max(0, opp.honey) * 0.1);
        honeyDelta = opp.honeyChestProtected ? 0 : stolenHoney;
        pollenDelta = Math.random() < 0.5 ? 1 : 0;
        if (opp.lvl > me.lvl) {
          xpDelta = Math.random() < 0.999 ? 2 : 1;
        } else if (opp.lvl === me.lvl) {
          xpDelta = Math.random() < 0.7 ? 1 : 0;
          fameDelta = 1;
        }
      }
    } else if (duel.status === 'loss') {
      if (isHoneyChestActive(myHomeState, nowMs)) {
        honeyDelta = 0;
        chestProtectedLoss = true;
      } else {
        honeyDelta = -Math.floor(curHoney * 0.01);
      }
      pollenDelta = -Math.floor(curPollen * 0.01);
    }

    const nextHoney = Math.max(0, curHoney + honeyDelta);
    const nextPollen = Math.max(0, curPollen + pollenDelta);
    const nextPerga = Math.max(0, curPerga + pergaDelta);
    const nextExp = Math.max(0, curExp + xpDelta);
    const nextFame = Math.max(0, curFame + fameDelta);

    const nextTotalWins = Math.max(0, Math.floor(Number(player.total_wins ?? 0))) + (duel.status === 'win' ? 1 : 0);
    const nextTotalLosses = Math.max(0, Math.floor(Number(player.total_losses ?? 0))) + (duel.status === 'loss' ? 1 : 0);
    const nextTotalHoneyLooted =
      Math.max(0, Math.floor(Number(player.total_honey_looted ?? 0))) + (honeyDelta > 0 ? honeyDelta : 0);
    const nextTotalPollenLooted =
      Math.max(0, Math.floor(Number(player.total_pollen_looted ?? 0))) + (pollenDelta > 0 ? pollenDelta : 0);
    const nextTotalPergaLooted =
      Math.max(0, Math.floor(Number(player.total_perga_looted ?? 0))) + (pergaDelta > 0 ? pergaDelta : 0);

    battlesLeft = nextBattlesLeft;
    nextRegenAt = nextResetMs;
    saveLocalBattleState(battlesLeft, nextRegenAt);

    const updatePayload = {
      hp_current: Math.max(1, duel.finalMyHp),
      honey: nextHoney,
      pollen: nextPollen,
      perga: nextPerga,
      exp: nextExp,
      fame: nextFame,
      battles_left: battlesLeft,
      battles_reset_at: nextResetIso,
      total_wins: nextTotalWins,
      total_losses: nextTotalLosses,
      total_honey_looted: nextTotalHoneyLooted,
      total_pollen_looted: nextTotalPollenLooted,
      total_perga_looted: nextTotalPergaLooted
    };

    const { data: updated, error: updateError } = await supabase
      .from('players')
      .update(updatePayload)
      .eq('id', player.id)
      .select('*')
      .single();

    if (updateError) {
      console.warn('Ошибка сохранения боя в players:', updateError.message);
    }

    player = {
      ...(updated || player),
      ...updatePayload
    };

    if (opp.kind === 'pvp' && opp.id && duel.status === 'win' && !opp.honeyChestProtected && honeyDelta > 0) {
      const nextOppHoney = Math.max(0, opp.honey - honeyDelta);
      await supabase.from('players').update({ honey: nextOppHoney }).eq('id', opp.id);
    }

    updateHudStats(player);

    if (fameDelta > 0) await addFame(fameDelta, nextFame);

    if (duel.status === 'win' && opp.kind === 'merc' && opp.mercType) {
      await recordMercBattleQuestWin(opp.mercType, battleId, nowMs);
    }

    const summaryParts = [];
    if (duel.status === 'win') {
      if (xpDelta > 0) summaryParts.push(`${xpDelta} ${d.expWord}`);
      if (fameDelta > 0) summaryParts.push(`${fameDelta} ${d.fameWord}`);
      if (honeyDelta > 0) summaryParts.push(`${honeyDelta} ${d.honeyWord}`);
      if (pollenDelta > 0) summaryParts.push(`${pollenDelta} ${d.pollenWord}`);
      if (pergaDelta > 0) summaryParts.push(`${pergaDelta} ${d.pergaWord}`);
    } else if (duel.status === 'loss') {
      if (chestProtectedLoss) {
        summaryParts.push(`${d.chestSavedHoney}, ${Math.abs(pollenDelta)} ${d.pollenWord}`);
      } else {
        summaryParts.push(
          `${Math.abs(honeyDelta)} ${d.honeyWord}, ${Math.abs(pollenDelta)} ${d.pollenWord}`
        );
      }
    }
    const summaryLine = summaryParts.join(', ') || '—';

    const meSnap = buildMeSnapshot(me);
    const oppSnap = buildOppSnapshot(opp);

    await saveHistory({
      kind: 'battle',
      amount: honeyDelta,
      title: opp.name,
      details: {
        won: duel.status === 'win',
        isBattleLoot: true,
        oppId: opp.id || null,
        oppKind: opp.kind,
        mercType: opp.mercType || null,
        myName: myNameSafe,
        oppName: opp.name,
        myLvl: me.lvl,
        oppLvl: opp.lvl,
        honey: honeyDelta,
        pollen: pollenDelta,
        perga: pergaDelta,
        myDmg: duel.myTotalDmg,
        oppDmg: duel.oppTotalDmg,
        myHp: duel.finalMyHp,
        oppHp: duel.oppHp,
        xpGain: xpDelta,
        fameGain: fameDelta,
        rewardRu: summaryLine,
        rewardUa: summaryLine,
        myEquipped: { ...myEquipped },
        oppEquipped: { ...(opp.equipped || {}) },
        meSnapshot: meSnap,
        oppSnapshot: oppSnap,
        bonusSummary,
        rounds: duel.rounds
      }
    });

    if (opp.kind === 'pvp' && opp.id) {
      const defenderWon = duel.status === 'loss';
      const defenderHoneyLoss = duel.status === 'win' && !opp.honeyChestProtected ? -honeyDelta : 0;
      const defenderSummaryRu = defenderWon
        ? 'Защита улья отбита'
        : opp.honeyChestProtected
          ? 'Шкатулка защитила мёд'
          : defenderHoneyLoss < 0
            ? `Потеряно ${Math.abs(defenderHoneyLoss)} мёда`
            : 'Нападение отражено без потерь';
      const defenderSummaryUa = defenderWon
        ? 'Захист вулика відбито'
        : opp.honeyChestProtected
          ? 'Скринька захистила мед'
          : defenderHoneyLoss < 0
            ? `Втрачено ${Math.abs(defenderHoneyLoss)} меду`
            : 'Напад відбито без втрат';

      await saveHistory({
        targetPlayerId: opp.id,
        kind: 'attack',
        amount: defenderHoneyLoss,
        title: `Нападение: ${myNameSafe}`,
        details: {
          incoming: true,
          attackerId: player.id,
          attackerName: myNameSafe,
          attackerLvl: me.lvl,
          defenderId: opp.id,
          defenderName: opp.name,
          defenderLvl: opp.lvl,
          won: defenderWon,
          myName: opp.name,
          oppName: myNameSafe,
          myDmg: duel.oppTotalDmg,
          oppDmg: duel.myTotalDmg,
          myHp: duel.oppHp,
          oppHp: duel.finalMyHp,
          rewardRu: defenderSummaryRu,
          rewardUa: defenderSummaryUa,
          attackerEquipped: { ...myEquipped },
          defenderEquipped: { ...(opp.equipped || {}) },
          attackerSnapshot: meSnap,
          defenderSnapshot: oppSnap,
          rounds: duel.rounds
        }
      });
    }

    lastBattle = {
      status: duel.status,
      won: duel.status === 'win',
      title: duel.status === 'win' ? d.winTitle : duel.status === 'loss' ? d.lossTitle : d.drawTitle,
      reason: duel.reason,
      isWin: duel.status === 'win',
      summaryText: summaryLine,
      oppId: opp.id || null,
      oppKind: opp.kind,
      myName: myNameSafe,
      oppName: opp.name,
      myDmg: duel.myTotalDmg,
      oppDmg: duel.oppTotalDmg,
      myHp: duel.finalMyHp,
      oppHp: duel.oppHp,
      rounds: duel.rounds,
      myEquipped: { ...myEquipped },
      oppEquipped: { ...(opp.equipped || {}) },
      meSnapshot: { ...me },
      oppSnapshot: { ...opp },
      bonusSummary
    };

    showDetails = false;
    viewMode = 'result';
    await renderAll({ skipHudReload: true });
  } finally {
    isAttacking = false;
  }
}

async function refreshPvpPool(targetExactLvl = null) {
  if (!isPvpMode(currentMode)) {
    pvpPool = [];
    pvpIndex = 0;
    return;
  }
  const targetLvl = targetExactLvl !== null ? targetExactLvl : getBracketLevel(currentMode, selectedLvl);
  const { data } = await supabase
    .from('players')
    .select('*')
    .neq('id', player.id)
    .limit(50);

  pvpPool = (data || []).filter((op) => {
    const opLv = resolvePlayerLevel(op);
    return opLv === targetLvl && canAttackOpponent(heroLvl, opLv, currentMode);
  });
  pvpIndex = 0;
}

function renderLevelStrip() {
  const start = Math.max(1, heroLvl - 2);
  const levels = [start, start + 1, start + 2, start + 3, start + 4];
  if (!levels.includes(selectedLvl)) {
    selectedLvl = heroLvl;
  }
  const box = document.getElementById('lvl-buttons');
  box.innerHTML = levels
    .map((lv) => {
      const locked = isPvpMode(currentMode) && !canAttackOpponent(heroLvl, lv, currentMode);
      const cls = [
        'lvl-btn',
        lv === heroLvl ? 'is-hero' : '',
        lv === selectedLvl ? 'active' : '',
        locked ? 'is-locked' : ''
      ]
        .filter(Boolean)
        .join(' ');
      return `<button type="button" class="${cls}" data-lvl="${lv}">${lv}</button>`;
    })
    .join('');

  box.querySelectorAll('.lvl-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const clickedLvl = Number(btn.dataset.lvl);
      selectedLvl = clickedLvl;

      if (clickedLvl < heroLvl) {
        currentMode = 'younger';
      } else if (clickedLvl > heroLvl) {
        currentMode = 'older';
      } else {
        currentMode = 'equal';
      }

      viewMode = 'arena';
      rollSeed += 1;
      await refreshPvpPool(clickedLvl);
      await renderAll({ skipHudReload: true });
    });
  });
}

function renderPortrait(url, glyph, subLabel) {
  if (url) {
    return `
      <div class="portrait-card">
        <img src="${esc(url)}" alt="${esc(subLabel)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
        <div class="portrait-placeholder" style="display:none;">
          <span>${esc(glyph)}</span>
          <small>${esc(subLabel)}</small>
        </div>
      </div>
    `;
  }
  return `
    <div class="portrait-card">
      <div class="portrait-placeholder">
        <span>${esc(glyph)}</span>
        <small>${esc(subLabel)}</small>
      </div>
    </div>
  `;
}

function renderCharsAvatar(url, glyph, subLabel) {
  if (url) {
    return `
      <div class="chars-avatar-box">
        <img src="${esc(url)}" alt="${esc(subLabel)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
        <div class="chars-avatar-fallback" style="display:none;">
          <span>${esc(glyph)}</span>
          <small>${esc(subLabel)}</small>
        </div>
      </div>
    `;
  }
  return `
    <div class="chars-avatar-box">
      <div class="chars-avatar-fallback">
        <span>${esc(glyph)}</span>
        <small>${esc(subLabel)}</small>
      </div>
    </div>
  `;
}

function renderCharsSheet(d, me, opp) {
  const mySnap = lastBattle?.meSnapshot || me;
  const oppSnap = lastBattle?.oppSnapshot || opp;
  const oppName = oppSnap ? oppSnap.name : '—';
  const oppId = oppSnap?.id || lastBattle?.oppId || null;
  const oppKind = oppSnap?.kind || lastBattle?.oppKind || 'merc';
  const oppAvatar = oppSnap?.avatarUrl || '';
  const oppGlyph = oppSnap?.placeholderGlyph || '🛡️';
  const oppSub = oppSnap?.placeholderSub || '';

  const myStrText = formatStatWithBonus(mySnap.baseStr, mySnap.strBonus);
  const myDefText = formatStatWithBonus(mySnap.baseDef, mySnap.defBonus);
  const myAgiText = formatStatWithBonus(mySnap.baseAgi, mySnap.agiBonus);
  const myLuckText = formatStatWithBonus(mySnap.baseLuck ?? 0, mySnap.luckBonus ?? 0);
  const myVitText = `${mySnap.vitality}`;

  const oppStrText = oppSnap ? formatStatWithBonus(oppSnap.baseStr, oppSnap.bonusStr ?? 0) : '—';
  const oppDefText = oppSnap ? formatStatWithBonus(oppSnap.baseDef, oppSnap.bonusDef ?? 0) : '—';
  const oppAgiText = oppSnap ? formatStatWithBonus(oppSnap.baseAgi, oppSnap.bonusAgi ?? 0) : '—';
  const oppLuckText = oppSnap ? formatStatWithBonus(oppSnap.baseLuck ?? 0, oppSnap.bonusLuck ?? 0) : '—';
  const oppVitText = oppSnap ? `${oppSnap.vitality}` : '—';

  return `
    <div class="chars-sheet">
      <div class="chars-title">${esc(d.charsPageTitle)}</div>
      <div class="chars-fighters">
        <span>${esc(myNameSafe)}</span>
        <span class="chars-vs">VS</span>
        <span>${renderOppNameHtml(oppName, oppId, oppKind)}</span>
      </div>
      <div class="chars-avatars">
        ${renderCharsAvatar(playerAvatarUrl, '🐝', myNameSafe)}
        <span></span>
        ${renderCharsAvatar(oppAvatar, oppGlyph, oppSub)}
      </div>
      <div class="chars-rows">
        <div class="chars-row">
          <span class="chars-left">${esc(myStrText)}</span>
          <span class="chars-mid">💪</span>
          <span class="chars-right">${esc(oppStrText)}</span>
        </div>
        <div class="chars-row">
          <span class="chars-left">${esc(myDefText)}</span>
          <span class="chars-mid">🛡️</span>
          <span class="chars-right">${esc(oppDefText)}</span>
        </div>
        <div class="chars-row">
          <span class="chars-left">${esc(myAgiText)}</span>
          <span class="chars-mid">⚡</span>
          <span class="chars-right">${esc(oppAgiText)}</span>
        </div>
        <div class="chars-row">
          <span class="chars-left">${esc(myLuckText)}</span>
          <span class="chars-mid">🍀</span>
          <span class="chars-right">${esc(oppLuckText)}</span>
        </div>
        <div class="chars-row">
          <span class="chars-left">${esc(myVitText)}</span>
          <span class="chars-mid">❤️</span>
          <span class="chars-right">${esc(oppVitText)}</span>
        </div>
      </div>
    </div>
  `;
}

function renderEquipSheet(d, me, opp, lang) {
  const oppSnap = lastBattle?.oppSnapshot || opp;
  const myEq = lastBattle?.myEquipped || myEquipped || {};
  const oppEq = lastBattle?.oppEquipped || oppSnap?.equipped || {};
  const oppName = oppSnap ? oppSnap.name : d.oppLbl;

  const slotsHtml = EQUIP_SLOTS.map((slot) => {
    const slotTitle = slot[lang] || slot.ru;
    const myItemLabel = formatEquipName(myEq[slot.key], lang, d.emptySlot);
    const oppItemLabel = formatEquipName(oppEq[slot.key], lang, d.emptySlot);

    return `
      <div class="equip-slot-card">
        <div class="equip-slot-head">${slot.ico} ${esc(slotTitle)}</div>
        <div class="equip-slot-cols">
          <div class="equip-side-me">
            <span class="equip-side-lbl">${esc(myNameSafe)}</span>
            <strong>${esc(myItemLabel)}</strong>
          </div>
          <div class="equip-side-opp">
            <span class="equip-side-lbl">${esc(oppName)}</span>
            <strong>${esc(oppItemLabel)}</strong>
          </div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="chars-sheet">
      <div class="chars-title">${esc(d.equipPageTitle)}</div>
      <div class="chars-fighters">
        <span>${esc(myNameSafe)}</span>
        <span class="chars-vs">VS</span>
        <span>${esc(oppName)}</span>
      </div>
      <div class="equip-list">
        ${slotsHtml}
      </div>
    </div>
  `;
}

async function renderAll(opts = {}) {
  const { skipHudReload = false } = opts;
  if (!skipHudReload) {
    try {
      const hudPlayer = await mountHud(player, { requireAuth: true });
      if (hudPlayer) {
        player = {
          ...hudPlayer,
          battles_left: battlesLeft,
          battles_reset_at: nextRegenAt ? new Date(nextRegenAt).toISOString() : null
        };
      }
    } catch (_) {}
  }

  updateHudStats(player);
  await syncBattleRegen(Date.now(), false);

  const lang = getLang();
  const d = I18N[lang] || I18N.ru;
  const me = getHeroStats(player, true, myEquipped);
  const currentOpp = await getCurrentOpponentSpec(lang, me);
  myNameSafe = player.nickname || player.username || (lang === 'ua' ? 'Ти' : 'Ты');

  document.documentElement.lang = lang;
  document.getElementById('sec-head').textContent = d.secHead;
  document.getElementById('sub-cap').textContent = d.subCap;
  document.getElementById('lbl-search').textContent = d.search;
  document.getElementById('val-search-lvl').textContent = String(selectedLvl);
  document.getElementById('lbl-by-lvl').textContent = d.byLvl;

  document.getElementById('row-equal').textContent = d.equal;
  document.getElementById('row-younger').textContent = d.younger;
  document.getElementById('row-older').textContent = d.older;

  const lvlPrefix = lang === 'ua' ? 'Рів.' : 'Ур.';
  const equalLvl = getBracketLevel('equal', heroLvl);
  const youngerLvl = getBracketLevel('younger', heroLvl);
  const olderLvl = getBracketLevel('older', heroLvl);

  const tagEqual = document.getElementById('tag-equal');
  const tagYounger = document.getElementById('tag-younger');
  const tagOlder = document.getElementById('tag-older');
  if (tagEqual) tagEqual.textContent = `${lvlPrefix} ${equalLvl}`;
  if (tagYounger) tagYounger.textContent = `${lvlPrefix} ${youngerLvl}`;
  if (tagOlder) tagOlder.textContent = `${lvlPrefix} ${olderLvl}`;

  document.getElementById('lbl-next').textContent = d.nextBtn;
  document.getElementById('lbl-toggle-details').textContent = d.detailsBtn;
  document.getElementById('lbl-toggle-chars').textContent =
    viewMode === 'chars' ? d.summaryBtn : d.charsBtn;
  document.getElementById('lbl-toggle-equip').textContent =
    viewMode === 'equip' ? d.summaryBtn : d.equipBtn;
  document.getElementById('lbl-back-arena').textContent = d.backArenaBtn;

  updateRegenHudText();

  const arenaView = document.getElementById('arena-view');
  const resultView = document.getElementById('result-view');

  if (viewMode === 'chars' && lastBattle) {
    arenaView.classList.add('hidden');
    resultView.classList.remove('hidden');
    document.getElementById('btn-next-fight').disabled = battlesLeft <= 0;
    document.getElementById('result-slot').innerHTML = renderCharsSheet(d, me, currentOpp);
    return;
  }

  if (viewMode === 'equip' && lastBattle) {
    arenaView.classList.add('hidden');
    resultView.classList.remove('hidden');
    document.getElementById('btn-next-fight').disabled = battlesLeft <= 0;
    document.getElementById('result-slot').innerHTML = renderEquipSheet(d, me, currentOpp, lang);
    return;
  }

  if (viewMode === 'result' && lastBattle) {
    arenaView.classList.add('hidden');
    resultView.classList.remove('hidden');
    document.getElementById('btn-next-fight').disabled = battlesLeft <= 0;

    const detailsHtml = showDetails
      ? `
        <div class="details-box">
          <div class="result-head" style="margin-bottom:2px;">${esc(d.detailsLbl)}</div>
          ${lastBattle.rounds
            .map(
              (rd) => `
                <div class="round-card">
                  <div class="round-title">${esc(d.roundLbl)} ${rd.roundNum}</div>
                  <div class="round-me">${esc(rd.meText)}</div>
                  <div class="round-opp">${esc(rd.oppText)}</div>
                </div>
              `
            )
            .join('')}
        </div>
      `
      : '';

    const oppDisplayHtml = renderOppNameHtml(lastBattle.oppName, lastBattle.oppId, lastBattle.oppKind);
    const verdictCls = lastBattle.status === 'win' ? 'win' : lastBattle.status === 'loss' ? 'loss' : 'draw';

    document.getElementById('result-slot').innerHTML = `
      <div class="result-wrap">
        <div class="result-head">ИТОГ БОЯ</div>
        <div class="outcome-verdict ${verdictCls}">${esc(lastBattle.title)}</div>
        <div class="outcome-sub">${esc(lastBattle.reason)}</div>

        <div class="outcome-block-title">${esc(lastBattle.isWin ? d.rewardLbl : d.lossLbl)}</div>
        <div class="outcome-line">${esc(lastBattle.summaryText)}</div>

        <div class="outcome-block-title">${esc(d.dmgLbl)}</div>
        <div class="outcome-line">${esc(lastBattle.myName)}: ${lastBattle.myDmg}</div>
        <div class="outcome-line">${oppDisplayHtml}: ${lastBattle.oppDmg}</div>

        <div class="outcome-block-title">${esc(d.hpLbl)}</div>
        <div class="outcome-line">${esc(lastBattle.myName)}: ${lastBattle.myHp}</div>
        <div class="outcome-line">${oppDisplayHtml}: ${lastBattle.oppHp}</div>

        ${detailsHtml}
      </div>
    `;
    return;
  }

  viewMode = 'arena';
  arenaView.classList.remove('hidden');
  resultView.classList.add('hidden');

  renderLevelStrip();

  const duelSlot = document.getElementById('duel-slot');
  const oppList = document.getElementById('opponent-list');

  if (!currentMode) {
    duelSlot.classList.add('hidden');
    duelSlot.innerHTML = '';
    oppList.classList.remove('hidden');
    return;
  }

  oppList.classList.add('hidden');
  duelSlot.classList.remove('hidden');

  const opp = currentOpp;
  if (!opp) {
    const pvpNotice =
      isPvpMode(currentMode) && me.lvl < PVP_MIN_LEVEL
        ? `<div class="duel-desc warn" style="margin-top:6px;">${esc(d.pvpBelow5Blocked)}</div>`
        : '';
    duelSlot.innerHTML = `
      <div class="duel-box">
        <div class="duel-desc">${esc(d.noPlayers)}</div>
        ${pvpNotice}
        <div class="duel-actions" style="margin-top:10px;">
          <button type="button" class="btn-secondary" id="btn-next-opp">${esc(d.nextBtn)}</button>
          <button type="button" class="btn-secondary" id="btn-back-list">${esc(d.backListBtn)}</button>
        </div>
      </div>
    `;
  } else {
    const oppAvatar = opp.avatarUrl || '';
    const lvlAllowed = canAttackOpponent(me.lvl, opp.lvl, currentMode);
    const attackDisabled = battlesLeft <= 0 || !lvlAllowed;
    const oppHeaderName = opp.kind === 'merc'
      ? esc(opp.name)
      : `${esc(opp.name)} (${lvlPrefix} ${opp.lvl})`;

    const noteHtml = !lvlAllowed
      ? `<div class="duel-desc warn">${esc(d.pvpBelow5Blocked)}</div>`
      : battlesLeft <= 0
        ? `<div class="duel-desc">${esc(d.noBattles)}</div>`
        : `<div class="duel-desc">${esc(opp.desc)}</div>`;

    duelSlot.innerHTML = `
      <div class="duel-box">
        <div class="duel-names">
          <span>${esc(myNameSafe)}</span>
          <span class="duel-vs">VS</span>
          <span>${oppHeaderName}</span>
        </div>
        <div class="duel-portraits">
          ${renderPortrait(playerAvatarUrl, '🐝', myNameSafe)}
          <span class="duel-vs">⚔️</span>
          ${renderPortrait(oppAvatar, opp.placeholderGlyph, opp.placeholderSub)}
        </div>
        <div class="stats-table">
          <div class="stat-line"><span class="stat-left">${me.baseStr}</span><span class="stat-ico">💪</span><span class="stat-right">${opp.baseStr}</span></div>
          <div class="stat-line"><span class="stat-left">${me.baseDef}</span><span class="stat-ico">🛡️</span><span class="stat-right">${opp.baseDef}</span></div>
          <div class="stat-line"><span class="stat-left">${me.baseAgi}</span><span class="stat-ico">⚡</span><span class="stat-right">${opp.baseAgi}</span></div>
          <div class="stat-line"><span class="stat-left">${me.baseLuck}</span><span class="stat-ico">🍀</span><span class="stat-right">${opp.baseLuck}</span></div>
          <div class="stat-line"><span class="stat-left">${me.vitality}</span><span class="stat-ico">❤️</span><span class="stat-right">${opp.vitality}</span></div>
        </div>
        <div class="duel-actions">
          <button type="button" class="btn-attack" id="btn-attack" ${attackDisabled ? 'disabled' : ''}>${esc(d.attackBtn)}</button>
          <button type="button" class="btn-secondary" id="btn-next-opp">${esc(d.nextBtn)}</button>
        </div>
        <button type="button" class="btn-secondary" id="btn-back-list" style="margin-top:8px;">${esc(d.backListBtn)}</button>
        ${noteHtml}
      </div>
    `;
    document.getElementById('btn-attack')?.addEventListener('click', handleAttack);
  }

  document.getElementById('btn-next-opp')?.addEventListener('click', async () => {
    if (pvpPool.length > 1) {
      pvpIndex = (pvpIndex + 1) % pvpPool.length;
    }
    rollSeed += 1;
    await renderAll({ skipHudReload: true });
  });

  document.getElementById('btn-back-list')?.addEventListener('click', async () => {
    currentMode = null;
    await renderAll({ skipHudReload: true });
  });
}

document.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    currentMode = btn.dataset.mode;
    if (currentMode === 'equal') selectedLvl = heroLvl;
    else if (currentMode === 'younger') selectedLvl = Math.max(1, heroLvl - 1);
    else if (currentMode === 'older') selectedLvl = heroLvl + 1;
    viewMode = 'arena';
    rollSeed += 1;
    await refreshPvpPool(isPvpMode(currentMode) ? selectedLvl : null);
    await renderAll({ skipHudReload: true });
  });
});

document.getElementById('btn-back-arena')?.addEventListener('click', async () => {
  currentMode = null;
  viewMode = 'arena';
  await renderAll({ skipHudReload: true });
});

document.getElementById('btn-toggle-details')?.addEventListener('click', async () => {
  showDetails = !showDetails;
  viewMode = 'result';
  await renderAll({ skipHudReload: true });
});

document.getElementById('btn-toggle-chars')?.addEventListener('click', async () => {
  viewMode = viewMode === 'chars' ? 'result' : 'chars';
  await renderAll({ skipHudReload: true });
});

document.getElementById('btn-toggle-equip')?.addEventListener('click', async () => {
  viewMode = viewMode === 'equip' ? 'result' : 'equip';
  await renderAll({ skipHudReload: true });
});

document.getElementById('btn-next-fight')?.addEventListener('click', async () => {
  if (pvpPool.length > 1) {
    pvpIndex = (pvpIndex + 1) % pvpPool.length;
  }
  rollSeed += 1;
  viewMode = 'arena';
  await renderAll({ skipHudReload: true });
});

setInterval(async () => {
  const gained = await syncBattleRegen(Date.now(), true);
  updateRegenHudText();
  if (gained) {
    await renderAll({ skipHudReload: true });
  }
}, 1000);

await syncBattleRegen(Date.now(), true);
await loadPlayerAvatar();
await renderAll({ skipHudReload: false });
