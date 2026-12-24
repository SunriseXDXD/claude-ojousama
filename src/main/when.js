'use strict'
// Times as people and models write them ("明天 9:00", "今晚8点半", "3pm", "in 30 minutes", ISO dates) → a
// timestamp. Anything not fully understood is null, so she can say so instead of setting a wrong reminder.

const DIGITS = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
/** 三 → 3, 十二 → 12, 四十五 → 45 */
function chineseNumber(s) {
  const [tens, ones] = s.includes('十') ? s.split('十') : ['', s]
  const n = s.includes('十') ? (tens ? DIGITS[tens] : 1) * 10 + (ones ? DIGITS[ones] : 0) : DIGITS[ones]
  return n == null || Number.isNaN(n) ? s : String(n)
}
const normalize = (s) =>
  String(s)
    .trim()
    .toLowerCase()
    .replace(/：/g, ':')
    .replace(/[零一二两三四五六七八九十]+(?=\s*(个|点|时|分|小时|天|月|日|号|刻))/g, chineseNumber)

const DAYS = { 今天: 0, 今日: 0, 明天: 1, 明日: 1, 后天: 2, 大后天: 3, today: 0, tomorrow: 1, 'the day after tomorrow': 2 }
// "今晚", "明早": a day and a part of it in one word.
const DAY_PARTS = { 今早: [0, 'am'], 今晚: [0, 'night'], 明早: [1, 'am'], 明晚: [1, 'night'], 后晚: [2, 'night'], tonight: [0, 'night'] }
const PARTS = { 凌晨: 'dawn', 早上: 'am', 早晨: 'am', 清晨: 'am', 上午: 'am', 中午: 'noon', 下午: 'pm', 傍晚: 'pm', 晚上: 'night', 晚: 'night', 夜里: 'night', am: 'am', pm: 'pm', 'in the morning': 'am', 'in the afternoon': 'pm', 'in the evening': 'night' }
const USUAL = { am: 9, noon: 12, pm: 15, night: 20 } // "明晚" without an hour
const words = (o) => Object.keys(o).sort((a, b) => b.length - a.length).join('|')

/** A whole date that exists (no 13th month, no 30 February), else null. */
function date(y, mo, d, h = 9, mi = 0) {
  const t = new Date(y, mo - 1, d, h, mi)
  return h < 24 && mi < 60 && t.getMonth() === mo - 1 && t.getDate() === d ? t.getTime() : null
}

function offset(s, now) {
  const unit = '(分钟|分|个?小时|个钟头?|天|minutes?|mins?|m|hours?|hrs?|h|days?)'
  const m = s.match(new RegExp(`^(?:(in)\\s+)?(?:(半)|(\\d+(?:\\.\\d+)?)\\s*(个半)?)\\s*${unit}\\s*(后|之后|以后|later|from now)?$`))
  if (!m || (!m[1] && !m[6])) return null
  const n = (m[2] ? 0.5 : Number(m[3])) + (m[4] ? 0.5 : 0)
  const each = /^(分|m(in)?)/.test(m[5]) ? 6e4 : /^(天|d)/.test(m[5]) ? 864e5 : 36e5
  return n > 0 ? Math.round(now.getTime() + n * each) : null
}

/** "下午3点半", "15:00", "3pm" → { h, mi } with h up to 28 (past midnight), or null. */
function clock(s, part) {
  let m = s.match(new RegExp(`^(${words(PARTS)})\\s*(.*)$`)) || s.match(new RegExp(`^(.*?)\\s*(${words(PARTS)})$`))
  if (m) {
    const lead = m[1] in PARTS
    if (part && PARTS[lead ? m[1] : m[2]] !== part) return null
    part = PARTS[lead ? m[1] : m[2]]
    s = (lead ? m[2] : m[1]).trim()
  }
  if (!s) return USUAL[part] ? { h: USUAL[part], mi: 0 } : null
  m = s.match(/^(?:at\s+)?(\d{1,2})(?::(\d{2}))?$/)
  if (m && !m[2] && !part) return null // a bare number is not a time
  if (!m) {
    m = s.match(/^(\d{1,2})\s*[点时](?:\s*整|\s*(半)|\s*(\d{1,2})\s*(刻)|\s*(\d{1,2})\s*分?)?$/)
    if (!m) return null
    m = [m[0], m[1], m[2] ? 30 : m[4] ? m[3] * 15 : m[5] || 0]
  }
  let h = Number(m[1])
  const mi = Number(m[2] || 0)
  if (h > 24 || mi > 59) return null
  if (part === 'pm' && h < 12) h += 12
  else if (part === 'noon' && h < 3) h += 12
  else if (part === 'night') h = h === 12 || h < 5 ? (h % 12) + 24 : h < 12 ? h + 12 : h // 今晚12点, 今晚1点: past midnight
  else if ((part === 'am' || part === 'dawn') && h === 12) h = 0
  return { h, mi }
}

/**
 * @param at         a timestamp or text
 * @param inMinutes  minutes from now; wins when it is a positive number
 */
function parseWhen(at, inMinutes, now = new Date()) {
  if (inMinutes != null && String(inMinutes).trim() !== '' && Number(inMinutes) > 0) return now.getTime() + Number(inMinutes) * 60000
  if (typeof at === 'number') return at
  if (at == null || !String(at).trim()) return null
  const s = normalize(at)
  // With a time zone (…Z, …+08:00): the engine knows best.
  if (/^\d{4}-\d{2}-\d{2}t\d{2}:\d{2}.*(z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const t = Date.parse(s.toUpperCase())
    return Number.isNaN(t) ? null : t
  }
  const later = offset(s, now)
  if (later) return later

  // A day in front (or, in English, behind), then a time of day.
  let day = null // [year, month, date]
  let part = null
  let rest = s
  const plus = (n) => [now.getFullYear(), now.getMonth() + 1, now.getDate() + n]
  let m = s.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})[日号]?(?:[t\s]+|(?=\D)|$)(.*)$/)
  if (m) {
    day = [+m[1], +m[2], +m[3]]
    rest = m[4].replace(/^(\d{1,2}:\d{2}):\d{2}(\.\d+)?$/, '$1')
    if (date(...day) == null) return null
  } else if ((m = s.match(/^(\d{1,2})月(\d{1,2})[日号]?\s*(.*)$/))) {
    day = [now.getFullYear(), +m[1], +m[2]]
    if (date(...day) == null) return null
    if (new Date(day[0], day[1] - 1, day[2] + 1) <= now) day[0]++ // already over this year
    rest = m[3]
  } else {
    const word = words({ ...DAYS, ...DAY_PARTS })
    m = s.match(new RegExp(`^(${word})[\\s,，]*(?:的)?(.*)$`))
    if (!m && (m = s.match(new RegExp(`^(.*?)[\\s,，]+(${word})$`)))) m = [m[0], m[2], m[1]]
    if (m) {
      const [n, p] = DAY_PARTS[m[1]] || [DAYS[m[1]], null]
      day = plus(n)
      part = p
      rest = m[2]
    }
  }
  rest = rest.trim()
  if (day && !rest && !part) return day[2] === now.getDate() && day[1] === now.getMonth() + 1 && !/^\d/.test(s) ? null : new Date(day[0], day[1] - 1, day[2], 9).getTime() // "今天" alone says nothing
  const c = clock(rest, part)
  if (!c || (!day && !rest)) return null
  const [y, mo, d] = day || plus(0)
  const t = new Date(y, mo - 1, d, c.h, c.mi)
  if (!day && t.getTime() < now.getTime() - 60000) t.setDate(t.getDate() + 1) // "9:00" when it is ten: tomorrow
  return t.getTime()
}

module.exports = { parseWhen }
