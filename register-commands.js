require('dotenv').config();

const { REST, Routes, SlashCommandBuilder } = require('discord.js');

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID;

const commands = [
  new SlashCommandBuilder()
    .setName('expedition')
    .setDescription('Create a Frostline expedition announcement')
    .setDMPermission(false)
    .addStringOption(option =>
      option
        .setName('message')
        .setDescription('Main announcement message')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('route')
        .setDescription('Route name, example: Base Route or Camp 2 Push')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('private_server_link')
        .setDescription('Roblox private server link. This stays private.')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('date_time')
        .setDescription('Start time, example: 2026-06-10T20:00:00Z')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('expedition-list')
    .setDescription('Show the signup list for an expedition')
    .setDMPermission(false)
    .addStringOption(option =>
      option
        .setName('expedition_id')
        .setDescription('Expedition ID')
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('expedition-cancel')
    .setDescription('Cancel an expedition and DM joined users')
    .setDMPermission(false)
    .addStringOption(option =>
      option
        .setName('expedition_id')
        .setDescription('Expedition ID')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('reason')
        .setDescription('Reason for cancelling')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('expedition-kick')
    .setDescription('Remove a user from an expedition')
    .setDMPermission(false)
    .addStringOption(option =>
      option
        .setName('expedition_id')
        .setDescription('Expedition ID')
        .setRequired(true)
    )
    .addUserOption(option =>
      option
        .setName('user')
        .setDescription('User to remove')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('reason')
        .setDescription('Reason for removing the user')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('expedition-results')
    .setDescription('Post an expedition result report')
    .setDMPermission(false)
    .addStringOption(option =>
      option
        .setName('expedition_id')
        .setDescription('Expedition ID')
        .setRequired(true)
    )
    .addIntegerOption(option =>
      option
        .setName('top_count')
        .setDescription('Number of attendees who reached summit')
        .setRequired(true)
    )
    .addStringOption(option =>
      option
        .setName('notes')
        .setDescription('Short result notes')
        .setRequired(false)
    )
    .addStringOption(option =>
      option
        .setName('image_url')
        .setDescription('Optional summit image URL')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('expedition-summary')
    .setDescription('Post a daily expedition summary')
    .setDMPermission(false)
    .addStringOption(option =>
      option
        .setName('date')
        .setDescription('Date in YYYY-MM-DD format. Defaults to today.')
        .setRequired(false)
    )
].map(command => command.toJSON());

async function main() {
  if (!token || !clientId || !guildId) {
    throw new Error('Missing DISCORD_TOKEN, CLIENT_ID, or GUILD_ID in .env');
  }

  const rest = new REST({ version: '10' }).setToken(token);

  console.log('Registering Frostline slash commands...');
  await rest.put(
    Routes.applicationGuildCommands(clientId, guildId),
    { body: commands }
  );

  console.log('Frostline slash commands registered.');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
