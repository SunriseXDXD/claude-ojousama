'use strict'
// What she may start on her own, in one place. Things the user set up or asked for (reminders, due to-dos,
// goals, the daily summary, the stock watch, the bedtime nag, anything clicked) don't ask here.
//   ctx: onboarded    – the first-run questions are answered
//        proactive    – 主动模式 is on
//        quietHours   – inside 安静时段
//        focus        – a pomodoro focus is running
//        quietNow     – a meeting or a full-screen app
//        meeting      – a meeting
//        looksPerHour – screen looks the autonomy level allows
const LOOK = ['onboarded', 'proactive', 'hours', 'focus', 'now', 'looks']
const TALK = ['onboarded', 'proactive', 'hours', 'focus', 'now']
const NEEDS = {
  look: LOOK, // screenshots, including the local OCR scan and the peeking prank
  talk: TALK, // remarks, offers, "shall I help with what you copied?"
  prank: TALK, // mischief and strolls
  job: ['onboarded', 'proactive', 'now'], // brief, tidying memories, workspace pulse, tips: silent work
  'focus-guard': ['onboarded', 'now'], // "put that aside" during a pomodoro: part of what the user started
  plugin: ['onboarded', 'meeting', 'focus'], // the user switched it on, so quiet hours don't count
}
const CHECKS = {
  onboarded: (c) => c.onboarded,
  proactive: (c) => c.proactive,
  hours: (c) => !c.quietHours,
  focus: (c) => !c.focus,
  now: (c) => !c.quietNow,
  meeting: (c) => !c.meeting,
  looks: (c) => c.looksPerHour > 0,
}

function mayInitiate(kind, ctx) {
  if (!NEEDS[kind]) throw new Error(`unknown kind of initiative: ${kind}`)
  return NEEDS[kind].every((k) => !!CHECKS[k](ctx))
}

module.exports = { mayInitiate }
