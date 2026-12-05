import type { ContentData } from './types'
import { chapter01 } from './chapters/01-village'
import { chapter02 } from './chapters/02-otomo'
import { chapter03 } from './chapters/03-quests'
import { chapter04 } from './chapters/04-environments'
import { chapter05 } from './chapters/05-combat'
import { chapter06 } from './chapters/06-weapons'
import { chapter07 } from './chapters/07-items'
import { chapter08 } from './chapters/08-armor'
import { chapter09 } from './chapters/09-monsters'
import { chapter10 } from './chapters/10-advanced'
import { vocabDict } from './vocab'

export const contentData: ContentData = {
  vocabDict,
  chapters: [
    chapter01,
    chapter02,
    chapter03,
    chapter04,
    chapter05,
    chapter06,
    chapter07,
    chapter08,
    chapter09,
    chapter10,
  ],
}
