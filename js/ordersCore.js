const MEDOVA_CONFIG = {
    supabaseUrl: 'https://qqfnbzfmjemknxivfktb.supabase.co',
    supabaseKey: 'sb_publishable__wWNK3PiFLCj29ofrP_jbw_jWGIv3-1',
    tgFunctionUrl: 'https://qqfnbzfmjemknxivfktb.supabase.co/functions/v1/send-order-tg',
    prefix: 'МП',
    numberPadLength: 8,
    minStartSeq: 26, // если нужно начинать с 00000026, когда в базе меньше — ставим 25 (следующий будет 26)
    cartStorageKey: 'medova_cart',
    seqStorageKey: 'medova_mp_last_seq',
    defaultInStock: false
};

const MEDOVA_SKU_MAP = {
    'MP01': 'MP01',
    'MP02': 'MP02',
    'MP03': 'MP03',
    'MP04': 'MP04',
    'MP05': 'MP05',
    'MP06': 'MP06',
    'MP07': 'MP07',
    'MP08': 'MP08',
    'MP09': 'MP09',
    'MP10': 'MP10',
    'MR01': 'MR01',
    'MR02': 'MR02',
    'MR03': 'MR03',
    'MR04': 'MR04',
    'MR05': 'MR05',
    'MR06': 'MR06',
    'MR07': 'MR07',
    'MR08': 'MR08',
    'MR09': 'MR09',
    'MR10': 'MR10',
    'MR11': 'MR11',
    'мед соняшниковий': 'MP01',
    'мед соняшника': 'MP01',
    'мед подсолнечный': 'MP01',
    'мед травневий': 'MP02',
    'мед майский': 'MP02',
    'мед з волоським горіхом': 'MP03',
    'мед с грецким орехом': 'MP03',
    'стільниковий мед': 'MP04',
    'сотовый мед': 'MP04',
    'свічка з вощини': 'MP05',
    'свічки з вощини': 'MP05',
    'свеча из вощины': 'MP05',
    'свечи из вощины': 'MP05',
    'прополіс': 'MP06',
    'натуральний бджолиний прополіс': 'MP06',
    'прополис': 'MP06',
    'бджолиний пилок': 'MR07',
    'пчелиная пыльца': 'MR07',
    'патріотичний набір свічок': 'MP08',
    'патриотический набор свечей': 'MP08',
    'набір «медовий затишок»': 'MP09',
    'набор «медовый уют»': 'MP09',
    'набір з натуральної вощини': 'MP10',
    'набор из натуральной вощины': 'MP10',
    'перга': 'MR11',
    'бджолина перга': 'MR11',
    'перга пчелиная': 'MR11'
};

const MEDOVA_PAGE_FILE_SKU = {
    'sunflower': 'MR01',
    'may': 'MR02',
    'walnut': 'MR03',
    'comb': 'MR04',
    'candles': 'MR05',
    'propolis': 'MR06',
    'pollen': 'MR07',
    'patriot': 'MP08',
    'zatyshok': 'MP09',
    'waxset': 'MP10',
    'perga': 'MR11'
};

function medovaExtractBracketCode(text) {
    const m = String(text || '').trim().match(/^\[([A-Za-zА-Яа-яІіЇїЄє0-9_-]+)\]/);
    return m ? m[1].toUpperCase() : '';
}

function medovaResolveSku(prodId, title) {
    const rawId = String(prodId || '').trim().toUpperCase();
    if (rawId && rawId !== 'MR00' && MEDOVA_SKU_MAP[rawId]) return MEDOVA_SKU_MAP[rawId];
    if (rawId && rawId !== 'MR00' && /^M[PR]\d+$/i.test(rawId)) return rawId;

    const bracketCode = medovaExtractBracketCode(title);
    if (bracketCode && bracketCode !== 'MR00') {
        return MEDOVA_SKU_MAP[bracketCode] || bracketCode;
    }

    const cleanTitle = String(title || '')
        .replace(/^\[[^\]]+\]\s*/, '')
        .replace(/\s*\([^)]*\)\s*$/, '')
        .trim()
        .toLowerCase();

    if (cleanTitle && MEDOVA_SKU_MAP[cleanTitle]) return MEDOVA_SKU_MAP[cleanTitle];

    return rawId || bracketCode || 'MP00';
}

function medovaFormatItemName(prodId, title, size) {
    const rawTitle = String(title || '').trim();
    const code = medovaResolveSku(prodId, rawTitle);
    let cleanTitle = rawTitle.replace(/^\[[^\]]+\]\s*/, '').trim();

    const hasTrailingParens = /\([^)]+\)\s*$/.test(cleanTitle);
    let sizePart = '';
    if (size && !hasTrailingParens) {
        const cleanSize = String(size).trim();
        if (cleanSize && !cleanTitle.toLowerCase().includes(cleanSize.toLowerCase())) {
            sizePart = ` (${cleanSize})`;
        }
    }

    if (!cleanTitle) {
        cleanTitle = 'Товар пасіки';
    }

    return `[${code}] ${cleanTitle}${sizePart}`;
}

function medovaGetCart() {
    try {
        const raw = localStorage.getItem(MEDOVA_CONFIG.cartStorageKey);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

function medovaSaveCart(items) {
    const safeList = Array.isArray(items) ? items : [];
    localStorage.setItem(MEDOVA_CONFIG.cartStorageKey, JSON.stringify(safeList));
    return safeList;
}

function medovaFormatNumber(num) {
    const n = Math.max(1, parseInt(num, 10) || 1);
    const padLen = MEDOVA_CONFIG.numberPadLength || 8;
    return `${MEDOVA_CONFIG.prefix}-${String(n).padStart(padLen, '0')}`;
}

async function medovaGenerateNextOrderNumber() {
    const prefixEscaped = encodeURIComponent(`${MEDOVA_CONFIG.prefix}-*`);
    const floorSeq = Math.max(0, (parseInt(MEDOVA_CONFIG.minStartSeq, 10) || 1) - 1);
    let maxNum = Math.max(
        floorSeq,
        parseInt(localStorage.getItem(MEDOVA_CONFIG.seqStorageKey) || '0', 10) || 0
    );

    try {
        const url = `${MEDOVA_CONFIG.supabaseUrl}/rest/v1/orders?select=id&id=like.${prefixEscaped}`;
        const res = await fetch(url, {
            headers: {
                apikey: MEDOVA_CONFIG.supabaseKey,
                Authorization: `Bearer ${MEDOVA_CONFIG.supabaseKey}`
            }
        });
        if (res.ok) {
            const rows = await res.json();
            if (Array.isArray(rows)) {
                const re = new RegExp(`^${MEDOVA_CONFIG.prefix}-(\\d+)$`);
                rows.forEach(r => {
                    const m = String(r.id || '').trim().match(re);
                    if (m) {
                        const val = parseInt(m[1], 10);
                        if (!isNaN(val) && val > maxNum) maxNum = val;
                    }
                });
            }
        }
    } catch (e) {
        console.warn('medovaGenerateNextOrderNumber fallback to local counter:', e);
    }

    const nextSeq = maxNum + 1;
    localStorage.setItem(MEDOVA_CONFIG.seqStorageKey, String(nextSeq));
    return medovaFormatNumber(nextSeq);
}

function medovaEscapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/* =========================================================
 * ЄДИНИЙ МОДУЛЬ НАЯВНОСТІ ТА ЦІН З ТАБЛИЦІ product_stock (SUPABASE)
 * ========================================================= */
const medovaStock = {
    _map: null,
    _rows: null,
    _promise: null,

    async fetchAll(force = false) {
        if (!force && this._map && this._rows) {
            return { stockMap: this._map, rowsMap: this._rows };
        }
        if (!force && this._promise) return this._promise;

        this._promise = (async () => {
            const stockMap = {};
            const rowsMap = {};
            try {
                const url = `${MEDOVA_CONFIG.supabaseUrl}/rest/v1/product_stock?select=sku,in_stock,price,title,prices,updated_at`;
                const res = await fetch(url, {
                    headers: {
                        apikey: MEDOVA_CONFIG.supabaseKey,
                        Authorization: `Bearer ${MEDOVA_CONFIG.supabaseKey}`
                    }
                });
                if (res.ok) {
                    const rows = await res.json();
                    if (Array.isArray(rows)) {
                        rows.forEach(row => {
                            const sku = String(row.sku || '').trim().toUpperCase();
                            if (!sku) return;
                            stockMap[sku] = Boolean(row.in_stock);

                            let parsedPrices = {};
                            if (row.prices && typeof row.prices === 'object' && !Array.isArray(row.prices)) {
                                parsedPrices = row.prices;
                            } else if (typeof row.prices === 'string' && row.prices.trim()) {
                                try {
                                    const p = JSON.parse(row.prices);
                                    if (p && typeof p === 'object') parsedPrices = p;
                                } catch (_) {}
                            }

                            rowsMap[sku] = {
                                sku,
                                in_stock: Boolean(row.in_stock),
                                price: row.price !== null && row.price !== undefined && row.price !== '' ? Number(row.price) : null,
                                title: row.title ? String(row.title) : '',
                                prices: parsedPrices,
                                updated_at: row.updated_at || null
                            };
                        });
                    }
                }
            } catch (e) {
                console.warn('medovaStock.fetchAll warning:', e);
            } finally {
                this._map = stockMap;
                this._rows = rowsMap;
                this._promise = null;
            }
            return { stockMap, rowsMap };
        })();

        return this._promise;
    },

    getRow(sku) {
        const key = String(sku || '').trim().toUpperCase();
        return (this._rows && this._rows[key]) ? this._rows[key] : null;
    },

    isInStock(sku) {
        const key = String(sku || '').trim().toUpperCase();
        if (this._map && Object.prototype.hasOwnProperty.call(this._map, key)) {
            return Boolean(this._map[key]);
        }
        return Boolean(MEDOVA_CONFIG.defaultInStock);
    },

    detectSinglePageSku() {
        if (typeof window.PAGE_SKU === 'string' && window.PAGE_SKU.trim()) {
            return window.PAGE_SKU.trim().toUpperCase();
        }
        const chip = document.getElementById('stockChip');
        if (chip && chip.dataset && chip.dataset.sku) {
            return chip.dataset.sku.trim().toUpperCase();
        }
        const schemaEl = document.getElementById('productSchema');
        if (schemaEl) {
            try {
                const parsed = JSON.parse(schemaEl.textContent);
                if (parsed && parsed.sku) return String(parsed.sku).trim().toUpperCase();
            } catch (_) {}
        }
        const pathPart = (window.location.pathname.split('/').pop() || '')
            .replace(/\.html?$/i, '')
            .toLowerCase();
        if (pathPart && MEDOVA_PAGE_FILE_SKU[pathPart]) {
            return MEDOVA_PAGE_FILE_SKU[pathPart];
        }
        return '';
    },

    setChipState(el, available) {
        if (!el) return;
        if (available) {
            el.textContent = '✓ В наявності';
            el.style.background = '#ECFDF5';
            el.style.borderColor = '#A7F3D0';
            el.style.color = '#047857';
        } else {
            el.textContent = '✕ Немає в наявності';
            el.style.background = '#FEF2F2';
            el.style.borderColor = '#FECACA';
            el.style.color = '#B91C1C';
        }
    },

    setSchemaAvailability(schemaEl, available) {
        if (!schemaEl) return;
        try {
            const schema = JSON.parse(schemaEl.textContent);
            const availUrl = available
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock';

            if (schema && schema.offers) {
                schema.offers.availability = availUrl;
            }
            if (schema && Array.isArray(schema.hasOfferCatalog)) {
                schema.hasOfferCatalog.forEach(item => {
                    if (item && item.itemOffered && item.itemOffered.sku && item.itemOffered.offers) {
                        const itemSku = String(item.itemOffered.sku).trim().toUpperCase();
                        item.itemOffered.offers.availability = this.isInStock(itemSku)
                            ? 'https://schema.org/InStock'
                            : 'https://schema.org/OutOfStock';
                    }
                });
            }
            schemaEl.textContent = JSON.stringify(schema, null, 2);
        } catch (_) {}
    },

    applyPricesToCatalogCards() {
        document.querySelectorAll('.product-card[data-prod-id]').forEach(card => {
            const sku = String(card.getAttribute('data-prod-id') || '').trim().toUpperCase();
            const row = this.getRow(sku);
            if (!row) return;

            const sizesContainer = card.querySelector('.sizes');
            const sizeBtns = sizesContainer ? Array.from(sizesContainer.querySelectorAll('.size-btn')) : [];
            const dictPrices = (row.prices && typeof row.prices === 'object') ? row.prices : {};

            let updatedAnyBtn = false;
            sizeBtns.forEach(btn => {
                const sz = String(btn.getAttribute('data-size') || '').trim();
                if (sz && Object.prototype.hasOwnProperty.call(dictPrices, sz)) {
                    const pNum = Number(dictPrices[sz]);
                    if (!isNaN(pNum) && pNum > 0) {
                        btn.setAttribute('data-price', String(pNum));
                        btn.textContent = `${sz} — ${pNum} ₴`;
                        updatedAnyBtn = true;
                    }
                }
            });

            const activeBtn = card.querySelector('.size-btn.active') || sizeBtns[0];
            let targetPrice = null;
            if (activeBtn && activeBtn.getAttribute('data-price')) {
                const activeP = Number(activeBtn.getAttribute('data-price'));
                if (!isNaN(activeP) && activeP > 0) targetPrice = activeP;
            }
            if (!updatedAnyBtn && row.price !== null && !isNaN(row.price) && row.price > 0) {
                targetPrice = row.price;
                if (sizeBtns.length === 1) {
                    const sz = String(sizeBtns[0].getAttribute('data-size') || '').trim();
                    sizeBtns[0].setAttribute('data-price', String(row.price));
                    if (sz) sizeBtns[0].textContent = `${sz} — ${row.price} ₴`;
                }
            }

            if (targetPrice !== null) {
                const priceEl = card.querySelector('.price');
                if (priceEl) {
                    const strikeEl = priceEl.querySelector('span[style*="line-through"]');
                    if (strikeEl) {
                        priceEl.innerHTML = `${strikeEl.outerHTML} ${targetPrice} <small>₴</small>`;
                    } else {
                        priceEl.innerHTML = `${targetPrice} <small>₴</small>`;
                    }
                }
            }
        });
    },

    applyPricesToSingleProductPage() {
        const sku = this.detectSinglePageSku();
        if (!sku) return;
        const row = this.getRow(sku);
        if (!row) return;

        const dictPrices = (row.prices && typeof row.prices === 'object') ? row.prices : {};
        let changed = false;

        if (typeof window.product === 'object' && window.product && Array.isArray(window.product.volumes)) {
            window.product.volumes = window.product.volumes.map(v => {
                if (v && v.name && Object.prototype.hasOwnProperty.call(dictPrices, v.name)) {
                    const pNum = Number(dictPrices[v.name]);
                    if (!isNaN(pNum) && pNum > 0) {
                        changed = true;
                        return { ...v, price: pNum };
                    }
                }
                return v;
            });

            if (!changed && row.price !== null && !isNaN(row.price) && row.price > 0 && window.product.volumes.length > 0) {
                if (window.product.volumes.length === 1) {
                    window.product.volumes[0] = { ...window.product.volumes[0], price: row.price };
                    changed = true;
                }
            }

            // Синхронізуємо ціни у словник мов сторінки, щоб при зміні мови ціни не скидалися
            if (changed && typeof window.dict === 'object' && window.dict) {
                ['uk', 'ru'].forEach(langKey => {
                    if (window.dict[langKey] && Array.isArray(window.dict[langKey].volumes)) {
                        window.dict[langKey].volumes = window.dict[langKey].volumes.map((dv, i) => {
                            const updatedVol = window.product.volumes[i];
                            return updatedVol ? { ...dv, price: updatedVol.price } : dv;
                        });
                    }
                });
            }

            const colorAdd = dictPrices.color_add !== undefined ? Number(dictPrices.color_add) : null;
            if (colorAdd !== null && !isNaN(colorAdd) && colorAdd >= 0 && typeof window.colorOptionName === 'string') {
                if (typeof window.colorPriceExtra === 'number' && window.colorPriceExtra > 0) {
                    window.colorPriceExtra = colorAdd;
                }
            }

            if (changed && typeof window.renderProductPage === 'function') {
                window.renderProductPage();
                if (colorAdd !== null && !isNaN(colorAdd) && colorAdd >= 0) {
                    const colorBox = document.getElementById('colorbox');
                    if (colorBox) {
                        colorBox.innerHTML =
                            `<div class="size on" onclick="selectColor('Натуральна',0,this)">Натуральна</div>` +
                            `<div class="size" onclick="selectColor('Кольорова (+${colorAdd} грн)',${colorAdd},this)">Кольорова<span>+${colorAdd} грн</span></div>`;
                    }
                }
            }
        }
    },

    async apply(force = false) {
        await this.fetchAll(force);

        // 1. Застосування цін з product_stock
        this.applyPricesToCatalogCards();
        this.applyPricesToSingleProductPage();

        // 2. Усі чіпи з data-stock-chip="MR01".."MR11" (на головній або будь-де)
        const chips = document.querySelectorAll('[data-stock-chip]');
        chips.forEach(chip => {
            const sku = String(chip.getAttribute('data-stock-chip') || '').trim().toUpperCase();
            if (!sku) return;
            this.setChipState(chip, this.isInStock(sku));
        });

        // 3. Окрема сторінка товару (#stockChip)
        const pageSku = this.detectSinglePageSku();
        const singleChip = document.getElementById('stockChip');
        if (pageSku && singleChip) {
            const available = this.isInStock(pageSku);
            this.setChipState(singleChip, available);
            this.setSchemaAvailability(document.getElementById('productSchema'), available);
        }

        // 4. Схема каталогу на головній (якщо є)
        const catalogSchema = document.getElementById('mainCatalogSchema');
        if (catalogSchema) {
            this.setSchemaAvailability(catalogSchema, false);
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    medovaStock.apply(false);
});

function medovaEnsureReceiptModal() {
    if (!document.getElementById('medovaReceiptStyle')) {
        const style = document.createElement('style');
        style.id = 'medovaReceiptStyle';
        style.textContent = `
            #medovaReceiptModal {
                display: none;
                position: fixed;
                inset: 0;
                z-index: 2000;
                background: rgba(43, 29, 14, 0.65);
                backdrop-filter: blur(6px);
                align-items: center;
                justify-content: center;
                padding: 16px;
            }
            #medovaReceiptModal.open {
                display: flex;
            }
            .medova-receipt-card {
                background: #FFFFFF;
                color: #2B1D0E;
                border: 1px solid #E8DCC8;
                border-radius: 22px;
                width: min(440px, 100%);
                max-height: 90vh;
                overflow-y: auto;
                padding: 26px 22px;
                box-shadow: 0 25px 50px rgba(0, 0, 0, 0.28);
                font-family: 'Plus Jakarta Sans', sans-serif;
            }
            .medova-receipt-top {
                text-align: center;
                margin-bottom: 14px;
            }
            .medova-receipt-badge {
                display: inline-block;
                background: #ECFDF5;
                color: #047857;
                border: 1px solid #A7F3D0;
                padding: 4px 12px;
                border-radius: 999px;
                font-size: 12px;
                font-weight: 800;
                margin-bottom: 8px;
            }
            .medova-receipt-brand {
                font-size: 11px;
                font-weight: 800;
                letter-spacing: 0.08em;
                text-transform: uppercase;
                color: #92400E;
                margin-bottom: 4px;
            }
            .medova-receipt-num {
                font-family: 'Cormorant Garamond', serif;
                font-size: 28px;
                font-weight: 700;
                line-height: 1.15;
                color: #2B1D0E;
                word-break: break-word;
            }
            .medova-receipt-hint {
                font-size: 12px;
                color: #7A6A52;
                margin-top: 4px;
            }
            .medova-receipt-meta {
                background: #FDFBF7;
                border: 1px solid #E8DCC8;
                border-radius: 12px;
                padding: 10px 12px;
                font-size: 13px;
                line-height: 1.5;
                margin-bottom: 14px;
            }
            .medova-receipt-dash {
                border-top: 1.5px dashed #E8DCC8;
                margin: 12px 0;
            }
            .medova-receipt-list {
                list-style: none;
                counter-reset: medova-rc;
                margin: 0;
                padding: 0;
                display: flex;
                flex-direction: column;
                gap: 10px;
            }
            .medova-receipt-row {
                counter-increment: medova-rc;
                background: #FDFBF7;
                border: 1px solid #E8DCC8;
                border-radius: 12px;
                padding: 10px 12px;
            }
            .medova-receipt-row-head {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 10px;
                font-size: 14px;
                font-weight: 700;
            }
            .medova-receipt-row-head::before {
                content: counter(medova-rc) ". ";
                color: #92400E;
                font-weight: 800;
                flex-shrink: 0;
            }
            .medova-receipt-row-name {
                flex: 1;
            }
            .medova-receipt-row-sum {
                white-space: nowrap;
                font-weight: 800;
                color: #92400E;
            }
            .medova-receipt-row-sub {
                margin-top: 4px;
                padding-left: 18px;
                font-size: 12px;
                color: #7A6A52;
            }
            .medova-receipt-total {
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 12px;
                background: linear-gradient(135deg, #FFFBEB, #FEF3C7);
                border: 1px solid #FDE68A;
                border-radius: 14px;
                padding: 14px 16px;
                margin-top: 14px;
            }
            .medova-receipt-total span {
                font-size: 14px;
                font-weight: 700;
                color: #7A6A52;
            }
            .medova-receipt-total strong {
                font-family: 'Cormorant Garamond', serif;
                font-size: 30px;
                font-weight: 700;
                color: #92400E;
                line-height: 1;
                white-space: nowrap;
            }
            .medova-receipt-close {
                width: 100%;
                margin-top: 16px;
                background: linear-gradient(135deg, #F59E0B, #D97706);
                color: #FFFFFF;
                border: none;
                border-radius: 12px;
                padding: 14px 18px;
                font-size: 15px;
                font-weight: 800;
                cursor: pointer;
                box-shadow: 0 8px 20px rgba(217, 119, 6, 0.28);
            }
            .medova-receipt-close:hover {
                background: linear-gradient(135deg, #D97706, #B45309);
            }
        `;
        document.head.appendChild(style);
    }

    if (!document.getElementById('medovaReceiptModal')) {
        const modal = document.createElement('div');
        modal.id = 'medovaReceiptModal';
        modal.innerHTML = `
            <div class="medova-receipt-card" role="dialog" aria-modal="true">
                <div class="medova-receipt-top">
                    <div class="medova-receipt-badge">✓ Замовлення прийнято</div>
                    <div class="medova-receipt-brand">Медова Пасіка</div>
                    <div class="medova-receipt-num" id="medovaReceiptNumber">Чек МП-00000026</div>
                    <div class="medova-receipt-hint">Зробіть скріншот чека для себе</div>
                </div>
                <div class="medova-receipt-meta" id="medovaReceiptMeta" style="display:none;"></div>
                <div class="medova-receipt-dash"></div>
                <ol class="medova-receipt-list" id="medovaReceiptItems"></ol>
                <div class="medova-receipt-total">
                    <span>Загальна сума замовлення:</span>
                    <strong id="medovaReceiptTotal">0 ₴</strong>
                </div>
                <button type="button" class="medova-receipt-close" id="medovaReceiptCloseBtn">Закрити</button>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('medovaReceiptCloseBtn').addEventListener('click', medovaCloseOrderReceipt);
        modal.addEventListener('click', function(e) {
            if (e.target === modal) medovaCloseOrderReceipt();
        });
    }
}

function medovaShowOrderReceipt(orderResult, meta) {
    if (!orderResult) return;
    medovaEnsureReceiptModal();

    const info = meta || {};
    const numEl = document.getElementById('medovaReceiptNumber');
    const metaEl = document.getElementById('medovaReceiptMeta');
    const listEl = document.getElementById('medovaReceiptItems');
    const totalEl = document.getElementById('medovaReceiptTotal');
    const modalEl = document.getElementById('medovaReceiptModal');

    const displayOrderNum = String(orderResult.orderNumber || '—');
    if (numEl) numEl.textContent = `Чек ${displayOrderNum}`;

    if (metaEl) {
        const lines = [];
        if (info.customerName) lines.push(`<div><b>Клієнт:</b> ${medovaEscapeHtml(info.customerName)}</div>`);
        if (info.deliveryText) {
            const addr = info.addressSummary ? ` (${medovaEscapeHtml(info.addressSummary)})` : '';
            lines.push(`<div><b>Доставка:</b> ${medovaEscapeHtml(info.deliveryText)}${addr}</div>`);
        }
        metaEl.innerHTML = lines.join('');
        metaEl.style.display = lines.length ? 'block' : 'none';
    }

    const items = Array.isArray(orderResult.items) ? orderResult.items : [];
    let sumFallback = 0;

    if (listEl) {
        listEl.innerHTML = items.map(item => {
            const qty = Math.max(1, parseInt(item.qty, 10) || 1);
            const price = Number(item.price) || 0;
            const subtotal = item.subtotal !== undefined ? Number(item.subtotal) : price * qty;
            sumFallback += subtotal;

            return `
                <li class="medova-receipt-row">
                    <div class="medova-receipt-row-head">
                        <span class="medova-receipt-row-name">${medovaEscapeHtml(item.name || 'Товар')}</span>
                        <span class="medova-receipt-row-sum">${subtotal} ₴</span>
                    </div>
                    <div class="medova-receipt-row-sub">${price} ₴ × ${qty} шт. = ${subtotal} ₴</div>
                </li>
            `;
        }).join('');
    }

    const finalSum = orderResult.total !== undefined ? Number(orderResult.total) : sumFallback;
    if (totalEl) totalEl.textContent = `${finalSum} ₴`;

    if (modalEl) {
        modalEl.classList.add('open');
        document.body.style.overflow = 'hidden';
    }
}

function medovaCloseOrderReceipt() {
    const modalEl = document.getElementById('medovaReceiptModal');
    if (modalEl) modalEl.classList.remove('open');
    document.body.style.overflow = '';
}

async function medovaSubmitOrder(orderData) {
    const cartItems = Array.isArray(orderData.cart) && orderData.cart.length
        ? orderData.cart
        : medovaGetCart();

    if (!cartItems.length) {
        return { ok: false, error: 'EMPTY_CART' };
    }

    const orderNumber = await medovaGenerateNextOrderNumber();

    const normalizedItems = cartItems.map(item => {
        const rawCode = item.prodId || item.code || '';
        const rawName = item.name || item.title || '';
        const formattedName = medovaFormatItemName(rawCode, rawName, item.size);
        const qty = Math.max(1, parseInt(item.qty, 10) || 1);
        const price = Number(item.price) || 0;
        return {
            prodId: medovaResolveSku(rawCode, rawName),
            name: formattedName,
            price,
            qty,
            subtotal: price * qty
        };
    });

    const total = normalizedItems.reduce((sum, i) => sum + i.subtotal, 0);
    const fullItemsStr = normalizedItems.map(i => `${i.name} (${i.qty} шт.)`).join(', ');

    const payload = {
        id: orderNumber,
        customer_name: String(orderData.name || '').trim(),
        phone: String(orderData.phone || '').trim(),
        email: String(orderData.email || '').trim(),
        delivery_method: String(orderData.deliveryText || '').trim(),
        items: fullItemsStr,
        total_price: total,
        comment: String(orderData.combinedComment || '').trim()
    };

    const dbRes = await fetch(`${MEDOVA_CONFIG.supabaseUrl}/rest/v1/orders`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            apikey: MEDOVA_CONFIG.supabaseKey,
            Authorization: `Bearer ${MEDOVA_CONFIG.supabaseKey}`,
            Prefer: 'return=representation'
        },
        body: JSON.stringify([payload])
    });

    if (!dbRes.ok) {
        const errText = await dbRes.text().catch(() => '');
        throw new Error(`Supabase insert failed: ${dbRes.status} ${errText}`);
    }

    const tgPayload = {
        orderNumber,
        customer_name: payload.customer_name,
        phone: payload.phone,
        email: payload.email,
        delivery_method: payload.delivery_method,
        cityText: String(orderData.cityText || '').trim(),
        warehouseText: String(orderData.warehouseText || '').trim(),
        altAddressText: String(orderData.altAddressText || '').trim(),
        comment: String(orderData.comment || '').trim(),
        combinedComment: payload.comment,
        total_price: total,
        items: normalizedItems
    };

    const tgRes = await fetch(MEDOVA_CONFIG.tgFunctionUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            apikey: MEDOVA_CONFIG.supabaseKey,
            Authorization: `Bearer ${MEDOVA_CONFIG.supabaseKey}`
        },
        body: JSON.stringify(tgPayload)
    });

    let tgData = null;
    try {
        tgData = await tgRes.json();
    } catch (_) {
        tgData = null;
    }

    if (!tgRes.ok || (tgData && tgData.ok === false)) {
        const errDetail = (tgData && (tgData.error || tgData.message)) || `HTTP ${tgRes.status}`;
        throw new Error(`Telegram Edge Function failed: ${errDetail}`);
    }

    medovaSaveCart([]);
    return {
        ok: true,
        orderNumber,
        total,
        items: normalizedItems
    };
}

window.MEDOVA_CONFIG = MEDOVA_CONFIG;
window.MEDOVA_SKU_MAP = MEDOVA_SKU_MAP;
window.medovaStock = medovaStock;
window.medovaExtractBracketCode = medovaExtractBracketCode;
window.medovaResolveSku = medovaResolveSku;
window.medovaFormatItemName = medovaFormatItemName;
window.medovaGetCart = medovaGetCart;
window.medovaSaveCart = medovaSaveCart;
window.medovaFormatNumber = medovaFormatNumber;
window.medovaGenerateNextOrderNumber = medovaGenerateNextOrderNumber;
window.medovaEscapeHtml = medovaEscapeHtml;
window.medovaEnsureReceiptModal = medovaEnsureReceiptModal;
window.medovaShowOrderReceipt = medovaShowOrderReceipt;
window.medovaCloseOrderReceipt = medovaCloseOrderReceipt;
window.medovaSubmitOrder = medovaSubmitOrder;
