cat << 'EOF' > ~/Cosmo_upstream/plugins/rfk_tempmail.js
const { System, isPrivate } = require("../lib/");

const mailSessions = new Map();

function randomStr(len = 10) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

System(
  {
    pattern: "tempmail",
    fromMe: isPrivate,
    desc: "Generate a working temporary email",
    type: "tools",
  },
  async (message) => {
    const statusMsg = await message.reply("⏳ *Temp Mail തയ്യാറാക്കുന്നു...*");
    try {
      const domRes = await fetch("https://api.mail.tm/domains");
      if (!domRes.ok) throw new Error("HTTP " + domRes.status);
      const domData = await domRes.json();
      const domains = domData["hydra:member"] || [];
      if (!domains.length) throw new Error("No domains available");

      const domain = domains[0].domain;
      const address = `cosmo${randomStr(7)}@${domain}`;
      const password = `Pass@${randomStr(10)}`;

      const accRes = await fetch("https://api.mail.tm/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, password }),
      });
      if (!accRes.ok) throw new Error("Account HTTP " + accRes.status);

      const tokenRes = await fetch("https://api.mail.tm/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, password }),
      });
      if (!tokenRes.ok) throw new Error("Token HTTP " + tokenRes.status);
      const tokenData = await tokenRes.json();

      const token = tokenData.token;
      if (!token) throw new Error("Failed to get token");

      const userKey = message.sender || message.jid;
      mailSessions.set(userKey, { address, token, createdAt: Date.now() });

      const text =
        `✅ *Temp Mail തയ്യാറായി!*\n\n` +
        `📧 *Email:* \`${address}\`\n\n` +
        `📥 മെയിലുകൾ പരിശോധിക്കാൻ *.checkmail* എന്ന് അയക്കുക.`;

      if (statusMsg && statusMsg.edit) {
        await statusMsg.edit(text);
      } else {
        await message.reply(text);
      }
    } catch (err) {
      const errMsg = `❌ *Temp Mail Error:* ${err.message}`;
      if (statusMsg && statusMsg.edit) {
        await statusMsg.edit(errMsg);
      } else {
        await message.reply(errMsg);
      }
    }
  }
);

System(
  {
    pattern: "checkmail",
    fromMe: isPrivate,
    desc: "Check inbox of your active temp mail",
    type: "tools",
  },
  async (message) => {
    const userKey = message.sender || message.jid;
    const session = mailSessions.get(userKey);

    if (!session) {
      return await message.reply("⚠️ *Active Temp Mail ഒന്നും കാണുന്നില്ല!*\nപുതിയത് ഉണ്ടാക്കാൻ *.tempmail* എന്ന് അയക്കുക.");
    }

    const statusMsg = await message.reply("🔄 *ഇൻബോക്സ് പരിശോധിക്കുന്നു...*");
    try {
      const listRes = await fetch("https://api.mail.tm/messages", {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (!listRes.ok) throw new Error("HTTP " + listRes.status);
      const listData = await listRes.json();

      const messages = listData["hydra:member"] || [];
      if (!messages.length) {
        const emptyText = `📭 *ഇൻബോക്സ് ശൂന്യമാണ്!*\n\n📧 *Email:* \`${session.address}\`\n_(മെയിൽ വന്ന ശേഷം വീണ്ടും *.checkmail* അയക്കുക)_`;
        return statusMsg?.edit ? await statusMsg.edit(emptyText) : await message.reply(emptyText);
      }

      let out = `📬 *Temp Mail Inbox (${messages.length})*\n📧 \`${session.address}\`\n\n`;
      for (const item of messages.slice(0, 5)) {
        const fullRes = await fetch(`https://api.mail.tm/messages/${item.id}`, {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        const full = fullRes.ok ? await fullRes.json() : {};
        const from = item.from?.address || "Unknown";
        const subject = item.subject || "(No Subject)";
        const body = (full.text || item.intro || "").trim().slice(0, 800);

        out += `━━━━━━━━━━━━━━━━━━\n`;
        out += `👤 *From:* ${from}\n`;
        out += `📌 *Subject:* ${subject}\n`;
        out += `📝 *Message:*\n${body || "_(No text content)_"}\n`;
      }

      if (statusMsg?.edit) {
        await statusMsg.edit(out);
      } else {
        await message.reply(out);
      }
    } catch (err) {
      const errMsg = `❌ *Check Mail Error:* ${err.message}`;
      if (statusMsg?.edit) {
        await statusMsg.edit(errMsg);
      } else {
        await message.reply(errMsg);
      }
    }
  }
);
EOF
cd ~/Cosmo_upstream && git add plugins/rfk_tempmail.js && git commit -m "Use built-in fetch in rfk_tempmail.js" && git push origin main
