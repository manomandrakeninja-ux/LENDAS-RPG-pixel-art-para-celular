// Bloqueio do escudo e Aparar (Parry): em cada janela de ~1 s só os 2 primeiros atacantes distintos
// que acertam têm o dano reduzido; golpes bem aparados (de frente com postura pronta ou contra-guarda
// logo após esquiva/golpe) ativam Aparar com maior mitigação e recompensa. Lógica pura (Node).

export const SHIELD_BLOCK = Object.freeze({
  windowMs: 1000,
  maxBlocked: 2,
  ratio: 0.6,
  facingBonus: 0.08,
  backPenalty: 0.1,
  parryRatio: 0.85,
  parryCooldownMs: 3200,
  parryWindowMs: 320,
  parryStaminaReward: 12,
  parryShoutReward: 10,
  parryStaggerMs: 550
});

export class ShieldBlocker {
  constructor(config = SHIELD_BLOCK) {
    this.config = { ...SHIELD_BLOCK, ...config };
    this.windowStart = -Infinity;
    this.blocked = new Set();
    this.parryReadyUntil = -Infinity;
    this.lastParryAt = -Infinity;
    this.lastResult = { ratio: 0, parried: false, directional: 'neutral' };
  }

  /** Abre uma janela curta de Aparar (ex.: ao concluir uma esquiva ou iniciar contra-guarda). */
  openParryWindow(now, durationMs = this.config.parryWindowMs) {
    if (!Number.isFinite(now)) return;
    this.parryReadyUntil = Math.max(this.parryReadyUntil, now + durationMs);
  }

  /**
   * Um acerto de `sourceId` no instante `now` (ms): devolve a fração bloqueada (0 se não couber).
   * `options.facingDot`: cosseno entre a direção do jogador e a direção até o atacante (-1..1).
   */
  tryBlock(sourceId, now, options = {}) {
    const result = this.evaluateBlock(sourceId, now, options);
    this.lastResult = result;
    return result.ratio;
  }

  /** Versão detalhada usada pelo Player para distinguir bloqueio normal e Aparar (Parry). */
  evaluateBlock(sourceId, now, options = {}) {
    if (now - this.windowStart >= this.config.windowMs) {
      this.windowStart = now;
      this.blocked.clear();
    }
    const alreadyBlocked = this.blocked.has(sourceId);
    if (!alreadyBlocked && this.blocked.size >= this.config.maxBlocked) {
      return { ratio: 0, parried: false, directional: 'overflow' };
    }
    this.blocked.add(sourceId);

    const facingDot = Number.isFinite(options.facingDot) ? options.facingDot : null;
    const isFacing = facingDot === null ? false : facingDot >= 0.3;
    const isFromBehind = facingDot !== null && facingDot < -0.35;
    const cooldownReady = now - this.lastParryAt >= this.config.parryCooldownMs;
    const activeWindow = now <= this.parryReadyUntil;

    // Aparar perfeito: jogador de frente para o golpe (ou com janela ativa pós-esquiva) e recarga pronta.
    if (cooldownReady && !alreadyBlocked && (activeWindow || (isFacing && options.allowPassiveParry))) {
      this.lastParryAt = now;
      this.parryReadyUntil = -Infinity;
      return {
        ratio: this.config.parryRatio,
        parried: true,
        directional: isFacing ? 'front' : 'counter'
      };
    }

    let ratio = this.config.ratio;
    let directional = 'neutral';
    if (isFacing) {
      ratio = Math.min(0.75, ratio + this.config.facingBonus);
      directional = 'front';
    } else if (isFromBehind) {
      ratio = Math.max(0.4, ratio - this.config.backPenalty);
      directional = 'back';
    }
    return { ratio, parried: false, directional };
  }
}

/** Dano bruto depois do bloqueio (antes da defesa). */
export function blockedDamage(amount, blockRatio) {
  return amount * (1 - blockRatio);
}
