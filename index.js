require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Events,
  PermissionFlagsBits,
  MessageFlags
} = require('discord.js');

const { v4: uuidv4 } = require('uuid');
const schedule = require('node-schedule');
const path = require('path');
const fs = require('fs');
const db = require('./db');

const token = process.env.DISCORD_TOKEN;
const ANNOUNCE_CHANNEL_ID = process.env.ANNOUNCE_CHANNEL_ID;
const STAFF_LOG_CHANNEL_ID = process.env.STAFF_LOG_CHANNEL_ID;
const SUMMARY_CHANNEL_ID = process.env.SUMMARY_CHANNEL_ID;

const STAFF_ROLE_NAMES = (
  process.env.STAFF_ROLE_NAMES ||
  process.env.STAFF_ROLE_NAME ||
  'Founder,Overseer,Moderator,Senior Guide,Beginner Guide,Guide,Staff'
)
  .split(',')
  .map(name => name.trim().toLowerCase())
  .filter(Boolean);

const STAFF_ROLE_IDS = (process.env.STAFF_ROLE_IDS || '')
  .split(',')
  .map(id => id.trim())
  .filter(Boolean);

function isValidUrl(str) {
  try { new URL(str); return true; } catch { return false; }
}
const FOOTER_ICON_URL = isValidUrl(process.env.FOOTER_ICON_URL) ? process.env.FOOTER_ICON_URL : null;
const EMBED_IMAGE_NAME = process.env.EMBED_IMAGE_NAME || 'expedition.png';
const EMBED_IMAGE_PATH = path.join(__dirname, 'assets', EMBED_IMAGE_NAME);
const EMBED_IMAGE_AVAILABLE = fs.existsSync(EMBED_IMAGE_PATH);

const MAX_CAPACITY = 20;
const FROSTLINE_BLUE = 0x2563EB;

const scheduledJobs = new Map();

// ─── Role & Channel IDs ────────────────────────────────────────────────────────
// Fill these in with your actual Discord IDs, then run node register-commands.js
const ROLES_CHANNEL_ID = '1510750403577249893';
const WELCOME_CHANNEL_ID = process.env.WELCOME_CHANNEL_ID || null;   // add to .env
const VERIFY_CHANNEL_ID  = process.env.VERIFY_CHANNEL_ID  || null;   // add to .env

const ROLE_IDS = {
  age_13_17:           process.env.ROLE_AGE_13_17          || null,
  age_18plus:          process.env.ROLE_AGE_18PLUS         || null,
  north_america:       process.env.ROLE_NORTH_AMERICA      || null,
  europe:              process.env.ROLE_EUROPE             || null,
  asia:                process.env.ROLE_ASIA               || null,
  oceania:             process.env.ROLE_OCEANIA            || null,
  expedition_pings:    process.env.ROLE_EXPEDITION_PINGS   || null,
  announcement_pings:  process.env.ROLE_ANNOUNCEMENT_PINGS || null,
};

const AGE_ROLE_IDS  = new Set([ROLE_IDS.age_13_17, ROLE_IDS.age_18plus].filter(Boolean));
const AREA_ROLE_IDS = new Set([ROLE_IDS.north_america, ROLE_IDS.europe, ROLE_IDS.asia, ROLE_IDS.oceania].filter(Boolean));

const BUTTON_TO_ROLE = {
  role_age_13_17:          ROLE_IDS.age_13_17,
  role_age_18plus:         ROLE_IDS.age_18plus,
  role_north_america:      ROLE_IDS.north_america,
  role_europe:             ROLE_IDS.europe,
  role_asia:               ROLE_IDS.asia,
  role_oceania:            ROLE_IDS.oceania,
  role_expedition_pings:   ROLE_IDS.expedition_pings,
  role_announcement_pings: ROLE_IDS.announcement_pings,
};

// ─── Client ───────────────────────────────────────────────────────────────────
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,   // required for guildMemberAdd + role assignment
  ],
  partials: [Partials.Channel, Partials.GuildMember]
});

// ─── Existing helpers (unchanged) ─────────────────────────────────────────────
function parseDateTime(input) {
  if (!input) return null;
  const trimmed = input.trim();
  const discordTimestampMatch = trimmed.match(/<t:(\d+)(?::[tTdDfFR])?>/);
  if (discordTimestampMatch) return new Date(Number(discordTimestampMatch[1]) * 1000);
  if (/^\d{10}$/.test(trimmed)) return new Date(Number(trimmed) * 1000);
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function discordTimestamp(dateOrString, style = 'F') {
  const date = dateOrString instanceof Date ? dateOrString : new Date(dateOrString);
  if (Number.isNaN(date.getTime())) return 'Invalid time';
  const unix = Math.floor(date.getTime() / 1000);

  // Discord timestamps render in each viewer's local timezone.
  // Use the format argument (F, R, t, etc) to control styling.
  return `<t:${unix}:${style}>`;
}


function makeExpeditionId(date) {
  const day   = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const short = uuidv4().slice(0, 4).toUpperCase();
  return `${day}${month}-${short}`;
}

function normalizeExpedition(exp) {
  exp.message              = exp.message || exp.expedition_name || 'Frostline expedition';
  exp.route                = exp.route   || exp.route_name      || 'Base Route';
  exp.private_server_link  = exp.private_server_link            || 'Private server link not provided';
  exp.max_capacity         = MAX_CAPACITY;
  exp.attendees            = Array.isArray(exp.attendees) ? exp.attendees : [];
  exp.cancelled            = Boolean(exp.cancelled);
  return exp;
}

function isExpired(exp) {
  const start = new Date(exp.date_time);
  return Number.isNaN(start.getTime()) || start <= new Date();
}

function expeditionStatus(exp) {
  if (exp.cancelled) return 'Cancelled';
  if (isExpired(exp)) return 'Started / Expired';
  if ((exp.attendees || []).length >= MAX_CAPACITY) return 'Full';
  return 'Open';
}

function isStaffMember(member) {
  if (!member) return false;
  if (member.permissions && typeof member.permissions.has === 'function') {
    if (member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
  }
  return member.roles?.cache?.some(role =>
    STAFF_ROLE_IDS.includes(role.id) ||
    STAFF_ROLE_NAMES.includes(role.name.toLowerCase())
  );
}

function baseEmbed(title, description) {
  return new EmbedBuilder()
    .setTitle(title)
    .setDescription(description)
    .setColor(FROSTLINE_BLUE)
    .setFooter({ text: 'FROSTLINE • K2-UNIT', iconURL: FOOTER_ICON_URL || undefined });
}

function expeditionFiles() {
  return EMBED_IMAGE_AVAILABLE ? [{ attachment: EMBED_IMAGE_PATH, name: EMBED_IMAGE_NAME }] : [];
}

function buildExpeditionButtons(exp) {
  const disabled = exp.cancelled || isExpired(exp);
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`exp_join:${exp.id}`)
        .setLabel('Join Expedition')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId(`exp_leave:${exp.id}`)
        .setLabel('Leave Expedition')
        .setEmoji('❌')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled)
    )
  ];
}

function buildExpeditionEmbed(exp) {
  normalizeExpedition(exp);
  const start        = new Date(exp.date_time);
  const fullTime     = discordTimestamp(start, 'F');
  const relativeTime = discordTimestamp(start, 'R');
  const leader       = exp.created_by ? `<@${exp.created_by}>` : 'Unknown';
  const attendeeCount = (exp.attendees || []).length;

  const embed = new EmbedBuilder()
    .setTitle('❄️ FROSTLINE EXPEDITION NOTICE ❄️')
    .setDescription(
      `${exp.message}\n\n` +
      `A Frostline expedition has been scheduled. Press **Join Expedition** below if you will participate.\n\n` +
      `🕒 **Time:** ${fullTime}\n` +
      `⏳ **Starts:** ${relativeTime}`
    )
    .addFields(
      { name: '🧭 Route',          value: exp.route,                                  inline: true },
      { name: '👤 Leader',         value: leader,                                     inline: true },
      { name: '📌 Status',         value: expeditionStatus(exp),                      inline: true },
      { name: '📍 Private Server', value: 'Sent privately after joining.',             inline: true },
      { name: '👥 Capacity',       value: `${attendeeCount}/${MAX_CAPACITY}`,         inline: true },
      { name: '🔔 Reminders',      value: '1 hour before\n15 minutes before with link', inline: true }
    )
    .setColor(FROSTLINE_BLUE)
    .setFooter({
      text: `FROSTLINE • K2-UNIT • Expedition ID: ${exp.id}`,
      iconURL: FOOTER_ICON_URL || undefined
    });

  if (EMBED_IMAGE_AVAILABLE) embed.setImage(`attachment://${EMBED_IMAGE_NAME}`);
  return embed;
}

function buildListEmbed(exp) {
  normalizeExpedition(exp);
  const attendees = (exp.attendees || []).map((id, i) => `${i + 1}. <@${id}>`).join('\n') || 'No one has joined yet.';
  return baseEmbed(
    `❄️ Frostline Expedition List • ${exp.id}`,
    `**Route:** ${exp.route}\n` +
    `**Time:** ${discordTimestamp(exp.date_time, 'F')}\n` +
    `**Capacity:** ${(exp.attendees || []).length}/${MAX_CAPACITY}\n` +
    `**Status:** ${expeditionStatus(exp)}\n\n` +
    `**Attendees:**\n${attendees}`
  );
}

function buildResultsEmbed(exp, topCount, notes, imageUrl) {
  normalizeExpedition(exp);
  const embed = baseEmbed(
    '🏔️ FROSTLINE EXPEDITION REPORT 🏔️',
    `Expedition results for **${exp.id}**.`
  ).addFields(
    { name: '🧭 Route',          value: exp.route,                              inline: true },
    { name: '🕒 Time',           value: discordTimestamp(exp.date_time, 'F'),   inline: true },
    { name: '👥 Signed Up',      value: `${(exp.attendees || []).length}`,      inline: true },
    { name: '🏁 Reached Summit', value: `${topCount}`,                         inline: true },
    { name: '📝 Notes',          value: notes || 'No notes provided.',          inline: false }
  );
  if (imageUrl) embed.setImage(imageUrl);
  return embed;
}

function buildDailySummaryEmbed(targetDate, expeditions) {
  const dateKey     = targetDate.toISOString().slice(0, 10);
  const totalSignups = expeditions.reduce((sum, exp) => sum + ((exp.attendees || []).length), 0);
  const uniqueUsers = new Set();
  expeditions.forEach(exp => (exp.attendees || []).forEach(id => uniqueUsers.add(id)));

  const lines = expeditions.length
    ? expeditions.map(exp => {
        normalizeExpedition(exp);
        return `• **${exp.id}** — ${discordTimestamp(exp.date_time, 't')} — ${exp.route} — ${(exp.attendees || []).length}/${MAX_CAPACITY}`;
      }).join('\n')
    : 'No expeditions found for this date.';

  return baseEmbed(
    `📊 Frostline Expedition Summary • ${dateKey}`,
    `**Expeditions:** ${expeditions.length}\n` +
    `**Total signups:** ${totalSignups}\n` +
    `**Unique climbers:** ${uniqueUsers.size}\n\n` +
    `**Expedition list:**\n${lines}`
  );
}

async function fetchTextChannel(channelId) {
  if (!channelId) return null;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  return channel?.isTextBased?.() ? channel : null;
}

async function logStaffAction(message) {
  const channel = await fetchTextChannel(STAFF_LOG_CHANNEL_ID);
  if (!channel) return;
  await channel.send({ embeds: [baseEmbed('🧾 Frostline Staff Log', message)] }).catch(() => null);
}

async function updateAnnouncement(exp) {
  normalizeExpedition(exp);
  const channel = await fetchTextChannel(exp.announce_channel_id);
  if (!channel) return;
  const message = await channel.messages.fetch(exp.message_id).catch(() => null);
  if (!message) return;
  await message.edit({
    embeds: [buildExpeditionEmbed(exp)],
    components: buildExpeditionButtons(exp)
  }).catch(err => console.warn(`Failed to update expedition ${exp.id}:`, err.message));
}

async function sendJoinDM(user, exp) {
  normalizeExpedition(exp);
  await user.send({ embeds: [baseEmbed(
    '❄️ Frostline Expedition Joined',
    `You joined the Frostline expedition.\n\n` +
    `**Route:** ${exp.route}\n` +
    `**Time:** ${discordTimestamp(exp.date_time, 'F')}\n` +
    `**Starts:** ${discordTimestamp(exp.date_time, 'R')}\n\n` +
    `**Private Server:**\n${exp.private_server_link}`
  )] });
}

async function sendCancelDM(user, exp) {
  normalizeExpedition(exp);
  await user.send({ embeds: [baseEmbed(
    '❌ Frostline Expedition Cancelled',
    `The Frostline expedition **${exp.id}** has been cancelled.\n\n` +
    `**Route:** ${exp.route}\n` +
    `**Time:** ${discordTimestamp(exp.date_time, 'F')}`
  )] });
}

async function sendReminder(expId, label, includeLink = false) {
  const exp = db.get(expId);
  if (!exp) return;
  normalizeExpedition(exp);
  if (exp.cancelled) return;

  const linkText = includeLink ? `\n\n**Private Server:**\n${exp.private_server_link}` : '';

  for (const userId of exp.attendees || []) {
    try {
      const user = await client.users.fetch(userId);
      await user.send({ embeds: [baseEmbed(
        `❄️ FROSTLINE — ${label.toUpperCase()} NOTICE ❄️`,
        `Climbers, the expedition starts ${discordTimestamp(exp.date_time, 'R')}.\n\n` +
        `**Route:** ${exp.route}\n` +
        `**Time:** ${discordTimestamp(exp.date_time, 'F')}` +
        linkText +
        `\n\nMake sure you are ready on time.`
      )] });
    } catch (err) {
      console.warn(`Could not DM reminder to ${userId}:`, err.message);
    }
  }
}

function clearScheduledJobs(expId) {
  const jobs = scheduledJobs.get(expId) || [];
  for (const job of jobs) job.cancel();
  scheduledJobs.delete(expId);
}

function scheduleExpedition(exp) {
  normalizeExpedition(exp);
  clearScheduledJobs(exp.id);
  if (exp.cancelled) return;

  const start = new Date(exp.date_time);
  if (Number.isNaN(start.getTime())) return;

  const now  = new Date();
  const jobs = [];
  const t60  = new Date(start.getTime() - 60 * 60 * 1000);
  const t15  = new Date(start.getTime() - 15 * 60 * 1000);

  if (t60 > now) jobs.push(schedule.scheduleJob(t60, () => sendReminder(exp.id, '1 hour', false)));
  if (t15 > now) jobs.push(schedule.scheduleJob(t15, () => sendReminder(exp.id, '15 minute', true)));

  scheduledJobs.set(exp.id, jobs);
}

function saveExpedition(exp) {
  normalizeExpedition(exp);
  db.save(exp);
  scheduleExpedition(exp);
}

function parseDateInput(dateString) {
  if (!dateString) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return today;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return null;
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

// ─── Role menu builders (new) ─────────────────────────────────────────────────
function buildRoleMenus() {
  const ageEmbed = new EmbedBuilder()
    .setColor(FROSTLINE_BLUE)
    .setTitle('🎂  Age Roles')
    .setDescription('Select your age range.')
    .setFooter({ text: 'FROSTLINE • K2-UNIT', iconURL: FOOTER_ICON_URL || undefined });

  const areaEmbed = new EmbedBuilder()
    .setColor(0x57F287)
    .setTitle('🌍  Area Roles')
    .setDescription('Select the region closest to you.')
    .setFooter({ text: 'FROSTLINE • K2-UNIT', iconURL: FOOTER_ICON_URL || undefined });

  const pingEmbed = new EmbedBuilder()
    .setColor(0xEB459E)
    .setTitle('🔔  Ping Roles')
    .setDescription('Select what you want to be notified for.')
    .setFooter({ text: 'FROSTLINE • K2-UNIT', iconURL: FOOTER_ICON_URL || undefined });

  const ageRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('role_age_13_17').setLabel('13 – 17').setStyle(ButtonStyle.Primary).setEmoji('👶'),
    new ButtonBuilder().setCustomId('role_age_18plus').setLabel('18+').setStyle(ButtonStyle.Primary).setEmoji('🧑'),
  );

  const areaRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('role_north_america').setLabel('North America').setStyle(ButtonStyle.Success).setEmoji('🇺🇸'),
    new ButtonBuilder().setCustomId('role_europe').setLabel('Europe').setStyle(ButtonStyle.Success).setEmoji('🇪🇺'),
    new ButtonBuilder().setCustomId('role_asia').setLabel('Asia').setStyle(ButtonStyle.Success).setEmoji('🌏'),
    new ButtonBuilder().setCustomId('role_oceania').setLabel('Oceania / Pacific').setStyle(ButtonStyle.Success).setEmoji('🌊'),
  );

  const pingRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('role_expedition_pings').setLabel('Expedition Pings').setStyle(ButtonStyle.Danger).setEmoji('⛰️'),
    new ButtonBuilder().setCustomId('role_announcement_pings').setLabel('Announcement Pings').setStyle(ButtonStyle.Danger).setEmoji('📢'),
  );

  return [
    { embeds: [ageEmbed],  components: [ageRow]  },
    { embeds: [areaEmbed], components: [areaRow] },
    { embeds: [pingEmbed], components: [pingRow] },
  ];
}

async function postRoleMenus() {
  const channel = await fetchTextChannel(ROLES_CHANNEL_ID);
  if (!channel) {
    console.warn('⚠️  Roles channel not found — check ROLES_CHANNEL_ID.');
    return;
  }

  // Delete previous bot messages in the channel (up to 20) so menus stay fresh
  const fetched  = await channel.messages.fetch({ limit: 20 }).catch(() => null);
  if (fetched) {
    const botMsgs = fetched.filter(m => m.author.id === client.user.id);
    for (const [, msg] of botMsgs) await msg.delete().catch(() => {});
  }

  for (const payload of buildRoleMenus()) {
    await channel.send(payload);
  }

  console.log(`✅ Role menus posted in channel ${ROLES_CHANNEL_ID}`);
}

// ─── Welcome message (new) ────────────────────────────────────────────────────
async function sendWelcome(member) {
  const channel = await fetchTextChannel(WELCOME_CHANNEL_ID);
  if (!channel) return;

  const verifyMention = VERIFY_CHANNEL_ID ? `<#${VERIFY_CHANNEL_ID}>` : '#verify';
  const rolesMention  = `<#${ROLES_CHANNEL_ID}>`;

  const embed = new EmbedBuilder()
    .setColor(FROSTLINE_BLUE)
    .setTitle('🏔️  Welcome to Frostline Expeditions!')
    .setDescription(
      `Hey ${member}, welcome to **Frostline Expeditions** — the K2 Expedition Group!\n\n` +
      `1️⃣  Head to ${verifyMention} and verify your Roblox account using **Bloxlink**.\n` +
      `2️⃣  Pick up your roles in ${rolesMention}.\n` +
      `3️⃣  Read the rules and get ready to climb. ⛰️`
    )
    .setThumbnail(member.user.displayAvatarURL({ dynamic: true, size: 256 }))
    .setFooter({
      text: `FROSTLINE • K2-UNIT • Member #${member.guild.memberCount}`,
      iconURL: FOOTER_ICON_URL || undefined
    })
    .setTimestamp();

  await channel.send({ content: `${member}`, embeds: [embed] });
}

// ─── Role button handler (new) ────────────────────────────────────────────────
async function handleRoleButton(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const targetRoleId = BUTTON_TO_ROLE[interaction.customId];
  if (!targetRoleId) {
    return interaction.editReply({ content: '❌ Role not configured yet — contact an admin.' });
  }

  const member     = interaction.member;
  const targetRole = await interaction.guild.roles.fetch(targetRoleId).catch(() => null);
  if (!targetRole) {
    return interaction.editReply({ content: '❌ Role not found — contact an admin.' });
  }

  const hasRole = member.roles.cache.has(targetRoleId);

  if (hasRole) {
    await member.roles.remove(targetRoleId);
    return interaction.editReply({ content: `✅ Removed the **${targetRole.name}** role.` });
  }

  // Remove conflicting role in the same group (age or area — ping roles stack freely)
  const conflictSet = AGE_ROLE_IDS.has(targetRoleId)
    ? AGE_ROLE_IDS
    : AREA_ROLE_IDS.has(targetRoleId)
      ? AREA_ROLE_IDS
      : null;

  if (conflictSet) {
    const toRemove = member.roles.cache.filter(r => conflictSet.has(r.id) && r.id !== targetRoleId);
    for (const [, role] of toRemove) await member.roles.remove(role);
  }

  await member.roles.add(targetRoleId);
  return interaction.editReply({ content: `✅ You now have the **${targetRole.name}** role!` });
}

// ─── Ready ────────────────────────────────────────────────────────────────────
client.once(Events.ClientReady, async () => {
  console.log(`Ready as ${client.user.tag}`);
  console.log(`Announcement channel: ${ANNOUNCE_CHANNEL_ID}`);

  // Reschedule any live expeditions
  for (const exp of db.all()) {
    normalizeExpedition(exp);
    const start = new Date(exp.date_time);
    if (!exp.cancelled && start > new Date()) scheduleExpedition(exp);
  }

  // Post role menus
  await postRoleMenus();
});

// ─── New member welcome ───────────────────────────────────────────────────────
client.on(Events.GuildMemberAdd, async member => {
  try {
    await sendWelcome(member);
  } catch (err) {
    console.error('Welcome message failed:', err);
  }
});

// ─── Interactions ─────────────────────────────────────────────────────────────
client.on(Events.InteractionCreate, async interaction => {
  try {

    // ── Slash commands (staff only, all unchanged) ───────────────────────────
    if (interaction.isChatInputCommand()) {
      if (!isStaffMember(interaction.member)) {
        return interaction.reply({ content: 'You must be staff to use this command.', flags: MessageFlags.Ephemeral });
      }

      if (interaction.commandName === 'expedition') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const message           = interaction.options.getString('message', true);
        const route             = interaction.options.getString('route', true);
        const privateServerLink = interaction.options.getString('private_server_link', true);
        const dateTimeInput     = interaction.options.getString('date_time', true);

        const start = parseDateTime(dateTimeInput);
        if (!start) {
          return interaction.editReply({ content: 'Invalid date/time. Use ISO format like `2026-06-10T20:00:00Z`, Unix seconds, or a Discord timestamp like `<t:1780430400:F>`.' });
        }
        if (start <= new Date()) {
          return interaction.editReply({ content: 'The expedition time must be in the future.' });
        }

        const announceChannel = await fetchTextChannel(ANNOUNCE_CHANNEL_ID);
        if (!announceChannel) {
          return interaction.editReply({ content: 'Announcement channel is missing or invalid. Check `ANNOUNCE_CHANNEL_ID` in `.env`.' });
        }

        const exp = {
          id: makeExpeditionId(start),
          message,
          route,
          private_server_link: privateServerLink,
          date_time: start.toISOString(),
          max_capacity: MAX_CAPACITY,
          attendees: [],
          announce_channel_id: ANNOUNCE_CHANNEL_ID,
          message_id: null,
          created_by: interaction.user.id,
          created_at: new Date().toISOString(),
          cancelled: false
        };

        const sent = await announceChannel.send({
          embeds: [buildExpeditionEmbed(exp)],
          components: buildExpeditionButtons(exp),
          files: expeditionFiles()
        });

        exp.message_id = sent.id;
        saveExpedition(exp);

        await logStaffAction(`Expedition created: **${exp.id}** by ${interaction.user.tag}\nRoute: **${route}**\nTime: ${discordTimestamp(exp.date_time, 'F')}`);
        return interaction.editReply({ content: `Expedition created: ${sent.url}` });
      }

      if (interaction.commandName === 'expedition-list') {
        const id  = interaction.options.getString('expedition_id', true);
        const exp = db.get(id);
        if (!exp) return interaction.reply({ content: 'Expedition not found.', flags: MessageFlags.Ephemeral });
        return interaction.reply({ embeds: [buildListEmbed(exp)], flags: MessageFlags.Ephemeral });
      }

      if (interaction.commandName === 'expedition-cancel') {
        const id     = interaction.options.getString('expedition_id', true);
        const reason = interaction.options.getString('reason') || 'No reason provided.';
        const exp    = db.get(id);
        if (!exp) return interaction.reply({ content: 'Expedition not found.', flags: MessageFlags.Ephemeral });

        normalizeExpedition(exp);
        exp.cancelled    = true;
        exp.cancelled_by = interaction.user.id;
        exp.cancelled_at = new Date().toISOString();
        exp.cancel_reason = reason;

        db.save(exp);
        clearScheduledJobs(exp.id);

        for (const userId of exp.attendees || []) {
          try {
            const user = await client.users.fetch(userId);
            await sendCancelDM(user, exp);
          } catch (err) {
            console.warn(`Could not DM cancellation to ${userId}:`, err.message);
          }
        }

        await updateAnnouncement(exp);
        await logStaffAction(`Expedition cancelled: **${exp.id}** by ${interaction.user.tag}\nReason: ${reason}`);
        return interaction.reply({ content: `Expedition ${exp.id} cancelled.`, flags: MessageFlags.Ephemeral });
      }

      if (interaction.commandName === 'expedition-kick') {
        const id     = interaction.options.getString('expedition_id', true);
        const user   = interaction.options.getUser('user', true);
        const reason = interaction.options.getString('reason') || 'No reason provided.';
        const exp    = db.get(id);
        if (!exp) return interaction.reply({ content: 'Expedition not found.', flags: MessageFlags.Ephemeral });

        normalizeExpedition(exp);
        if (!exp.attendees.includes(user.id)) {
          return interaction.reply({ content: 'That user is not signed up for this expedition.', flags: MessageFlags.Ephemeral });
        }

        exp.attendees = exp.attendees.filter(userId => userId !== user.id);
        db.save(exp);

        try {
          await user.send({ embeds: [baseEmbed('❌ Frostline Expedition Removal', `You were removed from expedition **${exp.id}**.\n\nReason: ${reason}`)] });
        } catch (err) {
          console.warn(`Could not DM kick notice to ${user.id}:`, err.message);
        }

        await updateAnnouncement(exp);
        await logStaffAction(`Expedition kick: ${user.tag} removed from **${exp.id}** by ${interaction.user.tag}\nReason: ${reason}`);
        return interaction.reply({ content: `${user.tag} was removed from expedition ${exp.id}.`, flags: MessageFlags.Ephemeral });
      }

      if (interaction.commandName === 'expedition-results') {
        const id       = interaction.options.getString('expedition_id', true);
        const topCount = interaction.options.getInteger('top_count', true);
        const notes    = interaction.options.getString('notes') || null;
        const imageUrl = interaction.options.getString('image_url') || null;
        const exp      = db.get(id);
        if (!exp) return interaction.reply({ content: 'Expedition not found.', flags: MessageFlags.Ephemeral });

        normalizeExpedition(exp);
        exp.top_count          = topCount;
        exp.result_notes       = notes;
        exp.result_image_url   = imageUrl;
        exp.results_posted_by  = interaction.user.id;
        exp.results_posted_at  = new Date().toISOString();
        db.save(exp);

        const embed          = buildResultsEmbed(exp, topCount, notes, imageUrl);
        const summaryChannel = await fetchTextChannel(SUMMARY_CHANNEL_ID);

        if (summaryChannel) {
          await summaryChannel.send({ embeds: [embed] });
          await logStaffAction(`Expedition results posted: **${exp.id}** by ${interaction.user.tag}`);
          return interaction.reply({ content: `Expedition report posted to <#${SUMMARY_CHANNEL_ID}>.`, flags: MessageFlags.Ephemeral });
        }

        return interaction.reply({ content: 'Summary channel is not configured, so here is the report:', embeds: [embed], flags: MessageFlags.Ephemeral });
      }

      if (interaction.commandName === 'roles-post') {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await postRoleMenus();
        return interaction.editReply({ content: '✅ Role menus posted.' });
      }

      if (interaction.commandName === 'expedition-summary') {
        const dateString = interaction.options.getString('date');
        const targetDate = parseDateInput(dateString);
        if (!targetDate) {
          return interaction.reply({ content: 'Invalid date. Use `YYYY-MM-DD`, example: `2026-06-10`.', flags: MessageFlags.Ephemeral });
        }

        const dateKey     = targetDate.toISOString().slice(0, 10);
        const expeditions = db.all().filter(exp => {
          const expDate = new Date(exp.date_time);
          return !Number.isNaN(expDate.getTime()) && expDate.toISOString().slice(0, 10) === dateKey;
        });

        const embed          = buildDailySummaryEmbed(targetDate, expeditions);
        const summaryChannel = await fetchTextChannel(SUMMARY_CHANNEL_ID);

        if (summaryChannel) {
          await summaryChannel.send({ embeds: [embed] });
          return interaction.reply({ content: `Summary posted to <#${SUMMARY_CHANNEL_ID}>.`, flags: MessageFlags.Ephemeral });
        }

        return interaction.reply({ content: 'Summary channel is not configured, so here is the summary:', embeds: [embed], flags: MessageFlags.Ephemeral });
      }
    }

    // ── Button interactions ───────────────────────────────────────────────────
    if (interaction.isButton()) {
      const customId = interaction.customId;

      // Role buttons (new)
      if (customId.startsWith('role_')) {
        return await handleRoleButton(interaction);
      }

      // Expedition buttons (unchanged)
      const [action, expId] = customId.split(':');
      if (!['exp_join', 'exp_leave'].includes(action)) return;

      const exp = db.get(expId);
      if (!exp) return interaction.reply({ content: 'Expedition not found.', flags: MessageFlags.Ephemeral });

      normalizeExpedition(exp);

      if (exp.cancelled) return interaction.reply({ content: 'This expedition is cancelled.', flags: MessageFlags.Ephemeral });
      if (isExpired(exp)) {
        await updateAnnouncement(exp);
        return interaction.reply({ content: 'This expedition has already started or expired.', flags: MessageFlags.Ephemeral });
      }

      const userId = interaction.user.id;

      if (action === 'exp_join') {
        if (exp.attendees.includes(userId)) {
          return interaction.reply({ content: 'You are already signed up for this expedition.', flags: MessageFlags.Ephemeral });
        }
        if (exp.attendees.length >= MAX_CAPACITY) {
          return interaction.reply({ content: 'This expedition is full.', flags: MessageFlags.Ephemeral });
        }

        exp.attendees.push(userId);
        db.save(exp);

        let dmFailed = false;
        try {
          await sendJoinDM(interaction.user, exp);
        } catch (err) {
          dmFailed = true;
          console.warn(`Signup DM failed for ${userId}:`, err.message);
        }

        await updateAnnouncement(exp);
        await logStaffAction(`Signup: ${interaction.user.tag} joined **${exp.id}**`);

        return interaction.reply({
          content: dmFailed
            ? 'You joined the expedition, but I could not DM you. Enable DMs or ask staff for the private server link.'
            : 'You joined the expedition. Check your DMs for the private server link.', flags: MessageFlags.Ephemeral });
      }

      if (action === 'exp_leave') {
        if (!exp.attendees.includes(userId)) {
          return interaction.reply({ content: 'You are not signed up for this expedition.', flags: MessageFlags.Ephemeral });
        }

        exp.attendees = exp.attendees.filter(id => id !== userId);
        db.save(exp);

        await updateAnnouncement(exp);
        await logStaffAction(`Leave: ${interaction.user.tag} left **${exp.id}**`);
        return interaction.reply({ content: 'You left the expedition.', flags: MessageFlags.Ephemeral });
      }
    }

  } catch (err) {
    console.error(err);
    const payload = { content: 'Something went wrong while handling that interaction.', flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(payload).catch(() => null);
    } else {
      await interaction.reply(payload).catch(() => null);
    }
  }
});

// ─── Boot ─────────────────────────────────────────────────────────────────────
if (!token) { console.error('Missing DISCORD_TOKEN in .env'); process.exit(1); }
if (!ANNOUNCE_CHANNEL_ID) { console.error('Missing ANNOUNCE_CHANNEL_ID in .env'); process.exit(1); }

client.login(token);