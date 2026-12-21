import { publicAsset } from '../app/publicAsset'
import { readPreference, writePreference } from './storage'

export interface Greeting {
  id: string
  title: string
  text: string
  artwork: string
  width: number
  height: number
  alt: string
  displaySize?: { width: number; height: number }
}

const printSize = { width: 2380, height: 3368 }
const displaySize = { width: 1190, height: 1684 }

export const GREETINGS: readonly Greeting[] = [
  {
    id: 'wishes-come-true',
    title: 'Исполнение желаний',
    text: 'Пусть всё задуманное сбудется! 2027.',
    alt: 'Стеклянная звезда с синей лентой. Пусть всё задуманное сбудется! 2027.',
  },
  {
    id: 'new-heights',
    title: 'Новые вершины',
    text: 'Новых вершин и больших побед! 2027.',
    alt: 'Синяя стеклянная ёлка со звездой. Новых вершин и больших побед! 2027.',
  },
  {
    id: 'happy-moments',
    title: 'Счастливые моменты',
    text: 'Больше счастливых моментов! 2027.',
    alt: 'Синий бархатный шар с лентой. Больше счастливых моментов! 2027.',
  },
  {
    id: 'warm-home',
    title: 'Тепло в доме',
    text: 'Пусть в доме всегда будет тепло! 2027.',
    alt: 'Заснеженный дом с тёплым светом в окнах внутри стеклянного шара. Пусть в доме всегда будет тепло! 2027.',
  },
].map(greeting => ({
  ...greeting,
  artwork: publicAsset(`postcards/${greeting.id}.png`),
  ...printSize,
  displaySize,
}))

export const findGreeting = (id: string | null): Greeting | undefined => GREETINGS.find(greeting => greeting.id === id)

let lastGreetingId: string | null = null

export function selectGreeting(): Greeting {
  const previous = lastGreetingId ?? readPreference('last-greeting')
  const eligible = GREETINGS.filter(greeting => greeting.id !== previous)
  const choices = eligible.length ? eligible : GREETINGS
  const greeting = choices[Math.floor(Math.random() * choices.length)]
  lastGreetingId = greeting.id
  writePreference('last-greeting', greeting.id)
  return greeting
}
