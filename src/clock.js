/**
 * Runs in the page, before its own scripts. Until it is frozen, the page behaves normally.
 * Once frozen, time only moves when asked to: animations then play at their exact speed,
 * however long each screenshot takes.
 */
export function installClock() {
  const REFRESH = 1000 / 60;
  const real = {
    now: performance.now.bind(performance),
    Date,
    setTimeout: window.setTimeout.bind(window),
    setInterval: window.setInterval.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  };
  const timers = new Map();
  const animationFrames = new Map();
  const heldAnimations = new WeakSet();
  const initialAnimations = new WeakSet();
  const heldVideos = new Map(); // With their position, in seconds.
  let frozen = false;
  let time = 0;
  let dateOffset = 0;
  let nextId = 1e9; // Far from the identifiers given by the browser.

  const now = () => (frozen ? time : real.now());

  function call(callback, ...args) {
    try {
      callback.apply(window, args);
    } catch (error) {
      console.error(error);
    }
  }

  function addTimer(callback, delay, args, repeat) {
    if (typeof callback !== "function") return (repeat ? real.setInterval : real.setTimeout)(callback, delay, ...args);
    const period = Math.max(1, Number(delay) || 0);
    const timer = { callback, args, due: now() + period, period: repeat ? period : null };
    let id;
    if (frozen) {
      id = nextId++;
    } else if (repeat) {
      id = real.setInterval(() => {
        timer.due = real.now() + period;
        callback.apply(window, args);
      }, delay);
    } else {
      id = real.setTimeout(() => {
        timers.delete(id);
        callback.apply(window, args);
      }, delay);
    }
    timers.set(id, timer);
    return id;
  }

  function clearTimer(id) {
    timers.delete(id);
    real.clearTimeout(id);
  }

  window.setTimeout = (callback, delay, ...args) => addTimer(callback, delay, args, false);
  window.setInterval = (callback, delay, ...args) => addTimer(callback, delay, args, true);
  window.clearTimeout = clearTimer;
  window.clearInterval = clearTimer;
  window.requestAnimationFrame = (callback) => {
    const id = frozen
      ? nextId++
      : real.requestAnimationFrame((timestamp) => {
          animationFrames.delete(id);
          callback(timestamp);
        });
    animationFrames.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    animationFrames.delete(id);
    real.cancelAnimationFrame(id);
  };
  performance.now = now;

  function runTimers() {
    for (;;) {
      let next;
      for (const [id, timer] of timers) {
        if (timer.due <= time && (!next || timer.due < next.timer.due)) next = { id, timer };
      }
      if (!next) return;
      if (next.timer.period === null) timers.delete(next.id);
      else next.timer.due += next.timer.period;
      call(next.timer.callback, ...next.timer.args);
    }
  }

  function runAnimationFrames() {
    const callbacks = [...animationFrames.values()];
    animationFrames.clear();
    for (const callback of callbacks) call(callback, time);
  }

  /** Take control of the CSS animations and videos that started since the last call. */
  function holdMedia() {
    let found = false;
    for (const animation of document.getAnimations()) {
      // Animations bound to the scroll position do not depend on time.
      if (heldAnimations.has(animation) || animation.playState !== "running") continue;
      if (animation.timeline !== document.timeline) continue;
      heldAnimations.add(animation);
      // Those started since the clock is frozen have only moved in real time, which does not count.
      const position = initialAnimations.has(animation) ? animation.currentTime : 0;
      animation.pause();
      animation.currentTime = position; // Otherwise it would only stop at the next refresh.
      found = true;
    }
    for (const video of document.querySelectorAll("video")) {
      if (heldVideos.has(video) || video.paused || !Number.isFinite(video.duration)) continue;
      heldVideos.set(video, video.currentTime);
      video.pause();
      found = true;
    }
    return found;
  }

  function advanceAnimations(elapsed) {
    for (const animation of document.getAnimations()) {
      if (!heldAnimations.has(animation) || animation.playState !== "paused") continue;
      const position = Number(animation.currentTime) + elapsed * animation.playbackRate;
      const end = Number(animation.effect?.getComputedTiming().endTime);
      if (position >= end) animation.finish(); // Fires the events the page may be waiting for.
      else animation.currentTime = Math.max(0, position);
    }
  }

  function advanceVideos(elapsed) {
    return Promise.all([...heldVideos].map(([video, previous]) => {
      const position = previous + (elapsed / 1000) * video.playbackRate;
      if (position >= video.duration && !video.loop) return null;
      heldVideos.set(video, position);
      // Seeking is slow, so videos out of the screen are left alone.
      const { top, bottom } = video.getBoundingClientRect();
      if (bottom <= 0 || top >= innerHeight) return null;
      const seeked = new Promise((resolve) => video.addEventListener("seeked", resolve, { once: true }));
      video.currentTime = position % video.duration;
      return Promise.race([seeked, new Promise((resolve) => real.setTimeout(resolve, 500))]);
    }));
  }

  const rendered = () => new Promise((resolve) => {
    real.requestAnimationFrame(() => real.requestAnimationFrame(resolve));
  });

  window[Symbol.for("website-to-gif")] = {
    freeze() {
      time = real.now();
      dateOffset = real.Date.now() - time;
      frozen = true;
      for (const id of timers.keys()) real.clearTimeout(id);
      for (const id of animationFrames.keys()) real.cancelAnimationFrame(id);
      const currentDate = () => Math.round(dateOffset + time);
      window.Date = new Proxy(real.Date, {
        construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [currentDate()], newTarget),
        apply: () => new real.Date(currentDate()).toString(),
        get: (target, key) => (key === "now" ? currentDate : Reflect.get(target, key)),
      });
      for (const animation of document.getAnimations()) initialAnimations.add(animation);
      holdMedia();
    },

    /** Move time forward, scroll, and wait until the page is displayed. */
    async advance(elapsed, y) {
      const end = time + elapsed;
      while (time < end - 1e-6) {
        time = Math.min(end, time + REFRESH);
        runTimers();
        runAnimationFrames();
      }
      advanceAnimations(elapsed);
      await advanceVideos(elapsed);
      window.scrollTo({ top: y, behavior: "instant" });
      await rendered();
      if (holdMedia()) await rendered();
    },
  };
}
