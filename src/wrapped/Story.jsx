import { useCallback, useEffect, useRef, useState } from "react";
import "./wrapped.css";

const HOLD_MS = 220;

// slides: [{ id, theme, seconds, content }]. onExit gets the slide that was showing.
// wide: use the whole screen on a computer. A slide taller than the screen scrolls, and scrolling stops its timer.
export function Story({ title, slides, onExit, onPicker, pickerLabel = "Find", wide = false }) {
  // The browser history remembers the slide, so Back from a linked page returns to it.
  const [index, setIndex] = useState(() => Math.min(slides.length - 1, Number(window.history.state?.slide) || 0));
  const [held, setHeld] = useState(false);
  const [stopped, setStopped] = useState(() => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  const [hidden, setHidden] = useState(document.hidden);
  const [reading, setReading] = useState(null);
  const press = useRef(null);
  const slide = slides[index];
  const paused = held || stopped || hidden || reading === slide.id;
  const go = useCallback((step) => setIndex((now) => Math.max(0, Math.min(slides.length - 1, now + step))), [slides.length]);

  useEffect(() => { window.history.replaceState({ ...window.history.state, slide: index }, ""); }, [index]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onExit(slide);
      if (event.target.closest?.("button, input, a") && (event.key === " " || event.key === "Enter")) return;
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === " ") { event.preventDefault(); setStopped((now) => !now); }
    };
    const onVisibility = () => setHidden(document.hidden);
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", onVisibility); };
  }, [go, onExit, slide]);

  function down(event) {
    if (event.target.closest("button, input, a")) return;
    press.current = { at: Date.now(), x: event.clientX, y: event.clientY };
    setHeld(true);
  }
  function up(event) {
    const start = press.current;
    press.current = null;
    setHeld(false);
    if (!start) return;
    const moved = event.clientX - start.x;
    if (Math.abs(moved) > 45) { go(moved < 0 ? 1 : -1); return; }
    if (Date.now() - start.at > HOLD_MS || Math.abs(event.clientY - start.y) > 20) return;
    const box = event.currentTarget.getBoundingClientRect();
    go(event.clientX - box.left < box.width * 0.33 ? -1 : 1);
  }

  return (
    <section className={`w-story w-theme-${slide.theme} ${slide.tone ? "w-toned" : ""} ${paused ? "w-paused" : ""} ${wide ? "w-wide" : ""}`} style={slide.tone ? { "--tone": slide.tone } : undefined} aria-roledescription="story" aria-label={title}>
      <div className="w-bars" aria-hidden="true">
        {slides.map((item, position) => (
          <span key={item.id} className={position < index ? "done" : position === index ? "now" : ""}>
            {/* The bar's own animation is the timer, so pausing one pauses both. */}
            <i style={{ "--s": `${item.seconds || 6}s` }} onAnimationEnd={position === index ? () => go(1) : undefined} />
          </span>
        ))}
      </div>
      <div className="w-top">
        <span>{title}</span>
        <button type="button" onClick={() => setStopped((now) => !now)}>{stopped ? "Play" : "Pause"}</button>
        <button type="button" onClick={onPicker}>{pickerLabel}</button>
        <button type="button" onClick={() => onExit(slide)}>Close</button>
      </div>
      <div className="w-slide" key={slide.id} aria-live="polite" onScroll={() => setReading(slide.id)} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { press.current = null; setHeld(false); }}>
        {slide.content}
      </div>
    </section>
  );
}

// The dark screen behind a story. The page underneath must not scroll.
export function Stage({ label, children }) {
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = before; };
  }, []);
  return <div className="w-stage" role="dialog" aria-modal="true" aria-label={label}>{children}</div>;
}
