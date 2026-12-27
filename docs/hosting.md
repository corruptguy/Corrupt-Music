# Hosting Corrupt Music

[Back to setup](../README.md#run-your-own-bot) · [Español](es.md)

## Configuration

Copy `.env.example` to `.env`. Use only a Discord **bot** token. Never paste credentials into chat, issues or Git.

| Variable | Meaning |
| --- | --- |
| `DISCORD_TOKEN` | Token for the application installed on each selected server |
| `GUILD_ID` | Single server ID, supported for existing installs |
| `GUILD_IDS` | Comma-separated IDs, overriding `GUILD_ID` when nonempty |
| `BOT_LANGUAGE` | Shared Discord interface language, `en` by default or `es` |
| `DASHBOARD_PORT` | Local operator panel. Blank disables it on native installs. Compose sets 8787. |
| `FFMPEG_PATH` | Optional native FFmpeg path. Compose uses the Linux binary from the image. |

Example for two servers with fictional IDs and Spanish controls

```dotenv
GUILD_IDS=123456789012345678,234567890123456789
BOT_LANGUAGE=es
DASHBOARD_PORT=8787
```

All configured servers see the same library and plugins. Use separate installs for separate libraries. A server that fails command registration is left out of the dashboard. Check permissions and the ID, then restart. Each active room runs its own Opus encoder and one or two decoders while mixing. Monitor CPU as you add rooms.

## Docker Compose

Install Docker with Compose v2. Use Linux containers. Complete the [Discord setup](../README.md#2-connect-discord) and add at least one playable file in `music/`. Run these commands from the repository root.

```sh
docker compose up -d --build
docker compose logs -f bot
```

Wait for the ready message. Open the private operator link from the logs on the host machine. Ctrl+C exits log viewing. Use `docker compose down` to stop the service. After changing the code or environment, run `docker compose up -d --build --force-recreate`. After changing only audio or plugins, run `docker compose restart bot`.

The bot runs as the non-root Node user. The music and plugins folders mount read-only. A named volume holds the analysis index. Ensure the container can read your files. The build context excludes the token, music, local caches and Git history. Compose publishes port 8787 only on the host loopback address. Do not expose it on a public interface. The container listens on all of its internal interfaces, so use a dedicated Docker network.

## Using the operator panel

Start a session with `/play` or `/radio` in Discord. Select a server from the dropdown. Change the energy curve, pause, skip or end the set. The operator can skip immediately and remove requests. Tracks added from the dashboard appear under **DJ**, with the same five pending requests limit. History shows the last 50 tracks in the current session. Progress is approximate. Cover art and the waveform are decorative. Audio plays only in the Discord voice channel.

The live link includes a random operator key in the URL fragment. The browser removes it from the address bar after opening and keeps it in that tab's session storage. The bot checks the key on each API call. Restarting the bot rotates the key and ends all sessions. Protect the console and logs. Never forward the link or publish it as a public demo. Use `node src/preview.js` for a separate, silent demo with no real server access.

## Before inviting listeners

1. Try a track you can share in a private voice channel and confirm that it plays through a transition.
2. With two listeners, check that one skip vote waits for the other vote.
3. Start a second server and ensure pausing the first leaves the second playing.
4. End both sets and compare their separate `/recap` responses.
