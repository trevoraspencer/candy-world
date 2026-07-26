'use strict';

// ====== TOUCH CONTROLS (iPad / tablet) ======
// A Minecraft Bedrock-style control layer for devices with no keyboard and no
// Pointer Lock API (iPadOS Safari supports neither). Everything here is
// additive: on a desktop with a mouse the layer stays hidden and every
// keyboard/mouse path behaves exactly as before.
//
// Gesture model, matching what a player already knows from Bedrock:
//   * left half   — drag to spawn a floating movement stick under the thumb
//   * right half  — drag to look, tap to use/place, press-and-hold to mine
//   * buttons     — jump, sneak/descend, fly, mine, use, and the HUD menus
const CandyTouch = (() => {
    const STICK_RADIUS = 62;          // CSS px at control scale 1
    const HOLD_TO_MINE_MS = 190;      // press longer than this and you are mining
    const TAP_MAX_TRAVEL = 18;        // CSS px of thumb wobble still counted as a tap
    const DOUBLE_TAP_MS = 320;        // jump-button double tap toggles flight

    let layer = null, stick = null, knob = null;
    let moveId = null, lookId = null;
    let originX = 0, originY = 0;
    let lookX = 0, lookY = 0, lookStartX = 0, lookStartY = 0;
    let lookStartTime = 0, lookTravel = 0, lookDragging = false;
    let holdTimer = 0, holdMining = false;
    let lastJumpTap = 0;
    let wired = false;

    function enabled() {
        return !!(game.settings.touchControls && game.touch.supported);
    }

    function scale() {
        return Math.max(.75, Math.min(1.6, Number(game.settings.touchControlScale) || 1));
    }

    // Touch input is suppressed while a menu, the title screen, or the pause
    // overlay owns the screen — those are ordinary DOM UI and handle their own taps.
    function worldInteractive() {
        return game.worldLoaded && !game.paused && !isGameplayInputBlocked();
    }

    function resetAim() {
        game.touch.aimX = null;
        game.touch.aimY = null;
    }

    function releaseMovement() {
        moveId = null;
        game.touch.strafe = 0;
        game.touch.forward = 0;
        game.touch.sprint = false;
        if(stick) stick.hidden = true;
    }

    function stopHoldMining() {
        if(holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
        if(holdMining) {
            holdMining = false;
            game.touch.mining = false;
            resetAim();
        }
    }

    function releaseLook() {
        lookId = null;
        lookDragging = false;
        stopHoldMining();
    }

    // ====== AIMING ======
    // Returns the ray the player is currently aiming along. Defaults to the
    // crosshair; while a finger is aiming at a specific block it follows that
    // point instead, so mobs, villagers, and blocks all resolve to what was
    // actually touched.
    function aimDirection() {
        if(!enabled() || game.touch.aimX == null || !game.settings.touchTapToInteract) return null;
        return CandyCore.screenPointToRayDirection(
            game.touch.aimX, game.touch.aimY,
            window.innerWidth, window.innerHeight,
            game.player.yaw, game.player.pitch,
            game.presentation.currentFov || game.settings.fov
        );
    }

    // Runs a use/place/interact at a screen point, mirroring the mouse
    // secondary-action order: interact with a villager first, then blocks/mobs.
    function useAt(x, y) {
        if(game.settings.touchTapToInteract) { game.touch.aimX = x; game.touch.aimY = y; }
        refreshTargetBlock();
        let handled = handleInteractAction();
        if(!handled) handled = handlePlaceAction();
        // A tap on a mob with nothing placeable in hand should still swing.
        if(!handled) handled = tryAttackMob();
        resetAim();
        refreshTargetBlock();
        return handled;
    }

    // Re-runs the block raycast immediately so an action taken between frames
    // sees the block under the finger rather than last frame's crosshair hit.
    function refreshTargetBlock() {
        if(typeof updateTargetBlock === 'function') updateTargetBlock();
    }

    // ====== GESTURE HANDLERS ======
    function onPointerDown(event) {
        if(!enabled() || event.pointerType === 'mouse') return;
        if(!worldInteractive()) return;
        CandyAudio.unlock();
        game.touch.active = true;
        game.touch.engaged = true;
        const x = event.clientX, y = event.clientY;
        const zone = CandyCore.classifyTouchZone(x, y, window.innerWidth, window.innerHeight);

        if(zone === 'move' && moveId === null) {
            event.preventDefault();
            moveId = event.pointerId;
            originX = x; originY = y;
            showStick(x, y, 0, 0);
            capturePointer(game.canvas, event.pointerId);
            return;
        }
        if(lookId !== null) return;

        event.preventDefault();
        lookId = event.pointerId;
        lookX = lookStartX = x;
        lookY = lookStartY = y;
        lookStartTime = performance.now();
        lookTravel = 0;
        lookDragging = false;
        capturePointer(game.canvas, event.pointerId);
        // Holding still on a block starts mining it, exactly like Bedrock.
        holdTimer = setTimeout(() => {
            holdTimer = 0;
            if(lookId === null || lookDragging || !worldInteractive()) return;
            holdMining = true;
            if(game.settings.touchTapToInteract) { game.touch.aimX = lookX; game.touch.aimY = lookY; }
            refreshTargetBlock();
            strikeOrMine();
        }, HOLD_TO_MINE_MS);
    }

    function onPointerMove(event) {
        if(!enabled() || event.pointerType === 'mouse') return;
        const x = event.clientX, y = event.clientY;

        if(event.pointerId === moveId) {
            event.preventDefault();
            const vector = CandyCore.computeJoystickVector(originX, originY, x, y, { radius: STICK_RADIUS * scale() });
            game.touch.strafe = vector.strafe;
            game.touch.forward = vector.forward;
            game.touch.sprint = vector.sprint;
            showStick(originX, originY, vector.knobX, vector.knobY);
            return;
        }
        if(event.pointerId !== lookId) return;

        event.preventDefault();
        const dx = x - lookX, dy = y - lookY;
        lookTravel += Math.sqrt(dx * dx + dy * dy);
        lookX = x; lookY = y;

        if(holdMining) {
            // Keep mining, but let the aim follow the finger so dragging across
            // a wall chews through it the way it does on Bedrock.
            if(game.settings.touchTapToInteract) { game.touch.aimX = x; game.touch.aimY = y; }
            return;
        }
        if(!lookDragging && lookTravel > TAP_MAX_TRAVEL) {
            lookDragging = true;
            stopHoldMining();
        }
        if(!lookDragging) return;

        const look = CandyCore.applyLookDelta(game.player.yaw, game.player.pitch, dx, dy, game.settings.touchSensitivity);
        game.player.yaw = look.yaw;
        game.player.pitch = look.pitch;
    }

    function onPointerUp(event) {
        releasePointer(game.canvas, event.pointerId);
        if(event.pointerId === moveId) { releaseMovement(); return; }
        if(event.pointerId !== lookId) return;

        const wasMining = holdMining;
        const travel = lookTravel;
        const held = performance.now() - lookStartTime;
        const x = lookX, y = lookY;
        releaseLook();
        if(!enabled() || wasMining || !worldInteractive()) return;
        if(CandyCore.isTapGesture(travel, held, { maxTravel: TAP_MAX_TRAVEL, maxDuration: HOLD_TO_MINE_MS + 140 })) {
            useAt(x, y);
        }
    }

    function showStick(x, y, knobX, knobY) {
        if(!stick) return;
        const size = STICK_RADIUS * scale();
        stick.hidden = false;
        stick.style.left = x + 'px';
        stick.style.top = y + 'px';
        stick.style.width = stick.style.height = (size * 2) + 'px';
        knob.style.transform = `translate(-50%, -50%) translate(${knobX}px, ${knobY}px)`;
    }

    // ====== BUTTONS ======
    // Buttons fire on pointerdown rather than click so they feel immediate and
    // so hold-style actions (mine, sneak) have a matching release.
    // Mirrors the desktop primary click: swing at a mob if one is in the way,
    // otherwise start breaking the block. Without this there is no way to fight
    // anything on a device with no mouse button.
    function strikeOrMine() {
        if(!worldInteractive()) return;
        if(tryAttackMob()) { game.touch.mining = false; return; }
        game.touch.mining = true;
    }

    const HOLD_ACTIONS = {
        mine() { resetAim(); strikeOrMine(); },
        jump() { game.touch.jumpHeld = true; },
        sneak() { game.touch.descendHeld = true; }
    };
    const RELEASE_ACTIONS = {
        mine() { game.touch.mining = false; },
        jump() { game.touch.jumpHeld = false; },
        sneak() { game.touch.descendHeld = false; }
    };
    const TAP_ACTIONS = {
        use() { if(worldInteractive()) { resetAim(); handleInteractAction() || handlePlaceAction(); } },
        fly() {
            if(game.worldMode !== 'creative') return;
            game.flyMode = !game.flyMode;
            if(game.flyMode && game.player.vy < 0) game.player.vy = 0;
            syncControls();
        },
        inventory() { if(!game.paused) toggleInventory(); },
        quests() { if(!game.paused && !game.inventoryOpen) toggleQuestPanel(); },
        pets() { if(!game.paused && !game.inventoryOpen) togglePetPanel(); },
        pause() { if(game.worldLoaded && !game.paused) { clearTouchInput(); openPauseMenu(); } }
    };

    // Capturing the pointer keeps a held button (MINE, JUMP) active even if the
    // thumb drifts off its edge — but the capture must always be handed back,
    // or the element keeps swallowing that pointer id for the rest of the session.
    function capturePointer(element, pointerId) {
        try { element.setPointerCapture(pointerId); } catch(_) { /* capture is best-effort */ }
    }
    function releasePointer(element, pointerId) {
        try {
            if(element.hasPointerCapture && element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
        } catch(_) { /* already released */ }
    }

    function onButtonDown(event) {
        const button = event.currentTarget, action = button.dataset.touch;
        event.preventDefault();
        event.stopPropagation();
        CandyAudio.unlock();
        game.touch.engaged = true;
        button.classList.add('pressed');
        heldButtons.set(event.pointerId, button);
        capturePointer(button, event.pointerId);
        // Double-tapping jump toggles flight in Creative, mirroring double-Space.
        if(action === 'jump' && game.worldMode === 'creative') {
            const now = performance.now();
            if(now - lastJumpTap < DOUBLE_TAP_MS) { lastJumpTap = 0; TAP_ACTIONS.fly(); }
            else lastJumpTap = now;
        }
        if(HOLD_ACTIONS[action]) HOLD_ACTIONS[action]();
        else if(TAP_ACTIONS[action]) {
            TAP_ACTIONS[action]();
            // Opening or closing a panel changes which controls are live. Syncing
            // here rather than waiting for the next frame closes the one-frame
            // window in which the buttons are laid out but not yet hit-testable.
            syncControls();
        }
    }

    // Pointer id -> button, so a pointerup that never reaches the button itself
    // (capture failed, element re-rendered, gesture cancelled) still releases it.
    const heldButtons = new Map();

    function onButtonUp(event) {
        releaseButton(event.pointerId, event.currentTarget);
    }

    function releaseButton(pointerId, button) {
        const target = button || heldButtons.get(pointerId);
        heldButtons.delete(pointerId);
        if(!target) return;
        releasePointer(target, pointerId);
        target.classList.remove('pressed');
        const release = RELEASE_ACTIONS[target.dataset.touch];
        if(release) release();
    }

    function clearTouchInput() {
        releaseMovement();
        releaseLook();
        game.touch.mining = false;
        game.touch.jumpHeld = false;
        game.touch.descendHeld = false;
        resetAim();
        if(layer) for(const button of layer.querySelectorAll('[data-touch]')) button.classList.remove('pressed');
    }

    // ====== LAYER STATE ======
    // Keeps button visibility in sync with the world mode and whichever panel
    // is open, so Creative-only controls never appear in Survival.
    // Called every frame, so it fingerprints the state it renders from and
    // returns immediately when nothing that affects the layer has changed.
    let syncSignature = '';
    function syncControls() {
        if(!layer) return;
        const on = enabled();
        const playing = on && game.worldLoaded && !game.paused && !isGameplayInputBlocked();
        const signature = [on, playing, game.worldMode, game.flyMode, scale()].join('|');
        if(signature === syncSignature) return;
        syncSignature = signature;
        layer.hidden = !on;
        layer.setAttribute('aria-hidden', String(!on));
        document.documentElement.classList.toggle('touch-controls', on);
        document.documentElement.classList.toggle('touch-device', !!game.touch.supported);
        if(!on) { clearTouchInput(); return; }
        layer.style.setProperty('--touch-scale', String(scale()));
        layer.classList.toggle('playing', playing);
        const fly = layer.querySelector('[data-touch="fly"]');
        if(fly) {
            fly.hidden = game.worldMode !== 'creative';
            fly.classList.toggle('active', !!game.flyMode);
            fly.textContent = game.flyMode ? 'LAND' : 'FLY';
        }
        const sneak = layer.querySelector('[data-touch="sneak"]');
        if(sneak) sneak.textContent = game.flyMode ? 'DOWN' : 'SNEAK';
        // CSS decides whether the nudge actually shows; clearing `hidden` only
        // makes it eligible on the small portrait screens that need it.
        const rotate = document.getElementById('rotate-hint');
        if(rotate) rotate.hidden = !playing;
        if(!playing) clearTouchInput();
    }

    function build() {
        if(wired) return;
        layer = document.getElementById('touch-layer');
        if(!layer || !game.canvas) return;
        stick = document.getElementById('touch-stick');
        knob = document.getElementById('touch-stick-knob');
        wired = true;

        game.canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
        game.canvas.addEventListener('pointermove', onPointerMove, { passive: false });
        game.canvas.addEventListener('pointerup', onPointerUp);
        game.canvas.addEventListener('pointercancel', onPointerUp);
        for(const button of layer.querySelectorAll('[data-touch]')) {
            button.addEventListener('pointerdown', onButtonDown, { passive: false });
            button.addEventListener('pointerup', onButtonUp);
            button.addEventListener('pointercancel', onButtonUp);
            button.addEventListener('contextmenu', e => e.preventDefault());
        }
        // Safety net: a lifted finger always ends a held button, even if the
        // release never reaches the button element itself.
        for(const type of ['pointerup', 'pointercancel']) {
            document.addEventListener(type, event => releaseButton(event.pointerId, null), true);
        }
        // Backgrounding the tab must not leave a key stuck down.
        document.addEventListener('visibilitychange', () => { if(document.hidden) clearTouchInput(); });
        window.addEventListener('blur', clearTouchInput);
        syncControls();
    }

    return {
        build,
        sync: syncControls,
        clear: clearTouchInput,
        aimDirection,
        enabled,
        // True while touch is driving the world. Gameplay gates that used to
        // test only game.pointerLocked test this too.
        get engaged() { return enabled() && game.touch.engaged; }
    };
})();

// Gameplay is "engaged" when the player has committed to controlling the world:
// pointer lock on a desktop, or a first touch on a tablet.
function isLookEngaged() {
    return game.pointerLocked || CandyTouch.engaged;
}
