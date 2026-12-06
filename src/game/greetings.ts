import { readPreference, writePreference } from './storage'
import { publicAsset } from '../app/publicAsset'

export interface Greeting { id: string; title: string; text: string; artwork: string; width: number; height: number; alt: string }
export const GREETINGS: readonly Greeting[] = [
  { id: 'reindeer', title: 'С Новым годом!', text: 'Счастливого Нового года! Ида Лайт.',
    artwork: publicAsset('postcards/reindeer.png'), width: 1052, height: 1494,
    alt: 'Счастливого Нового года. Бело-золотой олень на синей новогодней открытке.' },
  { id: 'paper-tree', title: 'Начало прекрасного', text: 'С Новым годом! 2027. Пусть новый год станет началом прекрасного.',
    artwork: publicAsset('postcards/paper-tree.png'), width: 1052, height: 1494,
    alt: 'Красно-синяя открытка с объёмной бумажной ёлкой. С Новым годом, 2027. Пусть новый год станет началом прекрасного.' },
  { id: 'metal-tree', title: 'Металлическая ёлка', text: 'С Новым годом!',
    artwork: publicAsset('postcards/metal-tree.png'), width: 1086, height: 1448,
    alt: 'Серебристая ёлка из звёзд на синем фоне. С Новым годом!' },
  { id: 'winter-wish', title: 'Пусть всё станет реальностью', text: 'Пусть всё, что было в планах, станет реальностью.',
    artwork: publicAsset('postcards/winter-wish.png'), width: 1085, height: 1450,
    alt: 'Заснеженная ёлка с подарком и фонарём. Пусть всё, что было в планах, станет реальностью.' },
  { id: 'vintage-rates', title: 'Пусть падает только ставка', text: 'Пусть падает только ставка. Счастливого 2027-го! Низких ставок и высоких продаж!',
    artwork: publicAsset('postcards/vintage-rates.png'), width: 1060, height: 1484,
    alt: 'Винтажный портрет в шапке Деда Мороза. Пусть падает только ставка. Счастливого 2027-го! Низких ставок и высоких продаж!' },
  { id: 'pixel-achievement', title: '2027. Новый уровень', text: 'Достижение разблокировано! Команда совершила апгрейд: ещё больше проектов, сделок и общих побед! С Новым годом!',
    artwork: publicAsset('postcards/pixel-achievement.png'), width: 1024, height: 1536,
    alt: 'Пиксельный город с тремя этапами строительства. 2027. Новый уровень. Достижение разблокировано! Команда совершила апгрейд: ещё больше проектов, сделок и общих побед! С Новым годом!' },
]
export const findGreeting = (id: string | null): Greeting | undefined => GREETINGS.find(greeting => greeting.id === id)
const priorityGreetingIds = new Set(['metal-tree', 'winter-wish', 'vintage-rates', 'pixel-achievement'])
const seenPriorityKey = 'greeting-priority-v1'
const seenPriorityGreetings = new Set<string>()
let lastGreetingId: string | null = null

/** Draw unseen new cards first, then draw from the full collection. */
export function selectGreeting(): Greeting {
  const previous = lastGreetingId ?? readPreference('last-greeting')
    ?? readPreference('greeting:reindeer,paper-tree')
    ?? readPreference('greeting')
  for (const id of readPreference(seenPriorityKey)?.split(',') ?? []) {
    if (priorityGreetingIds.has(id)) seenPriorityGreetings.add(id)
  }
  const eligible = GREETINGS.filter(greeting => greeting.id !== previous)
  const unseen = eligible.filter(({ id }) => priorityGreetingIds.has(id) && !seenPriorityGreetings.has(id))
  const choices = unseen.length ? unseen : eligible
  const selected = choices[Math.floor(Math.random() * choices.length)]
  if (priorityGreetingIds.has(selected.id) && !seenPriorityGreetings.has(selected.id)) {
    seenPriorityGreetings.add(selected.id)
    writePreference(seenPriorityKey, [...seenPriorityGreetings].join(','))
  }
  lastGreetingId = selected.id
  writePreference('last-greeting', selected.id)
  return selected
}
