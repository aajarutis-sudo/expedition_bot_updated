# Frostline Bot Review + Suggestions

## Fixed / cleaned up in this version

- Removed old `/expedition` options:
  - location
  - category
  - gear requirements
  - difficulty
  - custom max capacity
- Capacity is always 20.
- Private server link is hidden from the public announcement.
- Private server link is sent by DM when someone joins.
- Reminders are now:
  - 1 hour before = reminder only
  - 15 minutes before = reminder + private server link
- Announcement uses Discord timestamps:
  - `<t:UNIX:F>`
  - `<t:UNIX:R>`
- Announcement embed is Frostline-branded.
- Join / Leave buttons update capacity live.
- Added clean staff commands:
  - `/expedition-list`
  - `/expedition-cancel`
  - `/expedition-kick`
  - `/expedition-results`
  - `/expedition-summary`
- Sanitized `.env.example`.

## Important security issue

The uploaded `.env.example` had a real-looking Discord bot token inside it.

That token should be considered leaked.

Do this immediately:

1. Go to the Discord Developer Portal.
2. Reset / rotate the bot token.
3. Delete the old token from GitHub history if it was pushed.
4. Keep only placeholder values in `.env.example`.
5. Never upload the real `.env`.

## Suggested future features

### 1. Expedition completion button

After an expedition starts, staff could press:

- `Mark Successful`
- `Mark Failed`
- `Post Results`

This would make reports faster.

### 2. Guide leaderboard

Track which guides host the most expeditions.

Stats could include:

- Expeditions hosted
- Total climbers brought
- Successful summits
- Most active guide of the week

### 3. Route presets

Instead of typing routes manually every time, add choices like:

- Base Route
- Camp 1 Push
- Camp 2 Push
- Summit Push
- Training Climb

### 4. Auto ping role

Let the bot ping an `Expedition Pings` role when an expedition is created.

Keep private server links DM-only.

### 5. DM failure staff alert

If a user joins but has DMs closed, the bot could notify staff in logs.

### 6. Rank request / summit proof system

Useful later:

```txt
/rank-request summit_count proof
```

Bot sends the request to staff for review.

### 7. Expedition archive channel

Every finished expedition could be logged in a public archive:

- Route
- Host
- Date
- Attendees
- Result
- Screenshot
