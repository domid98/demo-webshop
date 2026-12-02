// User profile helpers for the demo mobile app.

function createUser({ name, email }) {
  if (!name || !email) {
    throw new Error('Name and email are required');
  }
  if (!email.includes('@')) {
    throw new Error('Invalid email');
  }
  return { name: name.trim(), email: email.toLowerCase(), notifications: true };
}

function displayName(user) {
  return user.name.split(' ')[0];
}

module.exports = { createUser, displayName };
