import * as db from './db.js';

const SESSION_KEY = 'heykel-oturum';

function randomSalt() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hash(password, salt) {
  const data = new TextEncoder().encode(salt + ':' + password);
  if (crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Güvenli olmayan bağlamlar için (file://) basit yedek
  let h = 2166136261;
  for (const b of data) { h ^= b; h = Math.imul(h, 16777619); }
  return 'f' + (h >>> 0).toString(16);
}

function normalize(username) {
  return String(username || '').trim().toLocaleLowerCase('tr-TR');
}

export async function register({ username, displayName, password, role }) {
  username = normalize(username);
  if (username.length < 3) throw new Error('Kullanıcı adı en az 3 karakter olmalı.');
  if (username.length > 20) throw new Error('Kullanıcı adı en fazla 20 karakter olabilir.');
  if (/\s/.test(username)) throw new Error('Kullanıcı adında boşluk olamaz. Örnek: ali_yilmaz');
  if (!/^[a-z0-9_.\-çğıöşü]+$/.test(username)) throw new Error('Kullanıcı adında sadece harf, rakam ve _ . - kullanılabilir.');
  if (password.length < 6) throw new Error('Şifre en az 6 karakter olmalı.');
  if (await db.get('users', username)) throw new Error('Bu kullanıcı adı zaten alınmış.');
  const salt = randomSalt();
  const user = {
    username,
    displayName: displayName.trim() || username,
    role: role === 'ogretmen' ? 'ogretmen' : 'ogrenci',
    salt,
    hash: await hash(password, salt),
    createdAt: Date.now(),
  };
  await db.put('users', user);
  localStorage.setItem(SESSION_KEY, username);
  return publicUser(user);
}

export async function login(username, password) {
  username = normalize(username);
  const user = await db.get('users', username);
  if (!user || (await hash(password, user.salt)) !== user.hash) throw new Error('Kullanıcı adı veya şifre hatalı.');
  localStorage.setItem(SESSION_KEY, username);
  return publicUser(user);
}

export function logout() {
  localStorage.removeItem(SESSION_KEY);
}

export async function currentUser() {
  const u = localStorage.getItem(SESSION_KEY);
  if (!u) return null;
  const user = await db.get('users', u);
  return user ? publicUser(user) : null;
}

export async function getUser(username) {
  const u = await db.get('users', username);
  return u ? publicUser(u) : null;
}

function publicUser(u) {
  return { username: u.username, displayName: u.displayName, role: u.role };
}
