import { RiRestartLine } from '@remixicon/react'
import { useGameStore } from '../../game/store'
export function FeedbackBadge() {
  const feedback = useGameStore(s => s.feedback)
  const collapse = useGameStore(s => s.phase === 'collapse')
  return <div className="feedback-container" role={collapse ? 'alert' : 'status'} aria-live="polite">
    {feedback && (collapse || feedback.result === 'fail') && <span className="winter-glass">
      <RiRestartLine aria-hidden="true" size={18} />
      {collapse ? 'Дом потерял равновесие' : 'Этаж упал · минус жизнь'}
    </span>}
  </div>
}
