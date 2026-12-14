import { useMemo } from 'react'
import { RiArrowLeftLine, RiArrowRightLine } from '@remixicon/react'
import { useGameStore } from '../../game/store'
import { getTowerBalance } from '../../game/stability'

export function TowerBalance() {
  const floors = useGameStore(s => s.floors)
  const { percent, direction, collapse } = useMemo(() => getTowerBalance(floors), [floors])
  const balance = 100 - percent
  const BalanceArrow = direction > 0 ? RiArrowLeftLine : RiArrowRightLine
  const needsCorrection = percent >= 55 && !collapse
  const hint = collapse ? 'Дом падает' : needsCorrection
    ? direction > 0 ? 'Следующий этаж левее' : 'Следующий этаж правее'
    : 'Дом устойчив'
  return <div className="tower-balance">
    <div role="meter" aria-label="Баланс дома"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={balance}
      aria-valuetext={`${balance}% · ${hint}. При 0% дом упадёт`} title="Чем ниже баланс, тем ближе падение. При 0% дом упадёт.">
      <span className="balance-reading">
        <span>Баланс {balance}%</span>
        {needsCorrection && <BalanceArrow aria-hidden="true" size={14} />}
      </span>
    </div>
    <span className="sr-only" role="status" aria-live="polite">{hint}</span>
  </div>
}
