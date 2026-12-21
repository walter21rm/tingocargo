/** Rate limiting de login (protección fuerza bruta) */
const loginAttempts = new Map();
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_BLOCK_MINUTES = 15;

export const checkLoginThrottle = (key) => {
  const entry = loginAttempts.get(key);
  if (!entry) return { blocked: false, remaining: MAX_LOGIN_ATTEMPTS };
  const elapsed = (Date.now() - entry.lastAttempt) / 60000;
  if (entry.count >= MAX_LOGIN_ATTEMPTS && elapsed < LOGIN_BLOCK_MINUTES) {
    return {
      blocked: true,
      remaining: 0,
      minutesLeft: Math.ceil(LOGIN_BLOCK_MINUTES - elapsed)
    };
  }
  if (elapsed >= LOGIN_BLOCK_MINUTES) {
    loginAttempts.delete(key);
    return { blocked: false, remaining: MAX_LOGIN_ATTEMPTS };
  }
  return { blocked: false, remaining: MAX_LOGIN_ATTEMPTS - entry.count };
};

export const recordFailedLogin = (key) => {
  const entry = loginAttempts.get(key) || { count: 0, lastAttempt: 0 };
  entry.count += 1;
  entry.lastAttempt = Date.now();
  loginAttempts.set(key, entry);
};

export const clearLoginAttempts = (key) => {
  loginAttempts.delete(key);
};
