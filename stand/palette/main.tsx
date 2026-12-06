import { mountWinterGame } from '../../src/app/mountWinterGame'

mountWinterGame(new URLSearchParams(location.search).get('palette'))
