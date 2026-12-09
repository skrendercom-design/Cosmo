‎
‎'use strict';
‎
‎const crypto = require('crypto');
‎const API_BASE = 'https://api.tempm.email/v1';
‎const sessions = new Map();
‎
‎async function reqJson(url, options = {}) {
‎  const res = await fetch(url, {
‎    ...options,
‎    headers: {
‎      'Content-Type': 'application/json',
‎      'Accept': 'application/json',
‎      ...(options.headers || {})
‎    }
‎  });
‎
‎  const text = await res.text();
‎  let data = null;
‎
‎  try {
‎    data = text ? JSON.parse(text) : null;
‎  } catch (_) {
‎    data = { raw: text };
‎  }
‎
‎  if (!res.ok) {
‎    throw new Error(data?.message || data?.['hydra:description'] || `HTTP ${res.status}`);
‎  }
‎
‎  return data;
‎}
‎
‎async function createJunoMail() {
‎  const domainsData = await reqJson(`${API_BASE}/domains`);
‎
‎  const members = Array.isArray(domainsData)
‎    ? domainsData
‎    : (domainsData['hydra:member'] || []);
‎
‎  const domainObj = members.find(d => d.isActive !== false && d.domain) || members[0];
‎
‎  if (!domainObj?.domain) {
‎    throw new Error('No active mail domain available');
‎  }
‎
‎  const rand = crypto.randomBytes(5).toString('hex');
‎  const address = `juno${rand}@${domainObj.domain}`;
‎  const password = crypto.randomBytes(10).toString('hex');
‎
‎  await reqJson(`${API_BASE}/accounts`, {
‎    method: 'POST',
‎    body: JSON.stringify({ address, password })
‎  });
‎
‎  const tokenData = await reqJson(`${API_BASE}/token`, {
‎    method: 'POST',
‎    body: JSON.stringify({ address, password })
‎  });
‎
‎  return {
‎    address,
‎    password,
‎    token: tokenData.token,
‎    id: tokenData.id
‎  };
‎}
‎
‎async function fetchMessages(token) {
‎  const data = await reqJson(`${API_BASE}/messages`, {
‎    headers: { Authorization: `Bearer ${token}` }
‎  });
‎
‎  return Array.isArray(data) ? data : (data['hydra:member'] || []);
‎}
‎
‎async function fetchMessageDetail(token, msgId) {
‎  return await reqJson(`${API_BASE}/messages/${msgId}`, {
‎    headers: { Authorization: `Bearer ${token}` }
‎  });
‎}
‎
‎async function sendText(message, text) {
‎  if (typeof message.reply === 'function') {
‎    return await message.reply(text);
‎  }
‎
‎  const jid = message.jid || message.chat || message.key?.remoteJid;
‎
‎  if (message.sock && typeof message.sock.sendMessage === 'function' && jid) {
‎    return await message.sock.sendMessage(
‎      jid,
‎      { text },
‎      { quoted: message.msg || message }
‎    );
‎  }
‎}
‎
‎// Find latest JUNO session for this chat
‎function findJunoSession(chatId, targetEmail = null) {
‎  if (targetEmail) {
‎    return sessions.get(targetEmail.toLowerCase()) || null;
‎  }
‎
‎  const entries = Array.from(sessions.entries()).reverse();
‎
‎  for (const [, val] of entries) {
‎    if (val.chatId === chatId) {
‎      return val;
‎    }
‎  }
‎
‎  return null;
‎}
‎
‎// CREATE JUNO EMAIL
‎Cosmo(
‎  {
‎    pattern: 'juno',
‎    fromMe: false,
‎    desc: 'Generate JUNO temporary email address',
‎    type: 'tools'
‎  },
‎  async (message) => {
‎    const chatId = message.jid || message.chat || message.key?.remoteJid;
‎
‎    try {
‎      await sendText(message, '⏳ Creating Your Temporary Email');
‎
‎      const created = await createJunoMail();
‎
‎      sessions.set(created.address.toLowerCase(), {
‎        ...created,
‎        chatId
‎      });
‎
‎      await sendText(
‎        message,
‎        `🖐🏻  JUNO TEMPMAIL CREATED!!\n\n` +
‎        `📧  Email: ${created.address}\n` +
‎        `🔑  Password: ${created.password}\n\n` +
‎        `To check your inbox, send *.junoinbox*\n` +
‎        `To check OTP, send *.junootp*\n\n` +
‎        `⚡ Powered by JUNO GAMER`
‎      );
‎
‎    } catch (err) {
‎      await sendText(message, `❌ JUNO Mail Error: ${err.message || err}`);
‎    }
‎  }
‎);
‎
‎// CHECK JUNO INBOX
‎Cosmo(
‎  {
‎    pattern: 'junoinbox',
‎    fromMe: false,
‎    desc: 'Check latest JUNO inbox message',
‎    type: 'tools'
‎  },
‎  async (message) => {
‎    const chatId = message.jid || message.chat || message.key?.remoteJid;
‎
‎    const rawBody = String(message.body || message.text || '').trim();
‎    const arg1 = rawBody.split(/\s+/)[1]?.trim();
‎
‎    try {
‎      const targetEmail = arg1 && arg1.includes('@')
‎        ? arg1.toLowerCase()
‎        : null;
‎
‎      const session = findJunoSession(chatId, targetEmail);
‎
‎      if (!session?.token) {
‎        await sendText(
‎          message,
‎          'No active JUNO Mail found.\nCreate a new one using *.juno*'
‎        );
‎        return;
‎      }
‎
‎      const msgs = await fetchMessages(session.token);
‎
‎      if (!msgs.length) {
‎        await sendText(
‎          message,
‎          `*JUNO INBOX*\n` +
‎          `Email: \`${session.address}\`\n\n` +
‎          `No new emails received yet.`
‎        );
‎        return;
‎      }
‎
‎      const latest = msgs[0];
‎      let detail = latest;
‎
‎      try {
‎        detail = await fetchMessageDetail(session.token, latest.id);
‎      } catch (_) {}
‎
‎      const fromAddr =
‎        detail.from?.address ||
‎        latest.from?.address ||
‎        'Unknown';
‎
‎      const subject =
‎        detail.subject ||
‎        latest.subject ||
‎        '(No Subject)';
‎
‎      const bodyPreview = (
‎        detail.text ||
‎        detail.intro ||
‎        latest.intro ||
‎        ''
‎      ).trim().slice(0, 800) || '(Empty)';
‎
‎      await sendText(
‎        message,
‎        `*JUNO INBOX - LATEST MESSAGE*\n\n` +
‎        `To: \`${session.address}\`\n` +
‎        `From: ${fromAddr}\n` +
‎        `Subject: ${subject}\n` +
‎        `Total Messages: ${msgs.length}\n\n` +
‎        `${bodyPreview}\n\n` +
‎        `⚡ JUNO GAMER`
‎      );
‎
‎    } catch (err) {
‎      await sendText(message, `❌ JUNO Inbox Error: ${err.message || err}`);
‎    }
‎  }
‎);
‎
‎// CHECK JUNO OTP
‎Cosmo(
‎  {
‎    pattern: 'junootp',
‎    fromMe: false,
‎    desc: 'Check OTP from latest JUNO email',
‎    type: 'tools'
‎  },
‎  async (message) => {
‎    const chatId = message.jid || message.chat || message.key?.remoteJid;
‎
‎    const rawBody = String(message.body || message.text || '').trim();
‎    const arg1 = rawBody.split(/\s+/)[1]?.trim();
‎
‎    try {
‎      const targetEmail = arg1 && arg1.includes('@')
‎        ? arg1.toLowerCase()
‎        : null;
‎
‎      const session = findJunoSession(chatId, targetEmail);
‎
‎      if (!session?.token) {
‎        await sendText(
‎          message,
‎          'No active JUNO Mail found.\nCreate a new one using *.juno*'
‎        );
‎        return;
‎      }
‎
‎      const msgs = await fetchMessages(session.token);
‎
‎      if (!msgs.length) {
‎        await sendText(
‎          message,
‎          `*JUNO OTP INBOX*\n` +
‎          `Email: \`${session.address}\n\n` +
‎          `No OTP emails received yet.`
‎        );
‎        return;
‎      }
‎
‎      const latest = msgs[0];
‎      let detail = latest;
‎
‎      try {
‎        detail = await fetchMessageDetail(session.token, latest.id);
‎      } catch (_) {}
‎
‎      const body = (
‎        detail.text ||
‎        detail.intro ||
‎        latest.intro ||
‎        ''
‎      ).trim();
‎
‎      const otpMatches = body.match(/\b\d{4,8}\b/g);
‎      const otp = otpMatches
‎        ? [...new Set(otpMatches)].join(', ')
‎        : 'OTP not found';
‎
‎      const subject =
‎        detail.subject ||
‎        latest.subject ||
‎        '(No Subject)';
‎
‎      await sendText(
‎        message,
‎        `*JUNO OTP*\n\n` +
‎        `📧 *Email:* \`${session.address}\n` +
‎        `📌 *Subject:* ${subject}\n` +
‎        `🔐 *OTP:* ${otp}\n` +
‎        `⚡ Powered by JUNO GAMER`
‎      );
‎
‎    } catch (err) {
‎      await sendText(message, `❌ JUNO OTP Error: ${err.message || err}`);
‎    }
‎  }
‎);
‎
