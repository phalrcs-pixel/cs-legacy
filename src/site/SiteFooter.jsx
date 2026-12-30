import { PHOTO_CREDITS } from "./photoCredits.js";

// The foot of every page, on the public site and in the admin. The licences of the photos ask for these credits.
export const SiteFooter = ({ name, children }) => (
  <footer className="site-foot">
    <strong>{name}</strong>{children}
    <details className="site-credits"><summary>Photo credits</summary>
      <p>Map photos and studio portraits come from Counter-Strike: Global Offensive and belong to Valve. Team logos belong to their teams. The photos below were cropped.</p>
      <ul>{Object.entries(PHOTO_CREDITS).map(([file, credit]) => <li key={file}><a href={credit.source} target="_blank" rel="noreferrer">{credit.player}, {credit.year}</a> by {credit.by}, <a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a></li>)}</ul>
    </details>
  </footer>
);
