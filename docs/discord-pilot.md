# Discord pilot setup

1. Create a dedicated app in the Discord Developer Portal and get its token from
   the **Bot** page. In the Nexus workspace, open **Messaging → Discord**, choose
   the workspace agent and enter the bot token there. Select **Connect bot**.
   [Discord Developer Portal](https://discord.com/developers/applications)
2. Use **Install in a private Discord server** to add the bot to a server you
   manage. The link requests the `bot` scope with zero server permissions. Nexus
   uses Discord's direct-message intent. Leave the privileged intents disabled.
   [Discord bot authorisation](https://docs.discord.com/developers/topics/oauth2#bot-authorization-flow) ·
   [Gateway intents](https://docs.discord.com/developers/events/gateway#gateway-intents)
3. Open a one-to-one DM with the bot from the server member list. In Nexus,
   choose **Create pairing command** and send the displayed `!nexus pair` command
   in the DM within five minutes. Check the sender and chat in Nexus before
   choosing **Confirm private chat**.

Keep Nexus and the paired workspace open to receive messages and run jobs.
If **Token storage** shows **This service session**, re-enter it after a restart.
A workspace copy needs its own connection. This setup was checked with a
Discord Gateway and REST double. The live Discord smoke is pending.

## Replies, reminders and briefs

- **Replies** lets the bound private sender ask the selected workspace agent
  a question. The reply also appears in Nexus's Chat history.
- Enable **Personal reminders**, then send a request such as “Remind me tomorrow
  at 3 pm to check the lanterns”. Check the proposed date, time and zone and copy
  the `!nexus confirm` command into the same DM. The saved reminder can fire with
  AI off.
- Enable **Morning briefs**, then choose **Paired Discord chat** in the
  scheduled job preview. Discord receives a short readiness summary and source
  count. Open Nexus for the full report and its citations.

**Delivery history** shows the result of each send. When the outcome is
**Outcome unknown**, check the private chat before choosing **Send again**. A retry
uses the saved payload. The local run retains its own result.

Use **Pause connection** to stop the bot in Nexus or **Disconnect bot** to remove
the local token and pairing. Use the Developer Portal to rotate the token, and
Discord to remove the server installation or manage existing Discord messages.
