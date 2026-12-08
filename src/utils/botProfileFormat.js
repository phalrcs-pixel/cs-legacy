// Canonical effective settings: comments, labels and cosmetic fields do not reset samples.
const norm = value => String(value || '').trim().toLowerCase();
export function resolveBotSettings(source) {
  const templates = new Map(), bots = [], blocks = [];
  let block = null;
  for (const raw of String(source || '').split(/\r?\n/)) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    if (line.toLowerCase() === 'end') {if (block) blocks.push(block); block = null; continue;}
    if (!block) {block = {header:line, settings:{}}; continue;}
    const assignment = line.match(/^(\w+)\s*=\s*(.*?)\s*$/);
    if (!assignment) continue;
    const key = norm(assignment[1]), rawValue = assignment[2].replace(/^"|"$/g, '');
    const value = rawValue !== '' && Number.isFinite(Number(rawValue)) ? Number(rawValue) : norm(rawValue);
    if (key === 'weaponpreference') (block.settings[key] ||= []).push(value);
    else block.settings[key] = value;
  }
  const defaults = blocks.find(b => norm(b.header) === 'default')?.settings;
  for (const b of blocks) {
    const template = b.header.match(/^Template\s+(\S+)$/i);
    if (template) templates.set(norm(template[1]), b.settings);
    else if (/^(Elite|Expert|VeryHard|Hard|Tough)\S*\s+/i.test(b.header)) bots.push(b);
  }
  const signatures = new Map();
  for (const bot of bots) {
    const [declaration, ...name] = bot.header.split(/\s+/);
    const parents = declaration.split('+').map(t => templates.get(norm(t)));
    if (!defaults || parents.some(p => !p)) continue;
    const effective = Object.assign({}, defaults, ...parents, bot.settings);
    for (const key of ['voicepitch','skin','rank','cost']) delete effective[key];
    const canonical = Object.fromEntries(Object.keys(effective).sort().map(k => [k,effective[k]]));
    signatures.set(norm(name.join(' ')), 'settings-v1:' + JSON.stringify(canonical));
  }
  return signatures;
}

export function parseBotProfile(text, fileName = "botprofile.db") {
  const activatedAt = new Date().toISOString();
  const sourceText = String(text || "");
  const calibratedMarker = sourceText.indexOf("// ERA-CALIBRATED 64-TEAM PROFILES");
  const archivedMarker = sourceText.indexOf("// Archived custom profiles", calibratedMarker);
  // The included database keeps Valve's stock bots and archived aliases for
  // compatibility. Only the active 64-team block belongs in roster validation.
  const analysisText = calibratedMarker >= 0
    ? sourceText.slice(calibratedMarker, archivedMarker >= 0 ? archivedMarker : undefined)
    : sourceText;
  const resolved = resolveBotSettings(sourceText);
  const profiles = [];
  const duplicateNames = new Set();
  const seen = new Set();
  const declaration = /^(Elite|Expert|VeryHard|Hard|Tough)([A-Za-z0-9_+.-]*)\s+([^\r\n]+)$/gm;
  let match;

  while ((match = declaration.exec(analysisText)) !== null) {
    const tier = match[1];
    const template = `${match[1]}${match[2]}`;
    const name = match[3].trim();
    const key = norm(name);
    if (seen.has(key)) duplicateNames.add(name);
    seen.add(key);
    profiles.push({
      name,
      tier,
      role: /awp|sniper/i.test(template) ? "AWPer" : "Rifler",
      template,
      configSignature: resolved.get(key) || null,
    });
  }

  if (!profiles.length) {
    throw new Error("No Elite, Expert, VeryHard, Hard, or Tough player profiles were found.");
  }

  return {
    version: 24,
    revisionId: globalThis.crypto?.randomUUID?.() || `profile-${Date.now()}`,
    fileName,
    importedAt: activatedAt,
    activatedAt,
    sourceText,
    profiles,
    duplicateNames: [...duplicateNames],
  };
}

