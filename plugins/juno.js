
'use strict';

const API_BASE = 'https://dropmail.me/api/graphql/-';
const DROPMAIL_TOKEN = 'YOUR_DROPMAIL_TOKEN';

const sessions = new Map();

async function reqJson(query) {
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': `Bearer ${DROPMAIL_TOKEN}`
    },
    body: JSON.stringify({ query })
  });

  const data = await res.json();

  if (!res.ok || data.errors?.length) {
    throw new Error(
      data.errors?.[0]?.message || `HTTP ${res.status}`
    );
  }

  if (!data.data) {
    throw new Error('Invalid API response');
  }

  return data.data;
}

async function createJunoMail() {
  const data = await reqJson(`
    mutation {
      introduceSession(input: {
        withAddress: true,
        permanentDomainOnly: true
      }) {
        id
        expiresAt
        addresses {
          address
          restoreKey
        }
      }
    }
  `);

  const session = data.introduceSession;
  const addr = session?.addresses?.[0];

  if (!session?.id || !addr?.address) {
    throw new Error('Email creation failed');
  }

  return {
    address: addr.address,
    sessionId: session.id,
    restoreKey: addr.restoreKey
  };
}

async function fetchMessages(sessionId) {
  const safeId = JSON.stringify(sessionId);

  const data = await reqJson(`
    query {
      session(id: ${safeId}) {
        id
        mails {
          id
          fromAddr
          toAddr
          headerSubject
          text
          extracted {
            code
          }
        }
      }
    }
  `);

  if (!data.session) {
    throw new Error('Session expired');
  }

  return data.session.mails || [];
}

async function sendText(message, text) {
  if (typeof message.reply === 'function') {
    return await message.reply(text);
  }

  const jid = message.jid ||
    message.chat ||
    message.key?.remoteJid;

  if (
    message.sock &&
    typeof message.sock.sendMessage === 'function' &&
    jid
  ) {
    return await message.sock.sendMessage(
      jid,
      { text },
      { quoted: message.msg || message }
    );
  }
}

function findJunoSession(chatId, targetEmail = null) {
  if (targetEmail) {
    return sessions.get(targetEmail.toLowerCase()) || null;
  }

  const entries = Array.from(sessions.entries()).reverse();

  for (const [, val] of entries) {
    if (val.chatId === chatId) {
      return val;
    }
  }

  return null;
}

// CREATE JUNO EMAIL

Cosmo(
  {
    pattern: 'juno',
    fromMe: false,
    desc: 'Generate JUNO temporary email address',
    type: 'tools'
  },
  async (message) => {
    const chatId = message.jid ||
      message.chat ||
      message.key?.remoteJid;

    try {
      await sendText(
        message,
        '⏳ Creating Your Temporary Email'
      );

      const created = await createJunoMail();

      sessions.set(created.address.toLowerCase(), {
        ...created,
        chatId
      });

      await sendText(
        message,
        `🖐🏻 JUNO TEMPMAIL CREATED!!\n\n` +
        `📧 Email: ${created.address}\n\n` +
        `To check your inbox, send *.junoinbox*\n` +
        `To check OTP, send *.junootp*\n\n` +
        `⚡ Powered by JUNO GAMER`
      );

    } catch (err) {
      await sendText(
        message,
        `❌ JUNO Mail Error: ${err.message || err}`
      );
    }
  }
);

// CHECK JUNO INBOX

Cosmo(
  {
    pattern: 'junoinbox',
    fromMe: false,
    desc: 'Check latest JUNO inbox message',
    type: 'tools'
  },
  async (message) => {
    const chatId = message.jid ||
      message.chat ||
      message.key?.remoteJid;

    const rawBody = String(
      message.body || message.text || ''
    ).trim();

    const arg1 = rawBody.split(/\s+/)[1]?.trim();

    try {
      const targetEmail = arg1 && arg1.includes('@')
        ? arg1.toLowerCase()
        : null;

      const session = findJunoSession(chatId, targetEmail);

      if (!session?.sessionId) {
        await sendText(
          message,
          'No active JUNO Mail found.\nCreate one using *.juno*'
        );
        return;
      }

      const msgs = await fetchMessages(session.sessionId);

      if (!msgs.length) {
        await sendText(
          message,
          `*JUNO INBOX*\n` +
          `Email: \`${session.address}\`\n\n` +
          `No new emails received yet.`
        );
        return;
      }

      const latest = msgs[0];

      await sendText(
        message,
        `*JUNO INBOX - LATEST MESSAGE*\n\n` +
        `To: \`${session.address}\`\n` +
        `From: ${latest.fromAddr || 'Unknown'}\n` +
        `Subject: ${latest.headerSubject || '(No Subject)'}\n` +
        `Total Messages: ${msgs.length}\n\n` +
        `${(latest.text || '').trim().slice(0, 800) || '(Empty)'}\n\n` +
        `⚡ JUNO GAMER`
      );

    } catch (err) {
      await sendText(
        message,
        `❌ JUNO Inbox Error: ${err.message || err}`
      );
    }
  }
);

// CHECK JUNO OTP

Cosmo(
  {
    pattern: 'junootp',
    fromMe: false,
    desc: 'Check OTP from latest JUNO email',
    type: 'tools'
  },
  async (message) => {
    const chatId = message.jid ||
      message.chat ||
      message.key?.remoteJid;

    const rawBody = String(
      message.body || message.text || ''
    ).trim();

    const arg1 = rawBody.split(/\s+/)[1]?.trim();

    try {
      const targetEmail = arg1 && arg1.includes('@')
        ? arg1.toLowerCase()
        : null;

      const session = findJunoSession(chatId, targetEmail);

      if (!session?.sessionId) {
        await sendText(
          message,
          'No active JUNO Mail found.\nCreate one using *.juno*'
        );
        return;
      }

      const msgs = await fetchMessages(session.sessionId);

      if (!msgs.length) {
        await sendText(
          message,
          `*JUNO OTP INBOX*\n` +
          `Email: \`${session.address}\`\n\n` +
          `No OTP emails received yet.`
        );
        return;
      }

      const latest = msgs[0];

      const extractedCode = latest.extracted?.code;

      const matches = (latest.text || '').match(/\b\d{4,8}\b/g);

      const otp = extractedCode ||
        (matches ? [...new Set(matches)].join(', ') : 'OTP not found');

      await sendText(
        message,
        `*JUNO OTP*\n\n` +
        `📧 *Email:* \`${session.address}\`\n` +
        `📌 *Subject:* ${latest.headerSubject || '(No Subject)'}\n` +
        `🔐 *OTP:* ${otp}\n` +
        `⚡ Powered by JUNO GAMER`
      );

    } catch (err) {
      await sendText(
        message,
        `❌ JUNO OTP Error: ${err.message || err}`
      );
    }
  }
);
