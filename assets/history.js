import { getLang } from './ui.js';

const MAX_ITEMS = 80;

function getStorageKey(playerId) {
  return `bw_history_${playerId || 'guest'}`;
}

export function loadHistory(playerId) {
  try {
    const raw = localStorage.getItem(getStorageKey(playerId));
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.resources) && Array.isArray(parsed.battles)) {
      return parsed;
    }
  } catch (_) {}
  return { resources: [], battles: [] };
}

export function saveHistory(playerId, history) {
  const safe = {
    resources: (history.resources || []).slice(0, MAX_ITEMS),
    battles: (history.battles || []).slice(0, MAX_ITEMS)
  };
  localStorage.setItem(getStorageKey(playerId), JSON.stringify(safe));
  return safe;
}

export function formatHistoryTime(isoString, lang = getLang()) {
  const date = isoString ? new Date(isoString) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(lang === 'ua' ? 'uk-UA' : 'ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function recordResourceLog(playerId, entry) {
  const history = loadHistory(playerId);
  const item = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    resource: entry.resource || 'honey', // 'honey' | 'pollen' | 'perga'
    delta: Number(entry.delta) || 0,       // положительное или отрицательное число
    reasonRu: entry.reasonRu || 'Операция с ресурсом',
    reasonUa: entry.reasonUa || entry.reasonRu || 'Операція з ресурсом'
  };
  history.resources.unshift(item);
  saveHistory(playerId, history);
  return item;
}

export function recordBattleLog(playerId, entry) {
  const history = loadHistory(playerId);
  const item = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    won: Boolean(entry.won),
    opponentRu: entry.opponentRu || 'Лесной шершень',
    opponentUa: entry.opponentUa || entry.opponentRu || 'Лісовий шершень',
    xpGain: Number(entry.xpGain) || 0,
    rewardRu: entry.rewardRu || '',
    rewardUa: entry.rewardUa || entry.rewardRu || ''
  };
  history.battles.unshift(item);
  saveHistory(playerId, history);
  return item;
}
