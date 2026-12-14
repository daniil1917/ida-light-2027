import { RiRestartLine } from '@remixicon/react'
import { IdaButton } from './IdaButton'

export function ErrorScreen({ message }: { message: string }) {
  return <section className="message-screen" role="alert"><span className="eyebrow">Ида Лайт</span>
    <h1>Не удалось<br />загрузить игру</h1><p>{message}</p>
    <IdaButton trailingIcon={({ size }) => <RiRestartLine size={size} aria-hidden="true" />} onClick={() => window.location.reload()}>Открыть заново</IdaButton>
  </section>
}
