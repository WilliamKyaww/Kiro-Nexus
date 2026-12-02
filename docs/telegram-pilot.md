# Telegram pilot setup

Use **Messaging** in the workspace you want the bot to serve. Create a
dedicated test bot in BotFather, then select the workspace agent and enter
the token in the app. Nexus checks the bot identity and webhook status.
Use the pairing link to start a private chat, then confirm the displayed
chat in Nexus. The pairing link lasts five minutes and is consumed by the
first matching private sender. Compare the chat identity before confirming.
[BotFather and bot setup](https://core.telegram.org/bots) · [Private start links](https://core.telegram.org/bots/features#deep-linking)

The bot runs while Nexus and the bound workspace are open. An existing
webhook or another active poller must be resolved where it is configured.
Nexus uses outgoing Telegram requests. It never removes an existing webhook.
If the token can only be held for the service session, enter it again after
restart. A copied workspace begins without a bound bot or private peer.
[Telegram Bot API](https://core.telegram.org/bots/api#getupdates)

In **Messaging**, **Pause connection** stops polling and **Disconnect bot**
removes the local token reference and private pairing. To revoke the token
at Telegram, use BotFather. Published Telegram messages remain in the chat
until the user removes them there. Provider Keys and their exports exclude
bot credentials.
