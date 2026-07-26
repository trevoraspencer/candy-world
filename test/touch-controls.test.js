'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const CandyCore = require('../js/core.js');

const IPAD_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

test('iPadOS is detected as a touch tablet despite its desktop user agent', () => {
    const profile = CandyCore.detectDeviceProfile({
        userAgent: IPAD_UA, platform: 'MacIntel', maxTouchPoints: 5,
        screenWidth: 1080, screenHeight: 810, coarsePointer: true
    });
    assert.equal(profile.touch, true);
    assert.equal(profile.ios, true);
    assert.equal(profile.tablet, true);
    assert.equal(profile.phone, false);
});

test('a real Mac is never treated as a touch device', () => {
    const profile = CandyCore.detectDeviceProfile({
        userAgent: MAC_UA, platform: 'MacIntel', maxTouchPoints: 0,
        screenWidth: 1920, screenHeight: 1080, coarsePointer: false
    });
    assert.equal(profile.touch, false);
    assert.equal(profile.tablet, false);
    assert.equal(profile.phone, false);
});

test('phones are touch devices but not tablets', () => {
    const profile = CandyCore.detectDeviceProfile({
        userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5,
        screenWidth: 390, screenHeight: 844, coarsePointer: true
    });
    assert.equal(profile.touch, true);
    assert.equal(profile.tablet, false);
    assert.equal(profile.phone, true);
});

test('an empty environment degrades to a non-touch desktop profile', () => {
    const profile = CandyCore.detectDeviceProfile(undefined);
    assert.equal(profile.touch, false);
    assert.equal(profile.ios, false);
    assert.equal(profile.tablet, false);
});

test('tablet defaults lower the render cost and keep every value in range', () => {
    const defaults = {
        renderScale: 1, maxDevicePixelRatio: 2, viewDistance: 4,
        particleIntensity: 1, hudScale: 1, touchControls: false, fov: 70
    };
    const tuned = CandyCore.recommendedDeviceSettings(
        CandyCore.detectDeviceProfile({ userAgent: IPAD_UA, platform: 'MacIntel', maxTouchPoints: 5, screenWidth: 1080, screenHeight: 810 }),
        defaults
    );
    assert.ok(tuned.renderScale < defaults.renderScale, 'render scale must drop on tablets');
    assert.ok(tuned.viewDistance < defaults.viewDistance, 'view distance must drop on tablets');
    assert.ok(tuned.maxDevicePixelRatio < defaults.maxDevicePixelRatio);
    assert.equal(tuned.touchControls, true);
    assert.equal(tuned.fov, 70, 'unrelated settings are preserved');
    // Values must survive the same sanitizer the saved preferences go through.
    assert.deepEqual(CandyCore.sanitizeGameSettings(tuned, defaults), tuned);
});

test('desktop keeps its defaults untouched', () => {
    const defaults = { renderScale: 1, viewDistance: 4, touchControls: false };
    const profile = CandyCore.detectDeviceProfile({ userAgent: MAC_UA, platform: 'MacIntel', maxTouchPoints: 0 });
    assert.deepEqual(CandyCore.recommendedDeviceSettings(profile, defaults), defaults);
});

test('joystick dead zone suppresses thumb jitter', () => {
    const centered = CandyCore.computeJoystickVector(100, 100, 103, 101, { radius: 64, deadZone: .18 });
    assert.equal(centered.magnitude, 0);
    assert.equal(centered.strafe, 0);
    assert.equal(centered.forward, 0);
    assert.equal(centered.sprint, false);
});

test('pushing the stick up walks forward, down walks back', () => {
    const up = CandyCore.computeJoystickVector(100, 100, 100, 40, { radius: 64 });
    assert.ok(up.forward > 0.6, 'screen-up is forward');
    assert.ok(Math.abs(up.strafe) < 1e-9);
    const down = CandyCore.computeJoystickVector(100, 100, 100, 160, { radius: 64 });
    assert.ok(down.forward < -0.6, 'screen-down is backward');
});

test('pushing the stick right strafes right', () => {
    const right = CandyCore.computeJoystickVector(100, 100, 160, 100, { radius: 64 });
    assert.ok(right.strafe > 0.6);
    assert.ok(Math.abs(right.forward) < 1e-9);
});

test('joystick knob and magnitude clamp at the stick radius', () => {
    const far = CandyCore.computeJoystickVector(100, 100, 100, -400, { radius: 64 });
    assert.equal(Math.round(Math.sqrt(far.knobX * far.knobX + far.knobY * far.knobY)), 64);
    assert.equal(far.magnitude, 1);
    assert.equal(far.forward, 1);
    assert.equal(far.sprint, true, 'a full push sprints');
});

test('a half push moves but does not sprint', () => {
    const half = CandyCore.computeJoystickVector(100, 100, 100, 100 - 32, { radius: 64, sprintAt: .82 });
    assert.ok(half.magnitude > 0 && half.magnitude < 1);
    assert.equal(half.sprint, false);
});

test('look delta matches the mouse convention and clamps pitch', () => {
    const right = CandyCore.applyLookDelta(0, 0, 100, 0, .004);
    assert.ok(right.yaw < 0, 'dragging right decreases yaw, same as mouse look');
    const limit = Math.PI / 2 - .01;
    assert.equal(CandyCore.applyLookDelta(0, 0, 0, -100000, .004).pitch, limit);
    assert.equal(CandyCore.applyLookDelta(0, 0, 0, 100000, .004).pitch, -limit);
});

test('tapping screen center aims exactly where the player is looking', () => {
    const yaw = 0.7, pitch = -0.2;
    const dir = CandyCore.screenPointToRayDirection(512, 384, 1024, 768, yaw, pitch, 70);
    const expected = {
        x: -Math.sin(yaw) * Math.cos(pitch),
        y: Math.sin(pitch),
        z: -Math.cos(yaw) * Math.cos(pitch)
    };
    for(const axis of ['x', 'y', 'z']) {
        assert.ok(Math.abs(dir[axis] - expected[axis]) < 1e-9, `${axis} should match the camera forward vector`);
    }
});

test('tap rays are unit length and point toward the tapped side', () => {
    const size = { w: 1024, h: 768 };
    for(const [px, py] of [[0, 0], [1023, 767], [512, 0], [30, 700]]) {
        const dir = CandyCore.screenPointToRayDirection(px, py, size.w, size.h, 0, 0, 70);
        const length = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z);
        assert.ok(Math.abs(length - 1) < 1e-9, 'ray must be normalized');
    }
    // At yaw 0 the camera faces -Z with +X to the right.
    assert.ok(CandyCore.screenPointToRayDirection(900, 384, size.w, size.h, 0, 0, 70).x > 0);
    assert.ok(CandyCore.screenPointToRayDirection(100, 384, size.w, size.h, 0, 0, 70).x < 0);
    assert.ok(CandyCore.screenPointToRayDirection(512, 100, size.w, size.h, 0, 0, 70).y > 0, 'tapping high aims up');
    assert.ok(CandyCore.screenPointToRayDirection(512, 700, size.w, size.h, 0, 0, 70).y < 0, 'tapping low aims down');
});

test('a wider field of view spreads the same tap further off-axis', () => {
    const narrow = CandyCore.screenPointToRayDirection(900, 384, 1024, 768, 0, 0, 55);
    const wide = CandyCore.screenPointToRayDirection(900, 384, 1024, 768, 0, 0, 95);
    assert.ok(wide.x > narrow.x);
});

test('touch zones split move from look and keep the HUD strip clear', () => {
    const w = 1024, h = 768;
    assert.equal(CandyCore.classifyTouchZone(120, 600, w, h), 'move');
    assert.equal(CandyCore.classifyTouchZone(800, 600, w, h), 'look');
    assert.equal(CandyCore.classifyTouchZone(120, 40, w, h), 'look', 'top strip never grabs the stick');
});

test('the stick only claims the lower-left, leaving the rest tappable', () => {
    const w = 1024, h = 768;
    // Where a thumb actually rests while holding a tablet.
    assert.equal(CandyCore.classifyTouchZone(100, 700, w, h), 'move');
    assert.equal(CandyCore.classifyTouchZone(400, 560, w, h), 'move');
    // Everything at or above the horizon stays tappable, including on the left,
    // so blocks and animals over there can still be mined and placed on.
    for(const [x, y] of [[100, 300], [60, 100], [400, 380], [300, 200]]) {
        assert.equal(CandyCore.classifyTouchZone(x, y, w, h), 'look',
            `(${x},${y}) is above the thumb rest and must stay tappable`);
    }
    // The right side is never the stick, however low the touch is.
    assert.equal(CandyCore.classifyTouchZone(900, 760, w, h), 'look');
});

test('taps are separated from look drags by travel and duration', () => {
    assert.equal(CandyCore.isTapGesture(4, 120), true);
    assert.equal(CandyCore.isTapGesture(120, 120), false, 'a long drag is a look, not a tap');
    assert.equal(CandyCore.isTapGesture(4, 4000), false, 'a long hold is a mine, not a tap');
});

test('touch settings are clamped by the shared sanitizer', () => {
    const defaults = { touchSensitivity: .0038, touchControlScale: 1, touchTapToInteract: true, touchControls: false };
    const wild = CandyCore.sanitizeGameSettings(
        { touchSensitivity: 99, touchControlScale: -4, touchTapToInteract: 'yes', touchControls: true },
        defaults
    );
    assert.equal(wild.touchSensitivity, .009);
    assert.equal(wild.touchControlScale, .75);
    assert.equal(wild.touchTapToInteract, true, 'a non-boolean leaves the default in place');
    assert.equal(wild.touchControls, true);
});

test('a world imported from a laptop cannot disable a tablet\'s controls', () => {
    // The documented way to move a world between devices is Export/Import JSON.
    // The save carries the settings of the machine that wrote it, so a laptop
    // world must not turn off the only controls an iPad has.
    const tablet = {
        touchControls: true, touchSensitivity: .0038, touchControlScale: 1, touchTapToInteract: true,
        renderScale: .75, maxDevicePixelRatio: 1.5, viewDistance: 3,
        fov: 70, masterVolume: .8, reducedMotion: false
    };
    const fromLaptop = {
        touchControls: false, touchSensitivity: .009, touchControlScale: 1.6, touchTapToInteract: false,
        renderScale: 1, maxDevicePixelRatio: 2, viewDistance: 5,
        fov: 90, masterVolume: .2, reducedMotion: true
    };
    const restored = CandyCore.restoreWorldSettings(tablet, fromLaptop);

    assert.equal(restored.touchControls, true, 'the tablet must keep its on-screen controls');
    assert.equal(restored.touchTapToInteract, true);
    assert.equal(restored.touchSensitivity, .0038);
    assert.equal(restored.touchControlScale, 1);
    assert.equal(restored.renderScale, .75, 'the tablet keeps its own performance tuning');
    assert.equal(restored.maxDevicePixelRatio, 1.5);
    assert.equal(restored.viewDistance, 3);

    // Everything that genuinely belongs to the world still travels with it.
    assert.equal(restored.fov, 90);
    assert.equal(restored.masterVolume, .2);
    assert.equal(restored.reducedMotion, true);
});

test('every device-local setting is actually a real setting', () => {
    const defaults = {
        renderScale: 1, maxDevicePixelRatio: 2, viewDistance: 4, touchControls: false,
        touchSensitivity: .0038, touchControlScale: 1, touchTapToInteract: true, fov: 70
    };
    for(const key of CandyCore.DEVICE_LOCAL_SETTINGS) {
        assert.ok(Object.prototype.hasOwnProperty.call(defaults, key),
            `${key} is listed as device-local but is not a setting — a typo here silently restores it`);
    }
});

test('restoring settings tolerates a missing or malformed save block', () => {
    const current = { fov: 70, touchControls: true };
    for(const bad of [null, undefined, 'nope', 42, []]) {
        assert.deepEqual(CandyCore.restoreWorldSettings(current, bad), current);
    }
    // Keys the current build does not know about are ignored, not copied in.
    const restored = CandyCore.restoreWorldSettings(current, { fov: 80, somethingRemoved: 1 });
    assert.deepEqual(restored, { fov: 80, touchControls: true });
});
