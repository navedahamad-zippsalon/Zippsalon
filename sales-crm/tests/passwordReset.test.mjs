import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import * as schemas from '../src/validation/formSchemas.js'

// Run the real submit handler with a fake API; never send reset emails in tests.
function setup(page, values = {}, post = async () => ({ data: { success: true } })) {
  const state = { email: ' user@example.com ', password: 'New password123',
    confirmPassword: 'New password123', token: 'email-token', isSubmitting: false, ...values }
  for (const name of ['Error', 'Message', 'IsSubmitting', 'IsComplete', 'Password', 'ConfirmPassword']) {
    const key = name[0].toLowerCase() + name.slice(1)
    state[`set${name}`] = (value) => { state[key] = value }
  }
  const calls = []
  state.api = { post: async (...args) => { calls.push(args); return post(...args) } }
  const source = readFileSync(new URL(`../src/pages/auth/${page}.jsx`, import.meta.url), 'utf8')
  const handler = source.slice(source.indexOf('  async function handleSubmit'), source.indexOf('\n  return ('))
  const submit = vm.runInNewContext(`${handler}\nhandleSubmit`, Object.assign(state, schemas))
  return { state, calls, submit: () => submit({ preventDefault() {} }) }
}

test('forgot password sends a trimmed email and shows a generic confirmation', async () => {
  const app = setup('ForgotPassword')
  await app.submit()
  assert.equal(app.calls[0][0], '/api/auth/forgot-password')
  assert.equal(app.calls[0][1].email, 'user@example.com')
  assert.equal(app.calls[0][2].skipAuthRefresh, true)
  assert.match(app.state.message, /If the account exists/)
  assert.equal(app.state.isSubmitting, false)
})

test('forgot password rejects malformed and markup emails before sending', async () => {
  for (const email of ['', 'bad', '<script>@example.com', 'a'.repeat(255) + '@example.com']) {
    const app = setup('ForgotPassword', { email })
    await app.submit()
    assert.equal(app.calls.length, 0)
    assert.ok(app.state.error)
  }
})

test('forgot password failures allow retry without exposing account details', async () => {
  const app = setup('ForgotPassword', {}, async () => { throw new Error('User not found') })
  await app.submit()
  assert.match(app.state.error, /try again/)
  assert.doesNotMatch(app.state.error, /User not found/)
  assert.equal(app.state.isSubmitting, false)
})

test('reset blocks short or mismatched passwords, missing tokens, and pending submissions', async () => {
  for (const values of [{ password: 'short' }, { password: 'x'.repeat(129) }, { token: '<script>' }, { confirmPassword: 'different' }, { token: '' }, { isSubmitting: true }]) {
    const app = setup('ResetPassword', values)
    await app.submit()
    assert.equal(app.calls.length, 0)
    assert.equal(app.state.isComplete, undefined)
  }
})

test('reset sends the token and newPassword, then clears both password fields', async () => {
  const app = setup('ResetPassword')
  await app.submit()
  assert.equal(app.calls[0][0], '/api/auth/reset-password')
  assert.equal(app.calls[0][1].token, 'email-token')
  assert.equal(app.calls[0][1].newPassword, 'New password123')
  assert.equal(app.calls[0][2].skipAuthRefresh, true)
  assert.equal(app.state.password, '')
  assert.equal(app.state.confirmPassword, '')
  assert.equal(app.state.isComplete, true)
  assert.equal(app.state.isSubmitting, false)
})

test('an expired token shows the server error and keeps the form available', async () => {
  const app = setup('ResetPassword', {}, async () => {
    throw { response: { data: { message: 'Invalid or expired reset token' } } }
  })
  await app.submit()
  assert.equal(app.state.error, 'Invalid or expired reset token')
  assert.equal(app.state.isComplete, undefined)
  assert.equal(app.state.isSubmitting, false)
})
