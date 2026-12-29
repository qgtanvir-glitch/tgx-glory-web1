// Free Fire squad glory reference table (verified in-game formula)
// Base placement glory for squad mode:
const PLACEMENT_GLORY = { 1: 100, 2: 80, 3: 65, 4: 55, 5: 45, 6: 35, 7: 25, 8: 15, 9: 10, 10: 5 };

function calcGlory({ placement, kills = 0, map = 'normal' }) {
  const base = PLACEMENT_GLORY[placement] ?? 0;
  const killGlory = kills * 5;
  const mapBonus = map === 'ranked' ? 1.2 : 1;
  return Math.round((base + killGlory) * mapBonus);
}

module.exports = { calcGlory };
