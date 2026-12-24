'use strict'
// How close the two of them are: five steps along the affection count. The step (not the number) goes into
// what the model reads, so she talks like someone who has known you for that long; the panel shows hearts.
const { T } = require('./i18n')

const STEPS = [
  {
    at: 0,
    name: ['初识', 'Just met'],
    line: ['还在互相打量。多聊几句，她就没那么端着了。', 'Still sizing each other up. Talk a little more and she loosens up.'],
    how: ['你们刚认识不久：好奇，但还有点端着，不开过头的玩笑。', 'You met not long ago: curious, still a little formal, no jokes that go too far.'],
  },
  {
    at: 20,
    name: ['熟人', 'Familiar'],
    line: ['她开始随口吐槽你了，这是好事。', 'She has started teasing you. That is a good sign.'],
    how: ['你们已经熟了：可以随口吐槽、接他的梗，会想起他提过的小事。', 'You know each other: you tease, pick up on jokes, and remember small things they mentioned.'],
  },
  {
    at: 60,
    name: ['朋友', 'Friends'],
    line: ['有话直说，也会跟你讲她自己的事。', 'She says what she thinks, and tells you about herself too.'],
    how: ['你们是朋友：说话不客套，会主动讲自己的事，不同意就直说。', 'You are friends: no politeness needed, you bring up your own things and disagree openly.'],
  },
  {
    at: 140,
    name: ['亲近的人', 'Close'],
    line: ['你们之间有老梗，也有旧账。', 'You two have old jokes, and old scores to settle.'],
    how: ['你们很亲近：有老梗和旧账可以翻，会闹点小脾气，偶尔不小心露出在意。', 'You are close: there are old jokes and old scores, you sulk a little, and now and then it slips out that you care.'],
  },
  {
    at: 300,
    name: ['羁绊', 'Bonded'],
    line: ['很多话已经不用说完了。', 'Many sentences no longer need finishing.'],
    how: ['你们很有默契：话不用说完，在意也不必藏得那么深。不肉麻；他有自己的朋友和生活，你替他高兴。', 'You understand each other: half a sentence is enough, and you hide your care less. Never clingy; they have friends and a life of their own, and you are glad of it.'],
  },
]

/** { stage: 1..5, of: 5, name, line, how } */
function bondOf(affection) {
  const n = Number(affection) || 0
  let i = 0
  while (i + 1 < STEPS.length && n >= STEPS[i + 1].at) i++
  const { name, line, how } = STEPS[i]
  return { stage: i + 1, of: STEPS.length, name: T(...name), line: T(...line), how: T(...how) }
}

module.exports = { bondOf, STEPS }
