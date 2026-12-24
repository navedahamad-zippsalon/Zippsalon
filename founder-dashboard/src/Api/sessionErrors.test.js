import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldClearSession } from './sessionErrors.js'

function requestFailure(status, token, extraConfig = {}) {
  return {
    response: { status },
    config: { _sessionToken: token, ...extraConfig },
  }
}

test('a 401 from the current authenticated session requires cleanup', () => {
  assert.equal(shouldClearSession(requestFailure(401, 'current'), 'current'), true)
})

test('a late 401 from an older login cannot sign out a newer login', () => {
  assert.equal(shouldClearSession(requestFailure(401, 'old'), 'new'), false)
})

test('failed login and explicit account verification during login do not clear a session', () => {
  const error = requestFailure(401, 'current', { skipSessionInvalidation: true })
  assert.equal(shouldClearSession(error, 'current'), false)
})

test('permission and server errors do not sign the user out', () => {
  for (const status of [400, 403, 404, 429, 500, 503]) {
    assert.equal(shouldClearSession(requestFailure(status, 'current'), 'current'), false)
  }
})

test('network failures and cancelled requests do not sign the user out', () => {
  assert.equal(shouldClearSession({ config: { _sessionToken: 'current' } }, 'current'), false)
  assert.equal(shouldClearSession({ code: 'ERR_CANCELED' }, 'current'), false)
})

test('anonymous requests and responses after logout do not clear another session', () => {
  assert.equal(shouldClearSession(requestFailure(401, undefined), 'current'), false)
  assert.equal(shouldClearSession(requestFailure(401, 'old'), null), false)
  assert.equal(shouldClearSession({ response: { status: 401 } }, 'current'), false)
})
