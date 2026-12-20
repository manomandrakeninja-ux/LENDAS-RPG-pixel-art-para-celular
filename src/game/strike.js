// A janela só é gasta em um alvo atingido. Chefes nunca sofrem execução.
export function resolveStrike(enemy, amount, {counter = false, finisher = false, element} = {}) {
  const boss = Boolean(enemy.isBoss || enemy.isQuestBoss || enemy.definition?.boss);
  const shock = !boss && Boolean((element === 'ice' && enemy.burn) || (element === 'fire' && enemy.slow));
  const execute = !boss && !enemy.isElite && (counter || finisher) && enemy.health <= enemy.maxHealth * 0.15;
  const guard = !boss && enemy.isElite && !enemy.windupKind && enemy.state === 'chase' &&
    enemy.health < enemy.maxHealth * .5 && !counter && !finisher && !shock;
  const factor = (counter ? 1.75 : 1) * (shock ? 1.5 : 1) * (guard ? .7 : 1);
  const label = execute ? 'FINALIZAÇÃO!' : shock ? 'CHOQUE TÉRMICO!' : counter ? 'CONTRA-ATAQUE!' : guard ? 'DEFESA' : '';
  return { damage: execute ? enemy.health : Math.max(1, Math.round(amount * factor)), label, shock, execute };
}
