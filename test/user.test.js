const test = require('node:test');
const assert = require('node:assert');
const { createUser, displayName } = require('../src/user');
const { buildUrl } = require('../src/api');

test('creates a user with lowercase email', () => {
  const user = createUser({ name: 'Anna Nowak', email: 'Anna@Example.com' });
  assert.strictEqual(user.email, 'anna@example.com');
});

test('rejects invalid email', () => {
  assert.throws(() => createUser({ name: 'Anna', email: 'no-at-sign' }));
});

test('display name is the first name', () => {
  assert.strictEqual(displayName({ name: 'Anna Nowak' }), 'Anna');
});

test('builds API URLs with query parameters', () => {
  assert.strictEqual(buildUrl('/users', { page: 2 }), 'https://api.example.com/v1/users?page=2');
});
