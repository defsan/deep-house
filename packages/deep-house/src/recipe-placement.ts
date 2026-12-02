// Playback requirements, distinct from a recipe's measured bird box and a
// style's taste/probabilities. Unsupported contexts are refused, never guessed.
export interface RecipePlacement {
  roles: string[];
  grammar: string;
  beatsPerBar: number;
  drums?: boolean;
  kits?: string[];
  /**
   * the row's drum lanes play as it wrote them: no build, stop or landing is laid over them (round bigbeat-drums-fix,
   * 11-06, for the mined big beat rows; a row fact since rc-fix-rules, 11-10, where it had been read off `origin` and
   * the break kit, which every mined Drum & Bass row also names)
   */
  keepsDrums?: boolean;
}
export interface RecipeSource extends RecipePlacement { id: string; revision: number }
export function placementProblems(p: any): string[] {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ['placement must be an object'];
  const bad: string[] = [];
  if (Object.keys(p).some(k=>!['roles','grammar','beatsPerBar','drums','kits','keepsDrums'].includes(k))) bad.push('unknown placement field');
  if (!Array.isArray(p.roles) || !p.roles.length || p.roles.some((r: unknown)=>typeof r!=='string'||!r.trim())
    || new Set(p.roles).size!==p.roles.length) bad.push('placement needs unique logical roles');
  if (typeof p.grammar!=='string'||!p.grammar.trim()) bad.push('placement needs a grammar');
  if (!Number.isSafeInteger(p.beatsPerBar)||p.beatsPerBar<1) bad.push('placement needs a positive meter');
  if (p.drums!==undefined && typeof p.drums!=='boolean') bad.push('placement drums must be boolean');
  if (p.keepsDrums!==undefined && p.keepsDrums!==true) bad.push('placement keepsDrums is true or absent');
  if (p.kits!==undefined && (!Array.isArray(p.kits)||!p.kits.length||p.kits.some((k: unknown)=>typeof k!=='string'||!k.trim())
    || new Set(p.kits).size!==p.kits.length)) bad.push('placement needs unique kit names');
  return bad;
}
