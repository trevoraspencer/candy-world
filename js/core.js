'use strict';

// Browser-neutral deterministic and transactional helpers. This file deliberately
// has no DOM or WebGL dependencies so the same code can run under node:test.
(function initCandyCore(root, factory) {
    const api = factory();
    if(typeof module === 'object' && module.exports) module.exports = api;
    if(root) root.CandyCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createCandyCore() {
    function hashString(value) {
        const text = String(value);
        let hash = 2166136261;
        for(let i = 0; i < text.length; i++) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
    }

    function mixSeed(seed, ...parts) {
        let mixed = hashString(seed);
        for(const part of parts) {
            mixed ^= hashString(part);
            mixed = Math.imul(mixed ^ (mixed >>> 16), 2246822507) >>> 0;
            mixed = Math.imul(mixed ^ (mixed >>> 13), 3266489909) >>> 0;
        }
        return (mixed ^ (mixed >>> 16)) >>> 0;
    }

    function createRng(seed, ...streamParts) {
        let state = mixSeed(seed, ...streamParts) || 0x6d2b79f5;
        return function random() {
            state = (state + 0x6d2b79f5) >>> 0;
            let value = state;
            value = Math.imul(value ^ (value >>> 15), value | 1);
            value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
            return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
        };
    }

    function cloneSlots(slots) {
        if(!Array.isArray(slots)) return [];
        return slots.map(slot => slot && Number.isInteger(slot.id) && Number.isInteger(slot.count) && slot.count > 0
            ? { id: slot.id, count: slot.count }
            : null);
    }

    function countInSlots(slots, id) {
        let total = 0;
        for(const slot of slots || []) if(slot && slot.id === id) total += slot.count;
        return total;
    }

    function transactInventory(slots, transaction, getMaxStack) {
        const next = cloneSlots(slots);
        const removes = Array.isArray(transaction && transaction.remove) ? transaction.remove : [];
        const adds = Array.isArray(transaction && transaction.add) ? transaction.add : [];
        const maxFor = typeof getMaxStack === 'function' ? getMaxStack : () => 64;

        for(const entry of removes) {
            if(!entry || !Number.isInteger(entry.id) || !Number.isInteger(entry.count) || entry.count <= 0 ||
               countInSlots(next, entry.id) < entry.count) return { ok: false, slots: cloneSlots(slots), reason: 'missing-items' };
            let remaining = entry.count;
            for(let i = 0; i < next.length && remaining > 0; i++) {
                if(!next[i] || next[i].id !== entry.id) continue;
                const taken = Math.min(next[i].count, remaining);
                next[i].count -= taken;
                remaining -= taken;
                if(next[i].count === 0) next[i] = null;
            }
        }

        for(const entry of adds) {
            if(!entry || !Number.isInteger(entry.id) || !Number.isInteger(entry.count) || entry.count <= 0) {
                return { ok: false, slots: cloneSlots(slots), reason: 'invalid-addition' };
            }
            const maxStack = Math.max(1, Math.floor(maxFor(entry.id)) || 1);
            let remaining = entry.count;
            for(let i = 0; i < next.length && remaining > 0; i++) {
                const slot = next[i];
                if(!slot || slot.id !== entry.id || slot.count >= maxStack) continue;
                const added = Math.min(remaining, maxStack - slot.count);
                slot.count += added;
                remaining -= added;
            }
            for(let i = 0; i < next.length && remaining > 0; i++) {
                if(next[i]) continue;
                const added = Math.min(remaining, maxStack);
                next[i] = { id: entry.id, count: added };
                remaining -= added;
            }
            if(remaining > 0) return { ok: false, slots: cloneSlots(slots), reason: 'inventory-full' };
        }
        return { ok: true, slots: next, reason: null };
    }

    function trimPattern(pattern) {
        if(!Array.isArray(pattern) || pattern.length === 0) return [];
        const width = pattern.reduce((max, row) => Math.max(max, Array.isArray(row) ? row.length : 0), 0);
        const rows = pattern.map(row => {
            const normalized = Array.isArray(row) ? row.slice(0, width) : [];
            while(normalized.length < width) normalized.push(null);
            return normalized;
        });
        while(rows.length && rows[0].every(cell => cell == null || cell === 0)) rows.shift();
        while(rows.length && rows[rows.length - 1].every(cell => cell == null || cell === 0)) rows.pop();
        if(!rows.length) return [];
        let left = Infinity, right = -1;
        for(const row of rows) for(let x = 0; x < row.length; x++) {
            if(row[x] != null && row[x] !== 0) { left = Math.min(left, x); right = Math.max(right, x); }
        }
        if(right < left) return [];
        return rows.map(row => row.slice(left, right + 1).map(cell => cell || null));
    }

    function patternsEqual(a, b) {
        return a.length === b.length && a.every((row, y) =>
            row.length === b[y].length && row.every((cell, x) => cell === b[y][x]));
    }

    function matchShapedRecipe(grid, recipe) {
        const actual = trimPattern(grid);
        const expected = trimPattern(recipe && recipe.pattern);
        if(patternsEqual(actual, expected)) return { matched: true, mirrored: false };
        if(recipe && recipe.allowMirror) {
            const mirrored = expected.map(row => row.slice().reverse());
            if(patternsEqual(actual, mirrored)) return { matched: true, mirrored: true };
        }
        return { matched: false, mirrored: false };
    }

    function migrateDocument(document, currentVersion, migrations) {
        if(!document || typeof document !== 'object' || Array.isArray(document)) return null;
        let next = JSON.parse(JSON.stringify(document));
        let version = Number.isInteger(next.schemaVersion) ? next.schemaVersion :
            (Number.isInteger(next.version) ? next.version : 1);
        if(version < 1 || version > currentVersion) return null;
        while(version < currentVersion) {
            const migration = migrations && migrations[version];
            if(typeof migration !== 'function') return null;
            next = migration(next);
            if(!next || typeof next !== 'object' || Array.isArray(next)) return null;
            version++;
            next.version = version;
            next.schemaVersion = version;
        }
        next.version = currentVersion;
        next.schemaVersion = currentVersion;
        return next;
    }

    function advanceFixedStep(accumulator, elapsedSeconds, options) {
        const step = options && options.step > 0 ? options.step : 1 / 60;
        const maxSteps = options && options.maxSteps > 0 ? Math.floor(options.maxSteps) : 8;
        const cappedElapsed = Math.min(Math.max(0, elapsedSeconds || 0), step * maxSteps);
        let remainder = Math.max(0, accumulator || 0) + cappedElapsed;
        let steps = Math.min(maxSteps, Math.floor((remainder + 1e-12) / step));
        remainder -= steps * step;
        if(steps === maxSteps && remainder >= step) remainder %= step;
        return { steps, accumulator: remainder, alpha: Math.min(1, remainder / step) };
    }

    function computeRenderSize(cssWidth, cssHeight, devicePixelRatio, renderScale, maxDevicePixelRatio) {
        const widthCss = Math.max(1, Math.floor(Number(cssWidth) || 1));
        const heightCss = Math.max(1, Math.floor(Number(cssHeight) || 1));
        const scale = Math.max(0.5, Math.min(1, Number(renderScale) || 1));
        const cap = Math.max(1, Number(maxDevicePixelRatio) || 2);
        const cappedDpr = Math.min(Math.max(1, Number(devicePixelRatio) || 1), cap);
        const pixelRatio = cappedDpr * scale;
        return {
            cssWidth: widthCss,
            cssHeight: heightCss,
            width: Math.max(1, Math.round(widthCss * pixelRatio)),
            height: Math.max(1, Math.round(heightCss * pixelRatio)),
            cappedDpr,
            renderScale: scale,
            pixelRatio
        };
    }

    function selectScheduledWeather(scheduleIndex, biome) {
        const roll = createRng('candy-weather', scheduleIndex, biome)();
        if(roll < 0.52) return 'clear';
        if(biome === 1) return roll < 0.88 ? 'sugar-snow' : 'candy-storm';
        if(biome === 4) return roll < 0.9 ? 'sherbet-mist' : 'sprinkles';
        if(biome === 2) return 'sherbet-mist';
        return roll < 0.86 ? 'sprinkles' : 'candy-storm';
    }

    function getSwordDamage(itemId, firstSwordId) {
        const base=Number.isInteger(firstSwordId)?firstSwordId:113;
        if(!Number.isInteger(itemId)||itemId<base||itemId>base+20||(itemId-base)%4!==0)return 1;
        return [4,5,6,5,8,10][Math.floor((itemId-base)/4)]||1;
    }

    function advanceOven(oven,elapsed,recipe,fuelValues,maxStack) {
        const next=JSON.parse(JSON.stringify(oven||{}));
        next.input=next.input||null;next.fuel=next.fuel||null;next.output=next.output||null;
        next.burnTime=Math.max(0,Number(next.burnTime)||0);next.progress=Math.max(0,Number(next.progress)||0);
        let remaining=Math.max(0,Math.min(300,Number(elapsed)||0)),completed=0;
        const outputLimit=Math.max(1,maxStack||64);
        function valid(){return recipe&&next.input&&next.input.id===recipe.inputId&&next.input.count>=recipe.inputCount&&(!next.output||(next.output.id===recipe.outputId&&next.output.count+recipe.outputCount<=outputLimit));}
        while(remaining>1e-6&&completed<64&&valid()) {
            if(next.burnTime<=1e-6){const fuelValue=next.fuel&&fuelValues[next.fuel.id];if(!fuelValue)break;next.fuel.count--;if(next.fuel.count<=0)next.fuel=null;next.burnTime=fuelValue;}
            const needed=Math.max(0.001,recipe.smeltTime-next.progress),step=Math.min(remaining,next.burnTime,needed);
            next.burnTime-=step;next.progress+=step;remaining-=step;
            if(next.progress+1e-6>=recipe.smeltTime){next.input.count-=recipe.inputCount;if(next.input.count<=0)next.input=null;if(next.output)next.output.count+=recipe.outputCount;else next.output={id:recipe.outputId,count:recipe.outputCount};next.progress=0;completed++;}
        }
        next.lit=next.burnTime>0&&valid();
        return {state:next,completed,consumedSeconds:(Math.max(0,Math.min(300,Number(elapsed)||0))-remaining)};
    }

    function propagateBounded(sources, getNeighbors, budget) {
        const limit = Math.max(0, Math.floor(Number(budget) || 0));
        const queue = Array.isArray(sources) ? sources.slice() : [];
        const visited = new Set();
        const order = [];
        while(queue.length && order.length < limit) {
            const node = queue.shift();
            const key = typeof node === 'string' ? node : JSON.stringify(node);
            if(visited.has(key)) continue;
            visited.add(key);
            order.push(node);
            const neighbors = typeof getNeighbors === 'function' ? getNeighbors(node) : [];
            if(Array.isArray(neighbors)) queue.push(...neighbors);
        }
        return { order, visited, truncated: queue.length > 0 };
    }

    return {
        hashString,
        mixSeed,
        createRng,
        cloneSlots,
        countInSlots,
        transactInventory,
        trimPattern,
        matchShapedRecipe,
        migrateDocument,
        advanceFixedStep,
        computeRenderSize,
        selectScheduledWeather,
        getSwordDamage,
        advanceOven,
        propagateBounded
    };
});
