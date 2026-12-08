import { useMemo } from 'react'
import { Badge } from '../fluid/badge'
import { defaultIcons } from '../fluid/icon-context'
import { useGameStore } from '../../game/store'
import { getTowerBalance } from '../../game/stability'

export function TowerBalance() {
  const floors = useGameStore(s => s.floors)
  const { percent, direction, collapse } = useMemo(() => getTowerBalance(floors), [floors])
  const balance = 100 - percent
  const BalanceArrow = defaultIcons[direction > 0 ? 'arrow-left' : 'arrow-right']
  const needsCorrection = percent >= 55 && !collapse
  const hint = collapse ? 'Дом падает' : needsCorrection
    ? direction > 0 ? 'Следующий этаж левее' : 'Следующий этаж правее'
    : 'Дом устойчив'
  return <div className="tower-balance">
    <Badge color={percent >= 75 ? 'blue' : 'gray'} role="meter" aria-label="Баланс дома"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={balance}
      aria-valuetext={`${balance}% · ${hint}. При 0% дом упадёт`} title="Чем ниже баланс, тем ближе падение. При 0% дом упадёт.">
      <span className="balance-reading">
        <span>Баланс ·</span>
        <span className="balance-percent"><strong>{balance}%</strong></span>
        <BalanceArrow aria-hidden="true" data-visible={needsCorrection} size={12} />
      </span>
    </Badge>
    <span className="sr-only" role="status" aria-live="polite">{hint}</span>
  </div>
}
