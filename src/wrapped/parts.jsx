import { useEffect, useState } from "react";

const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Counts up when the slide appears. `digits` keeps ratings at two decimals.
export function Count({ value, digits = 0, suffix = "" }) {
  const [shown, setShown] = useState(() => (reduced() ? value : 0));
  useEffect(() => {
    if (reduced()) { setShown(value); return undefined; }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min(1, (now - start) / 1100);
      setShown(value * (1 - (1 - progress) ** 3));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // Slow or throttled animation must never leave a wrong number on screen.
    const settle = setTimeout(() => { cancelAnimationFrame(frame); setShown(value); }, 1300);
    return () => { cancelAnimationFrame(frame); clearTimeout(settle); };
  }, [value]);
  return <span className="w-count">{shown.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}{suffix}</span>;
}

// Small line above, or a sentence below, the main idea of a slide.
export const Lead = ({ children }) => <p className="w-lead w-in">{children}</p>;
export const Note = ({ children }) => <p className="w-note w-in">{children}</p>;
export const Headline = ({ children, size = "l" }) => <h2 className={`w-headline w-headline-${size} w-in`}>{children}</h2>;
export const BigNumber = ({ children, label }) => <div className="w-big w-in"><strong>{children}</strong>{label && <span>{label}</span>}</div>;

// A labelled figure; put several inside <Figures>.
export const Figures = ({ children }) => <dl className="w-figures w-in">{children}</dl>;
export const Figure = ({ label, children }) => <div><dt>{label}</dt><dd>{children}</dd></div>;

// Ranked or plain list. rows: [{ key, lead?, title, detail?, value? , onClick? }]
export function Rows({ rows }) {
  return <ol className="w-rows">{rows.map((row, index) => {
    const body = <>{row.lead != null && <i>{row.lead}</i>}<span><strong>{row.title}</strong>{row.detail && <small>{row.detail}</small>}</span>{row.value != null && <b>{row.value}</b>}</>;
    return <li key={row.key ?? index} className="w-in" style={{ "--d": index }}>{row.onClick ? <button type="button" onClick={row.onClick}>{body}</button> : <div>{body}</div>}</li>;
  })}</ol>;
}
export const Action = ({ children, onClick }) => <button type="button" className="w-action w-in" onClick={onClick}>{children}</button>;

// Rough Arial Black widths, so one long word never leaves the slide.
export const letter = (char) => (/[iljtfrI.|' -]/.test(char) ? 0.46 : /[mwMW@]/.test(char) ? 1.02 : /[A-Z]/.test(char) ? 0.82 : 0.69);
export const widest = (text) => Math.max(...String(text).split(/\s+/).map((word) => [...word].reduce((sum, char) => sum + letter(char), 0)));
// `link` shows the same words with links in them.
export function Fit({ children, link, max = 80, share = 100, className = "", d = 0, as: Tag = "h2" }) {
  const size = Math.min(40, (share / widest(children)) * 0.98).toFixed(1);
  return <Tag className={`wp-fit w-in ${className}`} style={{ "--fit": `min(${max}px, ${size}cqw)`, "--d": d }}>{link || children}</Tag>;
}
