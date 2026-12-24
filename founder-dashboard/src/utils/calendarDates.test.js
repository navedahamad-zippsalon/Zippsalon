import assert from 'node:assert/strict'
import test from 'node:test'
import { monthWindow, eventOverlapsMonth, mergeCalendarEvent, normalizeCalendarEvent } from './calendarDates.js'

const spanningEvent = {
  id: 'one',
  startAt: '2026-11-30T23:30:00+05:30',
  endAt: '2026-12-01T00:30:00+05:30',
  attendees: ['A'], location: 'Office', notes: 'Agenda',
}

test('the IST month window handles December to January correctly', () => {
  const window = monthWindow('2026-12')
  assert.equal(Date.parse(window.start), Date.parse('2026-11-30T18:30:00Z'))
  assert.equal(Date.parse(window.end), Date.parse('2026-12-31T18:29:59.999Z'))
})

test('an event spanning two months is visible in both, but not the following month', () => {
  const event = normalizeCalendarEvent(spanningEvent)
  assert.equal(eventOverlapsMonth(event, '2026-11'), true)
  assert.equal(eventOverlapsMonth(event, '2026-12'), true)
  assert.equal(eventOverlapsMonth(event, '2027-01'), false)
})

test('an event ending exactly at the month start is excluded', () => {
  const event = normalizeCalendarEvent({ ...spanningEvent, endAt: '2026-12-01T00:00:00+05:30' })
  assert.equal(eventOverlapsMonth(event, '2026-12'), false)
})

test('a saved event appears immediately with its saved details and no duplicate row', () => {
  let events = mergeCalendarEvent([], spanningEvent, '2026-12')
  assert.equal(events.length, 1)
  events = mergeCalendarEvent(events, { ...spanningEvent, notes: 'Edited' }, '2026-12')
  assert.equal(events.length, 1)
  assert.equal(events[0].notes, 'Edited')
  assert.equal(events[0].location, 'Office')
  assert.deepEqual(events[0].attendees, ['A'])
})

test('editing an event into another month removes it from the old month immediately', () => {
  const events = [normalizeCalendarEvent(spanningEvent)]
  const moved = { ...spanningEvent, startAt: '2027-01-02T09:00:00+05:30', endAt: '2027-01-02T10:00:00+05:30' }
  assert.deepEqual(mergeCalendarEvent(events, moved, '2026-12'), [])
  assert.equal(events.length, 1)
})

test('legacy subtitle details remain readable in the edit form', () => {
  const event = normalizeCalendarEvent({ ...spanningEvent, notes: null, sub: 'Old details' })
  assert.equal(event.notes, 'Old details')
})
