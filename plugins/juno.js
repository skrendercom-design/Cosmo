
'use strict';

const API_BASE = 'https://dropmail.me/api/graphql/-';
const DROPMAIL_TOKEN = 'af_AQVrGPMAM_sTBvp7S1aINgysBJr39v8bLKUJwZMP';

const sessions = new Map();

// GRAPHQL REQUEST
async function reqGraphQL(query) {
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': `Bearer ${DROPMAIL_TOKEN}`
    },
    body: JSON.stringify({ query })
  });

  const responseText = await res.text();

  let data;
  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error(`Invalid API response: HTTP ${res.status}`);
  }

  if (!res.ok || data.errors?.length) {
    const error = data.errors?.[0];
    throw new Error(
      error?.message ||
      `HTTP ${res.status}`
    );
  }

  if (!data.data) {
    throw new Error('Invalid GraphQL response');
  }

  return data.data;
}

// CREATE TEMP MAIL
async function createJunoMail() {
  const data = await reqGraphQL(`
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

// FETCH INBOX
async function fetchMessages(sessionId) {
  const safeId = JSON.stringify(sessionId);

  const data = await reqGraphQL(`
    query {
      session(id: ${safeId}) {
        id
        expiresAt
        mails {
          id
          fromAddr
          toAddr
          headerSubject
          receivedAt
          text
          extracted {
            code
            confirmLink
            resetLink
            tempPassword
          }
        }
      }
    }
  `);

  if (!data.session) {
    throw new Error('Session expired. Create a new email.');
  }

  const messages = data.session.mails || [];

  return messages.sort((a, b) =>
    new Date(b.receivedAt || 0) -
    new Date(a.receivedAt || 0)
  );
}

// SEND WHATSAPP MESSAGE
async function sendText(message, text) {
  if (typeof message.reply === 'function') {
    return await message.reply(text);
  }

  const jid =
    message.jid ||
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

// FIND SESSION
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
    const chatId =
      message.jid ||
      message.chat ||
      message.key?.remoteJid;

    try {
      if (
        !DROPMAIL_TOKEN.startsWith('af_')
      ) {
        throw new Error('Please configure your new DropMail af_ token');
      }

      await sendText(
        message,
        '⏳ Creating Your Temporary Email...'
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
        `To check inbox, send *.junoinbox*\n` +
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
    const chatId =
      message.jid ||
      message.chat ||
      message.key?.remoteJid;

    const rawBody = String(
      message.body || message.text || ''
    ).trim();

    const arg1 = rawBody.split(/\s+/)[1]?.trim();

    try {
      const targetEmail =
        arg1 && arg1.includes('@')
          ? arg1.toLowerCase()
          : null;

      const session = findJunoSession(
        chatId,
        targetEmail
      );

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
          `*JUNO INBOX*\n\n` +
          `Email: \`${session.address}\`\n\n` +
          `No new emails received yet.`
        );
        return;
      }

      const latest = msgs[0];

      const fromAddr =
        latest.fromAddr || 'Unknown';

      const subject =
        latest.headerSubject || '(No Subject)';

      const bodyPreview =
        (latest.text || '').trim().slice(0, 2500) ||
        '(Empty)';

      await sendText(
        message,
        `*JUNO INBOX - LATEST MESSAGE*\n\n` +
        `To: \`${session.address}\`\n` +
        `From: ${fromAddr}\n` +
        `Subject: ${subject}\n` +
        `Total Messages: ${msgs.length}\n\n` +
        `${bodyPreview}\n\n` +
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
    const chatId =
      message.jid ||
      message.chat ||
      message.key?.remoteJid;

    const rawBody = String(
      message.body || message.text || ''
    ).trim();

    const arg1 = rawBody.split(/\s+/)[1]?.trim();

    try {
      const targetEmail =
        arg1 && arg1.includes('@')
          ? arg1.toLowerCase()
          : null;

      const session = findJunoSession(
        chatId,
        targetEmail
      );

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
          `*JUNO OTP INBOX*\n\n` +
          `Email: \`${session.address}\`\n\n` +
          `No OTP emails received yet.`
        );
        return;
      }

      const latest = msgs[0];

      const body = latest.text || '';

      const extractedCode =
        latest.extracted?.code;

      const matches = body.match(/\b\d{4,8}\b/g);

      const otp =
        extractedCode ||
        (matches
          ? [...new Set(matches)].join(', ')
          : 'OTP not found');

      const subject =
        latest.headerSubject || '(No Subject)';

      await sendText(
        message,
        `*JUNO OTP*\n\n` +
        `📧 *Email:* \`${session.address}\`\n` +
        `📌 *Subject:* ${subject}\n` +
        `🔐 *OTP:* ${otp}\n\n` +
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
