/**
 * Begrüßung auf dem Startbildschirm (#splash in index.html): je nach
 * Tageszeit („Guten Morgen“, „Mahlzeit“, „Guten Abend“ …) und Tag
 * (Wochentag, Feiertag, Advent) und mit dem eigenen Namen.
 *
 * Klassisches Skript direkt hinter dem Startbildschirm, damit die Begrüßung
 * schon beim ersten Bild dasteht. Der Name steht deshalb in `localStorage`
 * (nur auf diesem Gerät, wie Hell/Dunkel) und nicht in der Datenbank – die
 * ist beim ersten Bild noch nicht offen. Eingetragen wird er unter
 * Einstellungen → Darstellung; die nutzt dafür `window.rechnungGreeting`.
 */
;(function () {
  var NAME_KEY = 'rechnung.greeting-name'
  var MAX_NAME = 40
  var WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']

  /** @param {unknown} name @returns {string} */
  function clean(name) {
    return String(name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim()
  }

  /** @returns {string} */
  function readName() {
    try { return clean(localStorage.getItem(NAME_KEY)) } catch (e) { return '' }
  }

  /** @param {string} name */
  function saveName(name) {
    var value = clean(name)
    try {
      if (value) localStorage.setItem(NAME_KEY, value)
      else localStorage.removeItem(NAME_KEY)
    } catch (e) { /* ohne Speicher eben ohne Namen */ }
  }

  /** Ostersonntag (Gaußsche Osterformel, gregorianisch). @param {number} year @returns {Date} */
  function easterSunday(year) {
    var a = year % 19
    var b = Math.floor(year / 100)
    var c = year % 100
    var h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
    var l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
    var m = Math.floor((a + 11 * h + 22 * l) / 451)
    var n = h + l - 7 * m + 114
    return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1)
  }

  /** Ganze Kalendertage von `from` bis `to` (Uhrzeit egal). @param {Date} from @param {Date} to */
  function daysUntil(from, to) {
    return Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86400000)
  }

  /** Feiertag oder besonderer Tag, sonst ''. @param {Date} date @returns {string} */
  function specialDay(date) {
    var month = date.getMonth() + 1
    var day = date.getDate()
    if (month === 1 && day <= 2) return 'Frohes neues Jahr!'
    if (month === 12 && day === 31) return 'Guten Rutsch ins neue Jahr!'
    if (month === 12 && day >= 24 && day <= 26) return 'Frohe Weihnachten!'
    if (month === 12 && day === 6) return 'Schönen Nikolaustag!'
    if (month === 5 && day === 1) return 'Schönen 1. Mai!'
    if (month === 10 && day === 3) return 'Schönen Feiertag!'
    // Karfreitag bis Ostermontag
    var toEaster = daysUntil(date, easterSunday(date.getFullYear()))
    if (toEaster >= -1 && toEaster <= 2) return 'Frohe Ostern!'
    // Adventssonntage: der 4. Advent ist der letzte Sonntag vor dem 25. Dezember.
    if (date.getDay() === 0 && month >= 11) {
      var christmasEve = new Date(date.getFullYear(), 11, 24)
      var toFourth = daysUntil(date, new Date(date.getFullYear(), 11, 24 - christmasEve.getDay()))
      if (toFourth >= 0 && toFourth <= 21) return 'Schönen ' + (4 - toFourth / 7) + '. Advent!'
    }
    return ''
  }

  /**
   * Die Begrüßung für einen Zeitpunkt.
   * @param {Date} date
   * @param {string} name
   * @returns {{ title: string, line: string }}
   */
  function greet(date, name) {
    var who = clean(name)
    var hour = date.getHours()
    var night = hour >= 23 || hour < 5
    var hello = hour < 11 ? 'Guten Morgen' : hour < 12 ? 'Guten Tag' : hour < 14 ? 'Mahlzeit' : hour < 18 ? 'Guten Tag' : 'Guten Abend'
    var title = night ? 'Noch wach' + (who ? ', ' + who : '') + '?' : hello + (who ? ', ' + who : '') + '!'

    var weekday = date.getDay()
    var line = specialDay(date)
    if (!line && night) line = 'Mach heute nicht mehr zu lange.'
    if (!line) {
      line = weekday === 1 ? 'Guten Start in die Woche!'
        : weekday === 3 ? 'Bergfest – die halbe Woche ist geschafft.'
          : weekday === 5 ? (hour >= 14 ? 'Schönes Wochenende!' : 'Fast geschafft – bald ist Wochenende.')
            : 'Schönen ' + WEEKDAYS[weekday] + '!'
    }
    return { title: title, line: line }
  }

  ;/** @type {any} */ (window).rechnungGreeting = { greet: greet, readName: readName, saveName: saveName }

  var titleBox = document.getElementById('splash-title')
  var lineBox = document.getElementById('splash-line')
  if (titleBox && lineBox) {
    var text = greet(new Date(), readName())
    titleBox.textContent = text.title
    lineBox.textContent = text.line
  }
})()
