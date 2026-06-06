# Frostline Expedition Bot

Discord expedition bot for Frostline K2-UNIT.

## Main features

- `/expedition` announcement command
- Route-based expedition setup
- Private server link stored privately
- Join / Leave buttons
- 20 member capacity limit
- Discord timestamps so every user sees their own local time
- 1-hour reminder DM
- 15-minute reminder DM with the private server link
- Expedition cancel / kick / list commands
- Expedition reports and daily summaries
- Frostline branding

## Setup

Install dependencies:

```bash
npm install
```

Copy `.env.example` to `.env` and fill in the values.

Never upload your real `.env` file to GitHub.

Register slash commands:

```bash
npm run register-commands
```

Start the bot:

```bash
npm start
```

## Required `.env` values

```env
DISCORD_TOKEN=your_bot_token_here
CLIENT_ID=your_application_client_id_here
GUILD_ID=your_discord_server_id_here
ANNOUNCE_CHANNEL_ID=your_expeditions_channel_id_here
```

## Optional `.env` values

```env
STAFF_LOG_CHANNEL_ID=your_staff_log_channel_id_here
SUMMARY_CHANNEL_ID=your_summary_channel_id_here
STAFF_ROLE_NAMES=Founder,Overseer,Moderator,Senior Guide,Beginner Guide,Guide,Staff
STAFF_ROLE_IDS=
FOOTER_ICON_URL=
EMBED_IMAGE_NAME=expedition.png
```

## Commands

### `/expedition`

Creates a Frostline expedition announcement.

Options:

- `message`
- `route`
- `private_server_link`
- `date_time`

Use ISO time for best results:

```txt
2026-06-10T20:00:00Z
```

The private server link is not posted publicly. It is sent by DM after someone clicks **Join Expedition**.

### `/expedition-list`

Shows who joined an expedition.

### `/expedition-cancel`

Cancels an expedition, disables the buttons, and DMs joined users.

### `/expedition-kick`

Removes a user from an expedition.

### `/expedition-results`

Posts an expedition result report.

### `/expedition-summary`

Posts a daily expedition summary.
