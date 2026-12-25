// Research model v1. Units are score points, never probabilities.
// Gamma modulates the last move. It is not a standalone direction signal.
export function adjustment(imbalance, move) {
  if (![imbalance,move].every(Number.isFinite) || Math.abs(imbalance)>1 || move<=-1) return null;
  return -0.18 * imbalance * Math.tanh(move / 0.01);
}
export function candidate(score, imbalance, move) {
  const delta=adjustment(imbalance,move);
  if (!Number.isFinite(score)||delta===null) return null;
  const value=Math.min(1,Math.max(-1,score+delta));
  return {baseline:score,value,delta:value-score,side:Math.abs(value)<.12?0:Math.sign(value)};
}
export function rankScore(points, imbalance, move) {
  const delta=adjustment(imbalance,move);
  if (delta===null || !Number.isFinite(points)) return null;
  return Math.min(20,Math.max(0,points+10*delta));
}
export function pressure(strikes) {
  if (!Array.isArray(strikes) || strikes.length<3) return null;
  let gross=0, net=0;
  const seen=new Set();
  for (const b of strikes) {
    if (!Number.isFinite(b?.g)||!Number.isFinite(b?.k)||b.k<=0||seen.has(b.k)) return null;
    gross+=Math.abs(b.g); net+=b.g; seen.add(b.k);
  }
  return gross>0 && Number.isFinite(gross) ? net/gross : null;
}
